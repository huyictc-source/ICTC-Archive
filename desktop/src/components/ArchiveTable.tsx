import React, { useEffect, useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import * as ContextMenu from "@radix-ui/react-context-menu";
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  FolderArchive,
  FolderOpen,
  FolderOutput,
  HardDriveDownload,
  Lock,
  Copy,
  Eye,
  PackagePlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/primitives";
import { FileTypeIcon } from "@/components/FileIcons";
import { cn } from "@/lib/utils";
import { formatBytes, formatRatio } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { ArchiveEntry, DensityMode, DiskItem } from "@/types/archive";

export type SortField = "name" | "size" | "packed" | "ratio" | "modified";
export type SortDir = "asc" | "desc";

export interface DisplayArchiveRow {
  entry: ArchiveEntry;
  syntheticDir: boolean;
}

interface ArchiveTableProps {
  mode: "archive" | "disk" | "empty";
  density?: DensityMode;
  archiveRows: DisplayArchiveRow[];
  diskItems: DiskItem[];
  selectedPaths: Set<string>;
  focusedPath: string | null;
  sortField: SortField;
  sortDir: SortDir;
  onSortChange: (field: SortField) => void;
  onSelectRow: (path: string, mode: "single" | "toggle" | "range") => void;
  onOpenArchiveEntry: (row: DisplayArchiveRow) => void;
  onOpenDiskItem: (item: DiskItem) => void;
  onExtractSelectedToFolder: () => void;
  onExtractSelectedHere: () => void;
  onPreviewEntry: (entry: ArchiveEntry) => void;
  onDragOutEntries: (paths: string[]) => void;
  onCreateFromDiskSelection: () => void;
  onOpenArchiveDialog: () => void;
  onOpenCreateDialog: () => void;
  isSearchActive: boolean;
  dropHover: boolean;
}

export function ArchiveTable({
  mode,
  density = "standard",
  archiveRows,
  diskItems,
  selectedPaths,
  focusedPath,
  sortField,
  sortDir,
  onSortChange,
  onSelectRow,
  onOpenArchiveEntry,
  onOpenDiskItem,
  onExtractSelectedToFolder,
  onExtractSelectedHere,
  onPreviewEntry,
  onDragOutEntries,
  onCreateFromDiskSelection,
  onOpenArchiveDialog,
  onOpenCreateDialog,
  isSearchActive,
  dropHover,
}: ArchiveTableProps) {
  const { t } = useI18n();
  const sortedArchiveRows = useMemo(() => {
    const copy = [...archiveRows];
    copy.sort((a, b) => {
      if (a.entry.isDir !== b.entry.isDir) {
        return a.entry.isDir ? -1 : 1;
      }
      let cmp = 0;
      switch (sortField) {
        case "name":
          cmp = a.entry.name.localeCompare(b.entry.name, undefined, { numeric: true });
          break;
        case "size":
          cmp = a.entry.size - b.entry.size;
          break;
        case "packed":
          cmp = (a.entry.compressedSize ?? 0) - (b.entry.compressedSize ?? 0);
          break;
        case "ratio":
          cmp = (a.entry.ratio ?? -1) - (b.entry.ratio ?? -1);
          break;
        case "modified":
          cmp = (a.entry.modified ?? "").localeCompare(b.entry.modified ?? "");
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [archiveRows, sortField, sortDir]);

  const sortedDiskItems = useMemo(() => {
    const copy = [...diskItems];
    copy.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      let cmp = 0;
      switch (sortField) {
        case "size":
        case "packed":
          cmp = a.size - b.size;
          break;
        case "modified":
          cmp = (a.modified ?? "").localeCompare(b.modified ?? "");
          break;
        default:
          cmp = a.name.localeCompare(b.name, undefined, { numeric: true });
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [diskItems, sortField, sortDir]);

  const rowHeight = density === "compact" ? 26 : density === "comfortable" ? 40 : 34;
  const scrollRef = useRef<HTMLDivElement>(null);
  const itemCount =
    mode === "archive"
      ? sortedArchiveRows.length
      : mode === "disk"
        ? sortedDiskItems.length
        : 0;
  const rowVirtualizer = useVirtualizer({
    count: itemCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
  });

  useEffect(() => {
    if (mode !== "empty") {
      rowVirtualizer.measure();
    }
  }, [mode, itemCount, rowHeight, rowVirtualizer]);

  if (mode === "empty") {
    return (
      <div className="relative flex flex-1 flex-col">
        <Empty
          icon={<FolderArchive />}
          title={t("emptyTitle")}
          description={t("emptyDesc")}
          actions={
            <>
              <Button onClick={onOpenArchiveDialog}>
                <FolderOpen data-icon="inline-start" />
                {t("openArchive")}
              </Button>
              <Button variant="outline" onClick={onOpenCreateDialog}>
                <PackagePlus data-icon="inline-start" />
                {t("createArchive")}
              </Button>
            </>
          }
        />
        {dropHover ? <DropOverlay message={t("dropHintEmpty")} /> : null}
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Sticky 30px column header */}
      <div
        role="row"
        className="grid h-[30px] shrink-0 grid-cols-[minmax(220px,1fr)_92px_92px_84px_144px_92px] items-center border-b border-[var(--rr-line)] px-4 text-[12px] font-medium text-[var(--rr-text-subtle)]"
      >
        <SortHeader label={t("colName")} field="name" active={sortField} dir={sortDir} onClick={onSortChange} />
        <SortHeader
          label={t("colSize")}
          field="size"
          align="right"
          active={sortField}
          dir={sortDir}
          onClick={onSortChange}
        />
        <SortHeader
          label={mode === "archive" ? t("colPacked") : t("colType")}
          field="packed"
          align="right"
          active={sortField}
          dir={sortDir}
          onClick={onSortChange}
        />
        <SortHeader
          label={mode === "archive" ? t("colRatio") : " "}
          field="ratio"
          align="right"
          active={sortField}
          dir={sortDir}
          onClick={onSortChange}
        />
        <SortHeader
          label={t("colModified")}
          field="modified"
          align="right"
          active={sortField}
          dir={sortDir}
          onClick={onSortChange}
        />
        <span className="text-right">{t("colMethod")}</span>
      </div>

      {/* Virtualized Scrollable File Rows (handles 50,000+ entries at 60 FPS) */}
      <div
        ref={scrollRef}
        role="listbox"
        aria-label="Explorer items"
        className="min-h-0 flex-1 overflow-y-auto px-3 py-1"
      >
        {mode === "archive" && sortedArchiveRows.length === 0 ? (
          <Empty
            icon={<FolderArchive />}
            title={isSearchActive ? t("noMatchingEntries") : t("folderEmpty")}
            description={
              isSearchActive ? t("noMatchingEntriesDesc") : t("folderEmptyArchiveDesc")
            }
          />
        ) : null}

        {mode === "disk" && sortedDiskItems.length === 0 ? (
          <Empty
            icon={<FolderOpen />}
            title={t("folderEmpty")}
            description={t("folderEmptyDiskDesc")}
          />
        ) : null}

        {itemCount > 0 ? (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: "100%",
              position: "relative",
            }}
          >
            {rowVirtualizer.getVirtualItems().map((vRow) => {
              const rowStyle: React.CSSProperties = {
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${vRow.start}px)`,
              };

              if (mode === "archive") {
                const row = sortedArchiveRows[vRow.index];
                if (!row) return null;
                const e = row.entry;
                const selected = selectedPaths.has(e.path);
                const focused = focusedPath === e.path;
                const ratioNum = e.ratio ?? 0;

                return (
                  <ContextMenu.Root key={e.path}>
                    <ContextMenu.Trigger asChild>
                      <div
                        style={rowStyle}
                        role="option"
                        aria-selected={selected}
                        tabIndex={0}
                        draggable={!row.syntheticDir}
                        onDragStart={(ev) => {
                          ev.preventDefault();
                          const pathsToDrag = selectedPaths.has(e.path)
                            ? Array.from(selectedPaths)
                            : [e.path];
                          onDragOutEntries(pathsToDrag);
                        }}
                        onClick={(ev) => {
                          const selMode = ev.shiftKey
                            ? "range"
                            : ev.ctrlKey || ev.metaKey
                              ? "toggle"
                              : "single";
                          onSelectRow(e.path, selMode);
                        }}
                        onDoubleClick={() => onOpenArchiveEntry(row)}
                        className={cn(
                          "grid h-[var(--rr-h-row)] cursor-default grid-cols-[minmax(220px,1fr)_92px_92px_84px_144px_92px] items-center rounded-[var(--rr-r-8)] px-2 text-[13px] transition-colors duration-[80ms]",
                          selected
                            ? "bg-[var(--rr-selected)] text-foreground"
                            : "hover:bg-[var(--rr-wash)]",
                          focused && "ring-1 ring-inset ring-[var(--rr-signal-line)]",
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2 pr-3">
                          <FileTypeIcon name={e.name} isDir={e.isDir} size={16} className="shrink-0" />
                          <span className={cn("truncate", selected && "font-medium")}>
                            {isSearchActive ? e.path : e.name}
                          </span>
                          {e.encrypted ? (
                            <Lock
                              className="size-3.5 shrink-0 text-[var(--rr-warn)]"
                              aria-label="Encrypted entry"
                            />
                          ) : null}
                        </div>

                        <span className="tabular-nums text-right text-[12px] text-[var(--rr-text-muted)]">
                          {e.isDir ? "-" : formatBytes(e.size)}
                        </span>

                        <span className="tabular-nums text-right text-[12px] text-[var(--rr-text-muted)]">
                          {e.isDir || e.compressedSize === null ? "-" : formatBytes(e.compressedSize)}
                        </span>

                        <div className="flex items-center justify-end gap-1.5">
                          {!e.isDir && e.ratio !== null ? (
                            <>
                              <span className="h-1 w-7 overflow-hidden rounded-full bg-[var(--rr-wash-strong)]">
                                <span
                                  className="block h-full bg-[var(--rr-signal)]"
                                  style={{ width: `${Math.max(0, Math.min(100, ratioNum))}%` }}
                                />
                              </span>
                              <span className="tabular-nums text-[12px] text-[var(--rr-text-muted)]">
                                {formatRatio(e.ratio)}
                              </span>
                            </>
                          ) : (
                            <span className="text-[12px] text-[var(--rr-text-subtle)]">-</span>
                          )}
                        </div>

                        <span className="tabular-nums text-right text-[12px] text-[var(--rr-text-subtle)]">
                          {e.modified ?? "-"}
                        </span>

                        <span className="truncate text-right text-[12px] text-[var(--rr-text-subtle)]">
                          {e.isDir ? t("typeFolder") : (e.method ?? "-")}
                        </span>
                      </div>
                    </ContextMenu.Trigger>

                    <ContextMenu.Portal>
                      <ContextMenu.Content className="min-w-[220px] rounded-[var(--rr-r-12)] bg-[var(--rr-overlay)] p-1 text-foreground shadow-[var(--rr-elev-menu)]">
                        <ContextMenu.Group>
                          {e.isDir ? (
                            <CtxItem
                              icon={<FolderOpen className="size-4" />}
                              label={t("ctxOpenFolder")}
                              onSelect={() => onOpenArchiveEntry(row)}
                            />
                          ) : (
                            <>
                              <CtxItem
                                icon={<ExternalLink className="size-4" />}
                                label={t("ctxOpenDirectly")}
                                onSelect={() => onOpenArchiveEntry(row)}
                              />
                              <CtxItem
                                icon={<Eye className="size-4" />}
                                label={t("preview")}
                                onSelect={() => onPreviewEntry(e)}
                              />
                            </>
                          )}
                          <CtxItem
                            icon={<FolderOutput className="size-4" />}
                            label={t("extractToFolder")}
                            onSelect={onExtractSelectedToFolder}
                          />
                          <CtxItem
                            icon={<HardDriveDownload className="size-4" />}
                            label={t("extractHere")}
                            onSelect={onExtractSelectedHere}
                          />
                        </ContextMenu.Group>
                        <ContextMenu.Separator className="my-1 h-px bg-[var(--rr-line)]" />
                        <ContextMenu.Group>
                          <CtxItem
                            icon={<Copy className="size-4" />}
                            label={t("ctxCopyArchivePath")}
                            onSelect={() => navigator.clipboard?.writeText(e.path)}
                          />
                        </ContextMenu.Group>
                      </ContextMenu.Content>
                    </ContextMenu.Portal>
                  </ContextMenu.Root>
                );
              }

              const item = sortedDiskItems[vRow.index];
              if (!item) return null;
              const selected = selectedPaths.has(item.path);
              const focused = focusedPath === item.path;

              return (
                <ContextMenu.Root key={item.path}>
                  <ContextMenu.Trigger asChild>
                    <div
                      style={rowStyle}
                      role="option"
                      aria-selected={selected}
                      tabIndex={0}
                      onClick={(ev) => {
                        const selMode = ev.shiftKey
                          ? "range"
                          : ev.ctrlKey || ev.metaKey
                            ? "toggle"
                            : "single";
                        onSelectRow(item.path, selMode);
                      }}
                      onDoubleClick={() => onOpenDiskItem(item)}
                      className={cn(
                        "grid h-[var(--rr-h-row)] cursor-default grid-cols-[minmax(220px,1fr)_92px_92px_84px_144px_92px] items-center rounded-[var(--rr-r-8)] px-2 text-[13px] transition-colors duration-[80ms]",
                        selected
                          ? "bg-[var(--rr-selected)] text-foreground"
                          : "hover:bg-[var(--rr-wash)]",
                        focused && "ring-1 ring-inset ring-[var(--rr-signal-line)]",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2 pr-3">
                        <FileTypeIcon name={item.name} isDir={item.isDir} size={16} className="shrink-0" />
                        <span className={cn("truncate", selected && "font-medium")}>
                          {item.name}
                        </span>
                      </div>

                      <span className="tabular-nums text-right text-[12px] text-[var(--rr-text-muted)]">
                        {item.isDir ? "-" : formatBytes(item.size)}
                      </span>

                      <span className="text-right text-[12px] text-[var(--rr-text-subtle)]">
                        {item.isDir ? t("typeFolder") : item.isArchive ? t("typeArchive") : t("typeFile")}
                      </span>

                      <span className="text-right text-[12px] text-[var(--rr-text-subtle)]">-</span>

                      <span className="tabular-nums text-right text-[12px] text-[var(--rr-text-subtle)]">
                        {item.modified ?? "-"}
                      </span>

                      <span className="text-right text-[12px] text-[var(--rr-text-subtle)]">
                        {t("typeDisk")}
                      </span>
                    </div>
                  </ContextMenu.Trigger>

                  <ContextMenu.Portal>
                    <ContextMenu.Content className="min-w-[220px] rounded-[var(--rr-r-12)] bg-[var(--rr-overlay)] p-1 text-foreground shadow-[var(--rr-elev-menu)]">
                      <ContextMenu.Group>
                        <CtxItem
                          icon={<FolderOpen className="size-4" />}
                          label={
                            item.isArchive
                              ? t("openArchive")
                              : item.isDir
                                ? t("ctxOpenFolder")
                                : t("ctxSelect")
                          }
                          onSelect={() => onOpenDiskItem(item)}
                        />
                        <CtxItem
                          icon={<PackagePlus className="size-4" />}
                          label={t("ctxCompressWithIctc")}
                          onSelect={onCreateFromDiskSelection}
                        />
                      </ContextMenu.Group>
                      <ContextMenu.Separator className="my-1 h-px bg-[var(--rr-line)]" />
                      <ContextMenu.Group>
                        <CtxItem
                          icon={<Copy className="size-4" />}
                          label={t("ctxCopyPath")}
                          onSelect={() => navigator.clipboard?.writeText(item.path)}
                        />
                      </ContextMenu.Group>
                    </ContextMenu.Content>
                  </ContextMenu.Portal>
                </ContextMenu.Root>
              );
            })}
          </div>
        ) : null}
      </div>

      {dropHover ? <DropOverlay message={t("dropHintList")} /> : null}
    </div>
  );
}

function SortHeader({
  label,
  field,
  active,
  dir,
  align = "left",
  onClick,
}: {
  label: string;
  field: SortField;
  active: SortField;
  dir: SortDir;
  align?: "left" | "right";
  onClick: (field: SortField) => void;
}) {
  const isActive = active === field;
  return (
    <button
      type="button"
      onClick={() => onClick(field)}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1 rounded-[var(--rr-r-4)] px-1 py-0.5 transition-colors hover:bg-[var(--rr-wash)] hover:text-foreground",
        align === "right" ? "justify-end" : "justify-start",
        isActive && "font-semibold text-foreground",
      )}
    >
      <span>{label}</span>
      {isActive ? (
        dir === "asc" ? (
          <ArrowUp className="size-3 text-[var(--rr-signal)]" />
        ) : (
          <ArrowDown className="size-3 text-[var(--rr-signal)]" />
        )
      ) : null}
    </button>
  );
}

function CtxItem({
  icon,
  label,
  onSelect,
}: {
  icon: React.ReactNode;
  label: string;
  onSelect: () => void;
}) {
  return (
    <ContextMenu.Item
      onSelect={onSelect}
      className="flex h-[30px] cursor-pointer items-center gap-2.5 rounded-[var(--rr-r-8)] px-2.5 text-[13px] outline-none select-none data-[highlighted]:bg-[var(--rr-wash)]"
    >
      <span className="text-[var(--rr-text-muted)]">{icon}</span>
      <span>{label}</span>
    </ContextMenu.Item>
  );
}

function DropOverlay({ message }: { message: string }) {
  return (
    <div className="pointer-events-none absolute inset-2 flex items-center justify-center rounded-[var(--rr-r-12)] border-2 border-dashed border-[var(--rr-signal)] bg-[var(--rr-signal-wash)]">
      <div className="rounded-[var(--rr-r-8)] bg-[var(--rr-overlay)] px-4 py-2 text-[13px] font-semibold text-foreground shadow-[var(--rr-elev-menu)]">
        {message}
      </div>
    </div>
  );
}
