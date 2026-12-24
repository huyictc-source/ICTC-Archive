import { AlertCircle, ArrowRight, CheckCircle2, Download, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, Progress } from "@/components/ui/primitives";
import { formatBytes, formatSpeed } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { UpdateInfo, UpdateProgressEvent } from "@/types/archive";

interface UpdateModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  updateInfo: UpdateInfo | null;
  installing: boolean;
  progress: UpdateProgressEvent | null;
  error: string | null;
  onInstallNow: () => Promise<void>;
  onSkipVersion: (version: string) => void;
}

/** Strip raw GitHub compare URLs and markdown link clutter from auto-generated release notes. */
export function sanitizeReleaseNotes(raw: string): string {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length > 0 &&
        !/full\s+changelog/i.test(line) &&
        !/https?:\/\//i.test(line) &&
        !/github\.com/i.test(line),
    )
    .map((line) => line.replace(/^\*\*|\*\*$/g, "").replace(/^#+\s*/, ""))
    .join("\n")
    .trim();
}

export function UpdateModal({
  open,
  onOpenChange,
  updateInfo,
  installing,
  progress,
  error,
  onInstallNow,
  onSkipVersion,
}: UpdateModalProps) {
  const { t } = useI18n();

  if (!updateInfo) return null;

  const pct = Math.min(100, Math.max(0, Math.round(progress?.percent ?? 0)));
  const stageLabel =
    progress?.stage === "verifying"
      ? t("updateStageVerifying")
      : progress?.stage === "installing"
        ? t("updateStageInstalling")
        : t("updateStageDownloading");

  const cleanNotes = sanitizeReleaseNotes(updateInfo.notes || "");

  return (
    <Dialog open={open} onOpenChange={(next) => !installing && onOpenChange(next)}>
      <DialogContent className="max-w-[440px]">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--rr-r-8)] bg-[var(--rr-signal-wash)] text-[var(--rr-signal)]">
              <Sparkles className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-[15px]">
                {t("updateModalTitle", { version: updateInfo.latestVersion })}
              </DialogTitle>
              <DialogDescription className="text-[12px]">
                {t("updateModalSubtitle", {
                  current: updateInfo.currentVersion,
                  size: updateInfo.installerSize ? formatBytes(updateInfo.installerSize) : "—",
                })}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-3 flex flex-col gap-2.5">
          {/* Compact version strip */}
          <div className="flex items-center justify-between rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] px-3 py-2 text-[12px]">
            <div className="flex items-center gap-2 font-mono font-semibold">
              <span className="text-[var(--rr-text-muted)]">v{updateInfo.currentVersion}</span>
              <ArrowRight className="size-3.5 text-[var(--rr-signal)]" />
              <span className="text-[var(--rr-signal)]">v{updateInfo.latestVersion}</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--rr-synced)]">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              SHA-256
            </span>
          </div>

          {/* Compact notes only if clean non-URL text exists */}
          {cleanNotes ? (
            <div className="max-h-28 overflow-y-auto rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-paper)] p-2.5 text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--rr-text-muted)]">
              {cleanNotes}
            </div>
          ) : null}

          {/* Live download / verification progress */}
          {installing ? (
            <div className="flex flex-col gap-1.5 rounded-[var(--rr-r-8)] border border-[var(--rr-signal-line)] bg-[var(--rr-signal-wash)] p-2.5">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="flex items-center gap-1.5 font-medium text-foreground">
                  {progress?.stage === "verifying" || progress?.stage === "installing" ? (
                    <CheckCircle2 className="size-3.5 text-[var(--rr-synced)]" />
                  ) : (
                    <Download className="size-3.5 text-[var(--rr-signal)]" />
                  )}
                  {stageLabel}
                </span>
                <span className="font-mono font-semibold tabular-nums text-[var(--rr-signal)]">
                  {pct}%
                </span>
              </div>
              <Progress value={pct} />
              {progress && progress.stage === "downloading" && progress.bytesDone > 0 ? (
                <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[var(--rr-text-muted)]">
                  <span>
                    {formatBytes(progress.bytesDone)}
                    {progress.bytesTotal > 0 ? ` / ${formatBytes(progress.bytesTotal)}` : ""}
                  </span>
                  <span>{formatSpeed(progress.speedMbS)}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4 shrink-0" />
              <span>{error}</span>
            </Alert>
          ) : null}
        </div>

        <DialogFooter className="mt-3 flex items-center justify-between gap-2 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={installing}
            onClick={() => {
              onSkipVersion(updateInfo.latestVersion);
              onOpenChange(false);
            }}
          >
            {t("updateSkipVersion")}
          </Button>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={installing}
              onClick={() => onOpenChange(false)}
            >
              {t("updateRemindLater")}
            </Button>
            {updateInfo.installerUrl && updateInfo.installerName ? (
              <Button
                type="button"
                size="sm"
                disabled={installing}
                onClick={() => void onInstallNow()}
              >
                <Download data-icon="inline-start" />
                {installing ? t("updating") : t("updateNow")}
              </Button>
            ) : null}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
