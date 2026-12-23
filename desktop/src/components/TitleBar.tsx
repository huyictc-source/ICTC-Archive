import React from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Minus,
  Monitor,
  Moon,
  Search,
  Settings,
  Square,
  Sun,
  Contrast,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Keycap, SimpleTooltip } from "@/components/ui/primitives";
import { RustyRarMark } from "@/components/FileIcons";
import { useI18n } from "@/lib/i18n";
import { windowControls } from "@/lib/tauri";
import type { ThemeMode } from "@/types/archive";

interface TitleBarProps {
  canBack: boolean;
  canForward: boolean;
  canUp: boolean;
  onBack: () => void;
  onForward: () => void;
  onUp: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  theme: ThemeMode;
  onCycleTheme: () => void;
  onOpenSettings: () => void;
  onOpenUpdateModal: () => void;
  updateAvailableVersion?: string | null;
}

export function TitleBar({
  canBack,
  canForward,
  canUp,
  onBack,
  onForward,
  onUp,
  searchQuery,
  onSearchChange,
  searchInputRef,
  theme,
  onCycleTheme,
  onOpenSettings,
  onOpenUpdateModal,
  updateAvailableVersion,
}: TitleBarProps) {
  const { lang, toggleLang, t } = useI18n();
  const themeLabel =
    theme === "system"
      ? t("themeSystem")
      : theme === "light"
        ? t("themeLight")
        : theme === "dark"
          ? t("themeDark")
          : t("themeGray");

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button, input")) return;
        windowControls.toggleMaximize();
      }}
      className="flex h-11 shrink-0 items-center justify-between gap-3 px-2 select-none"
    >
      {/* Left: Brand + Explorer navigation */}
      <div className="flex items-center gap-1.5" data-tauri-drag-region>
        <div className="flex items-center gap-2 px-2" data-tauri-drag-region>
          <RustyRarMark size={18} />
          <span className="text-[13px] font-semibold tracking-tight text-foreground">
            {t("appName")}
          </span>
          <span className="hidden rounded-[var(--rr-r-4)] border border-[var(--rr-signal-line)] bg-[var(--rr-signal-wash)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--rr-signal)] md:inline-flex">
            {t("proBadge")}
          </span>
        </div>

        <div className="ml-1 flex items-center gap-0.5">
          <SimpleTooltip content={t("back")}>
            <Button
              variant="ghost"
              size="icon"
              disabled={!canBack}
              onClick={onBack}
              aria-label={t("back")}
            >
              <ArrowLeft />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip content={t("forward")}>
            <Button
              variant="ghost"
              size="icon"
              disabled={!canForward}
              onClick={onForward}
              aria-label={t("forward")}
            >
              <ArrowRight />
            </Button>
          </SimpleTooltip>
          <SimpleTooltip content={t("upFolder")}>
            <Button
              variant="ghost"
              size="icon"
              disabled={!canUp}
              onClick={onUp}
              aria-label={t("upFolder")}
            >
              <ArrowUp />
            </Button>
          </SimpleTooltip>
        </div>
      </div>

      {/* Center: Flat quiet search box */}
      <div className="flex max-w-[460px] flex-1 items-center" data-tauri-drag-region>
        <div className="relative flex h-8 w-full items-center rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] transition-colors duration-[120ms] focus-within:border-[var(--rr-signal-line)] focus-within:bg-[var(--rr-surface)]">
          <Search
            className="pointer-events-none absolute left-2.5 size-3.5 shrink-0 text-[var(--rr-text-subtle)]"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t("filterPlaceholder")}
            aria-label={t("filterPlaceholder")}
            className="h-full w-full rounded-[var(--rr-r-8)] bg-transparent pr-14 pl-8 text-[13px] text-foreground placeholder:text-[var(--rr-text-subtle)]"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label={t("clearFilter")}
              className="absolute right-1.5 inline-flex size-5 cursor-pointer items-center justify-center rounded-[var(--rr-r-4)] text-[var(--rr-text-subtle)] hover:bg-[var(--rr-wash-strong)] hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          ) : (
            <Keycap className="pointer-events-none absolute right-2 hidden sm:inline-flex">
              Ctrl+F
            </Keycap>
          )}
        </div>
      </div>

      {/* Right: Language, Theme, Settings, Native-style Window Captions */}
      <div className="flex items-center gap-0.5">
        <SimpleTooltip content={t("switchLangTooltip")}>
          <button
            type="button"
            onClick={toggleLang}
            aria-label={t("switchLangTooltip")}
            className="mr-0.5 inline-flex h-7 cursor-pointer items-center justify-center rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] px-2 font-mono text-[11px] font-semibold text-foreground transition-colors hover:bg-[var(--rr-wash-strong)]"
          >
            {lang.toUpperCase()}
          </button>
        </SimpleTooltip>

        <SimpleTooltip content={themeLabel}>
          <Button
            variant="ghost"
            size="icon"
            onClick={onCycleTheme}
            aria-label={themeLabel}
          >
            {theme === "system" ? (
              <Monitor />
            ) : theme === "light" ? (
              <Sun />
            ) : theme === "dark" ? (
              <Moon />
            ) : (
              <Contrast />
            )}
          </Button>
        </SimpleTooltip>

        {updateAvailableVersion ? (
          <SimpleTooltip content={t("updateAvailable", { version: updateAvailableVersion })}>
            <button
              type="button"
              onClick={onOpenUpdateModal}
              className="mr-1 inline-flex h-7 cursor-pointer items-center gap-1 rounded-[var(--rr-r-8)] border border-[var(--rr-signal-line)] bg-[var(--rr-signal-wash)] px-2 text-[11px] font-medium text-[var(--rr-signal)] transition-colors hover:bg-[var(--rr-selected)]"
            >
              {t("updateBadge", { version: updateAvailableVersion })}
            </button>
          </SimpleTooltip>
        ) : null}

        <SimpleTooltip content={t("settings")}>
          <Button
            variant="ghost"
            size="icon"
            onClick={onOpenSettings}
            aria-label={t("settings")}
          >
            <Settings />
          </Button>
        </SimpleTooltip>

        <div className="ml-1 flex items-center">
          <button
            type="button"
            aria-label={t("minimize")}
            onClick={() => windowControls.minimize()}
            className="inline-flex h-8 w-10 cursor-pointer items-center justify-center rounded-[var(--rr-r-4)] text-[var(--rr-text-muted)] transition-colors hover:bg-[var(--rr-wash-strong)] hover:text-foreground"
          >
            <Minus className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label={t("maximize")}
            onClick={() => windowControls.toggleMaximize()}
            className="inline-flex h-8 w-10 cursor-pointer items-center justify-center rounded-[var(--rr-r-4)] text-[var(--rr-text-muted)] transition-colors hover:bg-[var(--rr-wash-strong)] hover:text-foreground"
          >
            <Square className="size-3" />
          </button>
          <button
            type="button"
            aria-label={t("close")}
            onClick={() => windowControls.close()}
            className="inline-flex h-8 w-10 cursor-pointer items-center justify-center rounded-[var(--rr-r-4)] text-[var(--rr-text-muted)] transition-colors hover:bg-[var(--rr-danger)] hover:text-white"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
