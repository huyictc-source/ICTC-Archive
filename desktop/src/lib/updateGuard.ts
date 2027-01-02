import { checkForUpdate } from "@/lib/tauri";
import type { UpdateInfo } from "@/types/archive";

/**
 * FinOps & API Quota Guard for GitHub Releases update checks.
 * Protects against GitHub's unauthenticated rate limit (60 req/hr/IP) via:
 * - Local TTL cache (6 hours for automatic checks)
 * - Manual throttle / cooldown (30 seconds)
 * - In-flight single-flight deduplication
 * - Bounded retry (max 1 retry with 1.5s backoff)
 * - Daily Quota Circuit Breaker (max 15 network checks per UTC day)
 */

const CACHE_KEY = "ictc.update.cache.v1";
const QUOTA_KEY = "ictc.update.quota.v1";

const AUTO_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MANUAL_THROTTLE_MS = 30 * 1000; // 30 seconds
const DAILY_MAX_REQUESTS = 15;
const MAX_RETRIES = 1;
const RETRY_DELAY_MS = 1500;

interface CachedUpdate {
  fetchedAt: number;
  info: UpdateInfo;
}

interface DailyQuotaState {
  day: string; // YYYY-MM-DD (UTC)
  count: number;
}

let inFlight: Promise<UpdateInfo> | null = null;

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function readCache(): CachedUpdate | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedUpdate;
    if (typeof parsed?.fetchedAt === "number" && parsed?.info?.latestVersion) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeCache(info: UpdateInfo): void {
  try {
    const entry: CachedUpdate = { fetchedAt: Date.now(), info };
    localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

function readQuota(): DailyQuotaState {
  const today = todayUtc();
  try {
    const raw = localStorage.getItem(QUOTA_KEY);
    if (!raw) return { day: today, count: 0 };
    const parsed = JSON.parse(raw) as DailyQuotaState;
    if (parsed?.day === today && typeof parsed?.count === "number") {
      return parsed;
    }
    return { day: today, count: 0 };
  } catch {
    return { day: today, count: 0 };
  }
}

function incrementQuota(): DailyQuotaState {
  const current = readQuota();
  const next: DailyQuotaState = { day: current.day, count: current.count + 1 };
  try {
    localStorage.setItem(QUOTA_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithBoundedRetry(): Promise<UpdateInfo> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      incrementQuota();
      const info = await checkForUpdate();
      writeCache(info);
      return info;
    } catch (err) {
      lastError = err;
      if (attempt < MAX_RETRIES) {
        await sleep(RETRY_DELAY_MS);
      }
    }
  }
  throw lastError;
}

function clearCache(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function isSemverNewer(latest: string, current: string): boolean {
  const parse = (raw: string): [number, number, number] | null => {
    const core = raw.trim().replace(/^[vV]/, "").split(/[-+]/)[0];
    const parts = core.split(".");
    if (parts.length === 0) return null;
    const major = Number.parseInt(parts[0] ?? "", 10);
    const minor = Number.parseInt(parts[1] ?? "0", 10);
    const patch = Number.parseInt(parts[2] ?? "0", 10);
    if (Number.isNaN(major) || Number.isNaN(minor) || Number.isNaN(patch)) return null;
    return [major, minor, patch];
  };
  const l = parse(latest);
  const c = parse(current);
  if (!l || !c) return false;
  if (l[0] !== c[0]) return l[0] > c[0];
  if (l[1] !== c[1]) return l[1] > c[1];
  return l[2] > c[2];
}

export async function checkForUpdateGuarded(options?: {
  force?: boolean;
  currentVersion?: string;
}): Promise<UpdateInfo> {
  const force = Boolean(options?.force);
  const currentVersion = options?.currentVersion?.trim();
  const now = Date.now();
  let cached = readCache();

  // Invalidate stale cache immediately after an app upgrade/downgrade
  if (cached && currentVersion && cached.info.currentVersion !== currentVersion) {
    clearCache();
    cached = null;
  }

  // Never report an older/equal version as an available update
  if (cached && currentVersion) {
    cached = {
      ...cached,
      info: {
        ...cached.info,
        currentVersion,
        updateAvailable: isSemverNewer(cached.info.latestVersion, currentVersion),
      },
    };
  }

  // 1. Automatic check: serve fresh local cache within 6h TTL
  if (!force && cached && now - cached.fetchedAt < AUTO_CACHE_TTL_MS) {
    return cached.info;
  }

  // 2. Manual check: throttle rapid clicks within 30s cooldown
  if (force && cached && now - cached.fetchedAt < MANUAL_THROTTLE_MS) {
    return cached.info;
  }

  // 3. Daily Quota Circuit Breaker: trip to cached fallback once daily cap is hit
  const quota = readQuota();
  if (quota.count >= DAILY_MAX_REQUESTS) {
    if (cached) {
      return cached.info;
    }
    throw new Error(
      `Daily update check quota reached (${DAILY_MAX_REQUESTS}/day). Please try again tomorrow.`,
    );
  }

  // 4. Single-flight deduplication
  if (inFlight) {
    return inFlight;
  }

  inFlight = fetchWithBoundedRetry().finally(() => {
    inFlight = null;
  });

  try {
    return await inFlight;
  } catch (err) {
    // Fallback to cached result on transient network errors during background checks
    if (!force && cached) {
      return cached.info;
    }
    throw err;
  }
}
