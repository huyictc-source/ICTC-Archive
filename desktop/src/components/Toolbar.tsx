import React from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  CheckCircle2,
  ChevronRight,
  Eye,
  FilePlus2,
  FolderArchive,
  FolderOpen,
  FolderOutput,
  Lock,
  MessageSquareText,
  MoreHorizontal,
  PackagePlus,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, SimpleTooltip } from "@/components/ui/primitives";
import { basename } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { ArchiveListing } from "@/types/archive";

interface ToolbarProps {
  listing: ArchiveListing | null;
  archiveSubPath: string;
  diskPath: string | null;
  selectedCount: number;
  previewOpen: boolean;
  onNavigateArchiveSubPath: (subPath: string) => void;
  onNavigateDiskPath: (path: string) => void;
  onOpenArchiveDialog: () => void;
  onOpenCreateDialog: () => void;
  onOpenProTools: () => void;
  onExtractSmart: () => void;
  onExtractCustom: () => void;
  onTestArchive: () => void;
  onAddToZip: () => void;
  onDeleteFromZip: () => void;
  onEditComment: () => void;
  onTogglePreview: () => void;
  onEnterPassword: () => void;
  busy: boolean;
}

export function Toolbar({
  listing,
  archiveSubPath,
  diskPath,
  selectedCount,
  previewOpen,
  onNavigateArchiveSubPath,
  onNavigateDiskPath,
  onOpenArchiveDialog,
  onOpenCreateDialog,
  onOpenProTools,
  onExtractSmart,
  onExtractCustom,
  onTestArchive,
  onAddToZip,
  onDeleteFromZip,
  onEditComment,
  onTogglePreview,
  onEnterPassword,
  busy,
}: ToolbarProps) {
  const { t } = useI18n();
  const archiveSegments = archiveSubPath ? archiveSubPath.split("/").filter(Boolean) : [];
  const diskSegments = diskPath ? diskPath.split(/[\\/]+/).filter(Boolean) : [];

  return (
    <div className="flex flex-col border-b border-[var(--rr-line)]">
      {/* Row 1: Breadcrumb Path Bar */}
      <div className="flex h-11 items-center justify-between gap-2 px-3">
        <nav
          aria-label="Current location"
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] px-2.5 py-1 text-[13px]"
        >
          {listing ? (
            <>
              <button
                type="button"
                onClick={() => onNavigateArchiveSubPath("")}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--rr-r-4)] px-1.5 py-0.5 font-semibold text-foreground hover:bg-[var(--rr-wash-strong)]"
              >
                <FolderArchive className="size-3.5 text-[var(--rr-signal)]" />
                <span className="max-w-[240px] truncate">{basename(listing.archivePath)}</span>
              </button>
              {archiveSegments.map((seg, idx) => {
                const target = archiveSegments.slice(0, idx + 1).join("/");
                const isLast = idx === archiveSegments.length - 1;
                return (
                  <React.Fragment key={target}>
                    <ChevronRight className="size-3.5 shrink-0 text-[var(--rr-text-subtle)]" />
                    <button
                      type="button"
                      onClick={() => onNavigateArchiveSubPath(target)}
                      className={`shrink-0 cursor-pointer rounded-[var(--rr-r-4)] px-1.5 py-0.5 hover:bg-[var(--rr-wash-strong)] ${
                        isLast ? "font-semibold text-foreground" : "text-[var(--rr-text-muted)]"
                      }`}
                    >
                      {seg}
                    </button>
                  </React.Fragment>
                );
              })}
            </>
          ) : diskPath ? (
            <>
              {diskSegments.map((seg, idx) => {
                const rebuilt = diskPath.includes("\\")
                  ? idx === 0 && seg.endsWith(":")
                    ? `${seg}\\`
                    : diskSegments.slice(0, idx + 1).join("\\")
                  : `/${diskSegments.slice(0, idx + 1).join("/")}`;
                const isLast = idx === diskSegments.length - 1;
                return (
                  <React.Fragment key={`${rebuilt}-${idx}`}>
                    {idx > 0 ? (
                      <ChevronRight className="size-3.5 shrink-0 text-[var(--rr-text-subtle)]" />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onNavigateDiskPath(rebuilt)}
                      className={`shrink-0 cursor-pointer rounded-[var(--rr-r-4)] px-1.5 py-0.5 hover:bg-[var(--rr-wash-strong)] ${
                        isLast ? "font-semibold text-foreground" : "text-[var(--rr-text-muted)]"
                      }`}
                    >
                      {seg}
                    </button>
                  </React.Fragment>
                );
              })}
            </>
          ) : (
            <span className="px-1 text-[var(--rr-text-subtle)]">{t("noArchiveOpen")}</span>
          )}
        </nav>

        {listing ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <Badge variant="default">{listing.formatLabel}</Badge>
            {listing.hasEncryptedEntries ? (
              <Button variant="ghost" size="sm" onClick={onEnterPassword}>
                <Lock data-icon="inline-start" />
                {t("password")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Row 2: Minimal Flat Action Bar (essential actions only; secondary tools in More menu) */}
      <div className="flex h-11 items-center justify-between gap-2 border-t border-[var(--rr-line)] px-3">
        <div className="flex items-center gap-1.5">
          {listing ? (
            <>
              <SimpleTooltip content={t("smartExtractTooltip")}>
                <Button variant="default" size="sm" disabled={busy} onClick={onExtractSmart}>
                  <Sparkles data-icon="inline-start" />
                  {selectedCount > 0
                    ? t("smartExtractSelected", { count: selectedCount })
                    : t("smartExtract")}
                </Button>
              </SimpleTooltip>
              <Button variant="secondary" size="sm" disabled={busy} onClick={onExtractCustom}>
                <FolderOutput data-icon="inline-start" />
                {t("extractTo")}
              </Button>
              <div className="mx-1 h-4 w-px bg-[var(--rr-line)]" />
              <Button variant="ghost" size="sm" onClick={onOpenArchiveDialog}>
                <FolderOpen data-icon="inline-start" />
                {t("openArchive")}
              </Button>
              <Button variant="ghost" size="sm" onClick={onOpenCreateDialog}>
                <PackagePlus data-icon="inline-start" />
                {t("createArchive")}
              </Button>
            </>
          ) : (
            <>
              <Button variant="default" size="sm" onClick={onOpenCreateDialog}>
                <PackagePlus data-icon="inline-start" />
                {diskPath && selectedCount > 0
                  ? t("compressSelected", { count: selectedCount })
                  : t("createArchive")}
              </Button>
              <Button variant="outline" size="sm" onClick={onOpenArchiveDialog}>
                <FolderOpen data-icon="inline-start" />
                {t("openArchive")}
              </Button>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {listing ? (
            <SimpleTooltip content={t("previewTooltip")}>
              <Button
                variant={previewOpen ? "secondary" : "ghost"}
                size="icon"
                onClick={onTogglePreview}
                aria-label={t("preview")}
              >
                <Eye />
              </Button>
            </SimpleTooltip>
          ) : null}

          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <Button variant="outline" size="sm" disabled={busy}>
                <MoreHorizontal data-icon="inline-start" />
                {t("moreActions")}
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="z-50 min-w-[200px] rounded-[var(--rr-r-8)] border border-[var(--rr-line-strong)] bg-[var(--rr-overlay)] p-1 text-[13px] text-foreground shadow-[var(--rr-elev-menu)]"
              >
                <DropdownMenu.Item
                  onSelect={onOpenProTools}
                  className="flex cursor-pointer items-center gap-2 rounded-[var(--rr-r-4)] px-2.5 py-1.5 outline-none hover:bg-[var(--rr-wash)] focus:bg-[var(--rr-wash)]"
                >
                  <Wrench className="size-3.5 text-[var(--rr-signal)]" />
                  <span>{t("proTools")}</span>
                </DropdownMenu.Item>

                {listing ? (
                  <>
                    <DropdownMenu.Separator className="my-1 h-px bg-[var(--rr-line)]" />
                    <DropdownMenu.Item
                      onSelect={onTestArchive}
                      className="flex cursor-pointer items-center gap-2 rounded-[var(--rr-r-4)] px-2.5 py-1.5 outline-none hover:bg-[var(--rr-wash)] focus:bg-[var(--rr-wash)]"
                    >
                      <CheckCircle2 className="size-3.5 text-[var(--rr-text-muted)]" />
                      <span>{t("testArchive")}</span>
                    </DropdownMenu.Item>
                  </>
                ) : null}

                {listing?.format === "zip" ? (
                  <>
                    <DropdownMenu.Separator className="my-1 h-px bg-[var(--rr-line)]" />
                    <DropdownMenu.Item
                      onSelect={onAddToZip}
                      className="flex cursor-pointer items-center gap-2 rounded-[var(--rr-r-4)] px-2.5 py-1.5 outline-none hover:bg-[var(--rr-wash)] focus:bg-[var(--rr-wash)]"
                    >
                      <FilePlus2 className="size-3.5 text-[var(--rr-text-muted)]" />
                      <span>{t("addToZipBtn")}</span>
                    </DropdownMenu.Item>
                    {selectedCount > 0 ? (
                      <DropdownMenu.Item
                        onSelect={onDeleteFromZip}
                        className="flex cursor-pointer items-center gap-2 rounded-[var(--rr-r-4)] px-2.5 py-1.5 text-[var(--rr-danger)] outline-none hover:bg-[var(--rr-danger-surface)] focus:bg-[var(--rr-danger-surface)]"
                      >
                        <Trash2 className="size-3.5" />
                        <span>{t("deleteFromZipBtn", { count: selectedCount })}</span>
                      </DropdownMenu.Item>
                    ) : null}
                    <DropdownMenu.Item
                      onSelect={onEditComment}
                      className="flex cursor-pointer items-center gap-2 rounded-[var(--rr-r-4)] px-2.5 py-1.5 outline-none hover:bg-[var(--rr-wash)] focus:bg-[var(--rr-wash)]"
                    >
                      <MessageSquareText className="size-3.5 text-[var(--rr-text-muted)]" />
                      <span>{t("editCommentBtn")}</span>
                    </DropdownMenu.Item>
                  </>
                ) : null}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>
    </div>
  );
}
