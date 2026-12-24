import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Download, EyeOff, FileCode2, ImageIcon, Lock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Empty } from "@/components/ui/primitives";
import { FileTypeIcon } from "@/components/FileIcons";
import { formatBytes, formatRatio } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { ArchiveEntry, PreviewContent } from "@/types/archive";

gsap.registerPlugin(useGSAP);

interface PreviewPaneProps {
  entry: ArchiveEntry | null;
  preview: PreviewContent | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onExtractEntry: (entry: ArchiveEntry) => void;
  onEnterPassword: () => void;
}

export function PreviewPane({
  entry,
  preview,
  loading,
  error,
  onClose,
  onExtractEntry,
  onEnterPassword,
}: PreviewPaneProps) {
  const { t } = useI18n();
  const paneRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          paneRef.current,
          { x: 14, autoAlpha: 0 },
          { x: 0, autoAlpha: 1, duration: 0.18, ease: "power2.out", clearProps: "transform" },
        );
      });
      return () => mm.revert();
    },
    { scope: paneRef },
  );

  return (
    <aside
      ref={paneRef}
      aria-label="Preview pane"
      className="flex w-[340px] shrink-0 flex-col border-l border-[var(--rr-line)] bg-[var(--rr-paper)]"
    >
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[var(--rr-line)] px-3">
        <div className="flex min-w-0 items-center gap-2">
          {entry ? (
            <FileTypeIcon name={entry.name} isDir={entry.isDir} size={16} />
          ) : null}
          <span className="truncate text-[13px] font-semibold text-foreground">
            {entry ? entry.name : t("preview")}
          </span>
        </div>
        <Button variant="ghost" size="icon-xs" onClick={onClose} aria-label={t("close")}>
          <X />
        </Button>
      </div>

      {!entry ? (
        <Empty
          icon={<EyeOff />}
          title={t("previewEmptyTitle")}
          description={t("previewEmptyDesc")}
        />
      ) : entry.isDir ? (
        <Empty
          icon={<FileTypeIcon name={entry.name} isDir size={48} />}
          title={entry.name}
          description={t("previewFolderDesc")}
          actions={
            <Button size="sm" onClick={() => onExtractEntry(entry)}>
              <Download data-icon="inline-start" />
              {t("previewExtractFolder")}
            </Button>
          }
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Metadata strip */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-b border-[var(--rr-line)] px-3 py-2 text-[12px]">
            <div className="flex justify-between gap-2">
              <span className="text-[var(--rr-text-subtle)]">{t("colSize")}</span>
              <span className="tabular-nums text-foreground">{formatBytes(entry.size)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[var(--rr-text-subtle)]">{t("colPacked")}</span>
              <span className="tabular-nums text-foreground">
                {entry.compressedSize !== null ? formatBytes(entry.compressedSize) : "-"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[var(--rr-text-subtle)]">{t("colRatio")}</span>
              <span className="tabular-nums text-foreground">{formatRatio(entry.ratio)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[var(--rr-text-subtle)]">CRC</span>
              <span className="font-mono text-foreground">
                {entry.crc32 !== null ? entry.crc32.toString(16).toUpperCase().padStart(8, "0") : "-"}
              </span>
            </div>
          </div>

          {/* Preview Body */}
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {loading ? (
              <div className="flex flex-col gap-2 py-6">
                <div className="h-3 w-3/4 rounded bg-[var(--rr-wash-strong)]" />
                <div className="h-3 w-full rounded bg-[var(--rr-wash)]" />
                <div className="h-3 w-5/6 rounded bg-[var(--rr-wash)]" />
                <div className="h-3 w-2/3 rounded bg-[var(--rr-wash)]" />
              </div>
            ) : error ? (
              <div className="flex flex-col items-start gap-2 rounded-[var(--rr-r-8)] bg-[var(--rr-danger-surface)] p-3 text-[12px]">
                <span className="font-medium text-foreground">{error}</span>
                {entry.encrypted ? (
                  <Button size="sm" variant="outline" onClick={onEnterPassword}>
                    <Lock data-icon="inline-start" />
                    {t("previewEnterPassword")}
                  </Button>
                ) : null}
              </div>
            ) : preview?.kind === "text" ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <Badge variant="outline">
                    <FileCode2 className="size-3" />
                    {preview.language}
                  </Badge>
                  {preview.truncated ? (
                    <span className="text-[11px] text-[var(--rr-text-subtle)]">
                      {t("previewTruncated")}
                    </span>
                  ) : null}
                </div>
                <pre className="selectable-text overflow-x-auto rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-2.5 font-mono text-[12px] leading-relaxed text-foreground">
                  {preview.text}
                </pre>
              </div>
            ) : preview?.kind === "image" ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <Badge variant="outline">
                    <ImageIcon className="size-3" />
                    {preview.mime}
                  </Badge>
                  <span className="tabular-nums text-[11px] text-[var(--rr-text-subtle)]">
                    {formatBytes(preview.size)}
                  </span>
                </div>
                <div className="flex items-center justify-center rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-3">
                  <img
                    src={`data:${preview.mime};base64,${preview.base64_data}`}
                    alt={entry.name}
                    className="max-h-[380px] max-w-full rounded-[var(--rr-r-4)] object-contain"
                  />
                </div>
              </div>
            ) : preview?.kind === "binary" ? (
              <div className="flex flex-col gap-2">
                <p className="text-[12px] text-[var(--rr-text-muted)]">{preview.message}</p>
                <pre className="selectable-text overflow-x-auto rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--rr-text-muted)]">
                  {preview.hex_head}
                </pre>
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between border-t border-[var(--rr-line)] px-3 py-2">
            <span className="truncate font-mono text-[11px] text-[var(--rr-text-subtle)]">
              {entry.path}
            </span>
            <Button size="sm" variant="outline" onClick={() => onExtractEntry(entry)}>
              <Download data-icon="inline-start" />
              {t("previewExtract")}
            </Button>
          </div>
        </div>
      )}
    </aside>
  );
}
