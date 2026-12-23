import { Archive, HardDrive, Layers, Lock, ShieldCheck } from "lucide-react";
import { formatBytes } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { ArchiveListing } from "@/types/archive";

interface ArchiveStatsStripProps {
  listing: ArchiveListing;
}

export function ArchiveStatsStrip({ listing }: ArchiveStatsStripProps) {
  const { t } = useI18n();

  const packed = listing.totalCompressed > 0 ? listing.totalCompressed : listing.archiveSize;
  const savedPct =
    listing.totalUncompressed > 0 && packed <= listing.totalUncompressed
      ? Math.max(0, Math.min(100, ((listing.totalUncompressed - packed) / listing.totalUncompressed) * 100))
      : 0;

  return (
    <div
      aria-label="Archive statistics"
      className="grid grid-cols-2 gap-px border-b border-[var(--rr-line)] bg-[var(--rr-line)] sm:grid-cols-4"
    >
      {/* 1. Format & Encryption */}
      <div className="flex items-center gap-2.5 bg-[var(--rr-paper)] px-3 py-2">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--rr-r-4)] bg-[var(--rr-signal-wash)] text-[var(--rr-signal)]">
          <Archive className="size-3.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="text-[11px] text-[var(--rr-text-subtle)]">{t("kpiFormat")}</div>
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
            <span>{listing.formatLabel}</span>
            {listing.hasEncryptedEntries ? (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--rr-warn)]">
                <Lock className="size-3" aria-hidden="true" />
                AES-256
              </span>
            ) : (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-normal text-[var(--rr-synced)]">
                <ShieldCheck className="size-3" aria-hidden="true" />
                {t("kpiUnencrypted")}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 2. Contents */}
      <div className="flex items-center gap-2.5 bg-[var(--rr-paper)] px-3 py-2">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--rr-r-4)] bg-[var(--rr-wash)] text-[var(--rr-text-muted)]">
          <Layers className="size-3.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="text-[11px] text-[var(--rr-text-subtle)]">{t("kpiEntries")}</div>
          <div className="truncate text-[12px] font-semibold tabular-nums text-foreground">
            {t("kpiFilesFolders", {
              files: listing.entryCount,
              folders: listing.folderCount,
            })}
          </div>
        </div>
      </div>

      {/* 3. Size comparison */}
      <div className="flex items-center gap-2.5 bg-[var(--rr-paper)] px-3 py-2">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--rr-r-4)] bg-[var(--rr-wash)] text-[var(--rr-text-muted)]">
          <HardDrive className="size-3.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="text-[11px] text-[var(--rr-text-subtle)]">{t("kpiSize")}</div>
          <div className="truncate font-mono text-[12px] font-semibold tabular-nums text-foreground">
            {formatBytes(listing.totalUncompressed)}{" "}
            <span className="font-normal text-[var(--rr-text-subtle)]">→</span>{" "}
            {formatBytes(packed)}
          </div>
        </div>
      </div>

      {/* 4. Compression savings */}
      <div className="flex flex-col justify-center gap-1 bg-[var(--rr-paper)] px-3 py-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] text-[var(--rr-text-subtle)]">{t("kpiSaved")}</span>
          <span className="font-mono text-[12px] font-semibold tabular-nums text-[var(--rr-signal)]">
            {savedPct.toFixed(1)}%
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-[var(--rr-r-full)] bg-[var(--rr-wash-strong)]">
          <div
            className="h-full rounded-[var(--rr-r-full)] bg-[var(--rr-signal)] transition-all duration-[180ms]"
            style={{ width: `${Math.round(savedPct)}%` }}
          />
        </div>
      </div>
    </div>
  );
}
