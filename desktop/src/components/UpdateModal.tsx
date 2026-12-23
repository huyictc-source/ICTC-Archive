import { AlertCircle, ArrowRight, CheckCircle2, Download, ExternalLink, ShieldCheck, Sparkles } from "lucide-react";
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

  return (
    <Dialog open={open} onOpenChange={(next) => !installing && onOpenChange(next)}>
      <DialogContent wide>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <span className="inline-flex size-8 items-center justify-center rounded-[var(--rr-r-8)] bg-[var(--rr-signal-wash)] text-[var(--rr-signal)]">
              <Sparkles className="size-4" aria-hidden="true" />
            </span>
            <div>
              <DialogTitle>
                {t("updateModalTitle", { version: updateInfo.latestVersion })}
              </DialogTitle>
              <DialogDescription>
                {t("updateModalSubtitle", {
                  current: updateInfo.currentVersion,
                  size: updateInfo.installerSize ? formatBytes(updateInfo.installerSize) : "—",
                })}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-4 flex flex-col gap-3">
          {/* Version transition pill strip */}
          <div className="flex items-center justify-between rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] px-3 py-2 text-[12px]">
            <div className="flex items-center gap-2 font-mono font-semibold">
              <span className="text-[var(--rr-text-muted)]">v{updateInfo.currentVersion}</span>
              <ArrowRight className="size-3.5 text-[var(--rr-signal)]" />
              <span className="text-[var(--rr-signal)]">v{updateInfo.latestVersion}</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--rr-synced)]">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              SHA-256 Verified
            </span>
          </div>

          {/* Changelog */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-foreground">
                {t("updateWhatsNew")}
              </span>
              <a
                href={updateInfo.releaseUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--rr-signal)] hover:underline"
              >
                {t("updateOpenReleasePage")}
                <ExternalLink className="size-3" />
              </a>
            </div>
            <div className="max-h-40 overflow-y-auto rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-paper)] p-3 text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--rr-text-muted)]">
              {updateInfo.notes || t("updateNoNotes")}
            </div>
          </div>

          {/* Live download / verification progress */}
          {installing ? (
            <div className="flex flex-col gap-2 rounded-[var(--rr-r-8)] border border-[var(--rr-signal-line)] bg-[var(--rr-signal-wash)] p-3">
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

        <DialogFooter className="mt-4 flex items-center justify-between gap-2 sm:justify-between">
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
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={installing}
              onClick={() => onOpenChange(false)}
            >
              {t("updateRemindLater")}
            </Button>
            {updateInfo.installerUrl && updateInfo.installerName ? (
              <Button
                type="button"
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
