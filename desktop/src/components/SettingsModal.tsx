import React, { useState } from "react";
import {
  AlertCircle,
  Check,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Monitor,
  Palette,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Alert, Field, FieldDescription, FieldLabel, Input, Switch } from "@/components/ui/primitives";
import { RustyRarMark } from "@/components/FileIcons";
import { useI18n, type Language } from "@/lib/i18n";
import type { ContextMenuStatus, DensityMode, ThemeMode, UpdateInfo } from "@/types/archive";

type SettingsSection = "appearance" | "system" | "vault" | "updates" | "about";

interface SettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  density: DensityMode;
  onDensityChange: (density: DensityMode) => void;
  contextMenuStatus: ContextMenuStatus;
  onToggleContextMenu: (enable: boolean) => Promise<void>;
  savedPasswords: string[];
  onAddSavedPassword: (pw: string) => void;
  onRemoveSavedPassword: (pw: string) => void;
  onClearSavedPasswords: () => void;
  appVersion: string;
  updateInfo: UpdateInfo | null;
  checkingUpdate: boolean;
  installingUpdate: boolean;
  updateError: string | null;
  autoCheckUpdates: boolean;
  onAutoCheckUpdatesChange: (enabled: boolean) => void;
  onCheckUpdate: () => Promise<void>;
  onInstallUpdate: () => Promise<void>;
}

const THEME_CARDS: {
  id: ThemeMode;
  bg: string;
  sidebar: string;
  paper: string;
  accent: string;
  border: string;
}[] = [
  { id: "system", bg: "#e2e8f0", sidebar: "#0f172a", paper: "#ffffff", accent: "#2563eb", border: "#cbd5e1" },
  { id: "light", bg: "#f8fafc", sidebar: "#f1f5f9", paper: "#ffffff", accent: "#2563eb", border: "#e2e8f0" },
  { id: "dark", bg: "#0b0f19", sidebar: "#111827", paper: "#1e293b", accent: "#60a5fa", border: "#334155" },
  { id: "gray", bg: "#1a1f2c", sidebar: "#232938", paper: "#2d3548", accent: "#60a5fa", border: "#475569" },
];

export function SettingsModal({
  open,
  onOpenChange,
  theme,
  onThemeChange,
  density,
  onDensityChange,
  contextMenuStatus,
  onToggleContextMenu,
  savedPasswords,
  onAddSavedPassword,
  onRemoveSavedPassword,
  onClearSavedPasswords,
  appVersion,
  updateInfo,
  checkingUpdate,
  installingUpdate,
  updateError,
  autoCheckUpdates,
  onAutoCheckUpdatesChange,
  onCheckUpdate,
  onInstallUpdate,
}: SettingsModalProps) {
  const { lang, setLang, t } = useI18n();
  const [section, setSection] = useState<SettingsSection>("appearance");
  const [savingCtx, setSavingCtx] = useState(false);
  const [ctxErr, setCtxErr] = useState<string | null>(null);
  const [newVaultPw, setNewVaultPw] = useState("");
  const [revealVault, setRevealVault] = useState(false);

  const navItems: { id: SettingsSection; label: string; icon: React.ReactNode; badge?: string }[] = [
    { id: "appearance", label: t("settingsNavAppearance"), icon: <Palette className="size-4" /> },
    { id: "system", label: t("settingsNavSystem"), icon: <Monitor className="size-4" /> },
    {
      id: "vault",
      label: t("settingsNavVault"),
      icon: <KeyRound className="size-4" />,
      badge: savedPasswords.length > 0 ? String(savedPasswords.length) : undefined,
    },
    {
      id: "updates",
      label: t("settingsNavUpdates"),
      icon: <RefreshCw className="size-4" />,
      badge: updateInfo?.updateAvailable ? "NEW" : undefined,
    },
    { id: "about", label: t("settingsNavAbout"), icon: <Info className="size-4" /> },
  ];

  const themeLabel = (id: ThemeMode) =>
    id === "system"
      ? t("themeSystemOpt")
      : id === "light"
        ? t("themeLightOpt")
        : id === "dark"
          ? t("themeDarkOpt")
          : t("themeGrayOpt");

  const handleCtxToggle = async (next: boolean) => {
    setSavingCtx(true);
    setCtxErr(null);
    try {
      await onToggleContextMenu(next);
    } catch (e) {
      setCtxErr(String(e));
    } finally {
      setSavingCtx(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[760px] overflow-hidden p-0">
        <DialogTitle className="sr-only">{t("settingsTitle")}</DialogTitle>
        <div className="flex h-[510px] w-full">
          {/* Left ICTC Signature Rail */}
          <aside className="flex w-[216px] shrink-0 flex-col border-r border-[var(--rr-line)] bg-[var(--rr-frame)] p-3">
            {/* Brand Header */}
            <div className="mb-4 flex items-center gap-2.5 rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-paper)] p-2.5">
              <RustyRarMark size={28} />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-bold tracking-tight text-foreground">
                  {t("appName")}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-[var(--rr-signal-wash)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--rr-signal)]">
                    {t("proBadge")}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--rr-text-subtle)]">
                    v{appVersion}
                  </span>
                </div>
              </div>
            </div>

            {/* Vertical Nav */}
            <nav className="flex flex-1 flex-col gap-1" aria-label={t("settingsTitle")}>
              {navItems.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`relative flex h-9 w-full cursor-pointer items-center justify-between rounded-[var(--rr-r-8)] px-2.5 text-[13px] transition-colors ${
                      active
                        ? "bg-[var(--rr-selected)] font-semibold text-[var(--rr-signal)]"
                        : "text-[var(--rr-text-muted)] hover:bg-[var(--rr-wash)] hover:text-foreground"
                    }`}
                  >
                    {active ? (
                      <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r bg-[var(--rr-signal)]" />
                    ) : null}
                    <span className="flex items-center gap-2.5">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {item.badge ? (
                      <span className="rounded-[var(--rr-r-4)] bg-[var(--rr-signal)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[var(--rr-on-signal)]">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="mt-2 border-t border-[var(--rr-line)] pt-2 text-center text-[10px] text-[var(--rr-text-subtle)]">
              ICTC · MIT Open Source
            </div>
          </aside>

          {/* Right Content Pane */}
          <div className="flex min-w-0 flex-1 flex-col bg-[var(--rr-paper)]">
            <div className="flex-1 overflow-y-auto p-5">
              {/* SECTION 1: APPEARANCE */}
              {section === "appearance" ? (
                <div className="flex flex-col gap-5">
                  <div>
                    <h3 className="text-[15px] font-semibold text-foreground">
                      {t("settingsNavAppearance")}
                    </h3>
                    <p className="text-[12px] text-[var(--rr-text-subtle)]">{t("settingsDesc")}</p>
                  </div>

                  {/* Visual Theme Cards */}
                  <div className="flex flex-col gap-2">
                    <span className="text-[12px] font-semibold text-foreground">
                      {t("colorTheme")}
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      {THEME_CARDS.map((card) => {
                        const selected = theme === card.id;
                        return (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => onThemeChange(card.id)}
                            className={`flex cursor-pointer flex-col gap-2 rounded-[var(--rr-r-8)] border p-2.5 text-left transition-colors ${
                              selected
                                ? "border-[var(--rr-signal)] bg-[var(--rr-signal-wash)]"
                                : "border-[var(--rr-line)] bg-[var(--rr-frame)] hover:border-[var(--rr-line-strong)]"
                            }`}
                          >
                            {/* Mini flat wireframe preview */}
                            <div
                              className="flex h-11 w-full overflow-hidden rounded-[4px] border"
                              style={{ backgroundColor: card.bg, borderColor: card.border }}
                            >
                              <div
                                className="w-1/4 border-r"
                                style={{ backgroundColor: card.sidebar, borderColor: card.border }}
                              />
                              <div className="flex flex-1 flex-col gap-1.5 p-1.5" style={{ backgroundColor: card.paper }}>
                                <div className="h-1.5 w-1/2 rounded-full" style={{ backgroundColor: card.accent }} />
                                <div className="h-1 w-3/4 rounded-full opacity-30" style={{ backgroundColor: card.border }} />
                                <div className="h-1 w-2/3 rounded-full opacity-30" style={{ backgroundColor: card.border }} />
                              </div>
                            </div>
                            <div className="flex items-center justify-between text-[12px] font-medium text-foreground">
                              <span className="truncate">{themeLabel(card.id)}</span>
                              {selected ? (
                                <Check className="size-3.5 shrink-0 text-[var(--rr-signal)]" />
                              ) : null}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Language Segmented Selector */}
                  <div className="flex flex-col gap-2">
                    <span className="text-[12px] font-semibold text-foreground">
                      {t("languageLabel")}
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ["vi", "Tiếng Việt (Mặc định)"],
                          ["en", "English"],
                        ] as [Language, string][]
                      ).map(([code, label]) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setLang(code)}
                          className={`flex h-9 cursor-pointer items-center justify-between rounded-[var(--rr-r-8)] border px-3 text-[12px] font-medium transition-colors ${
                            lang === code
                              ? "border-[var(--rr-signal)] bg-[var(--rr-signal-wash)] text-[var(--rr-signal)]"
                              : "border-[var(--rr-line)] bg-[var(--rr-frame)] text-foreground hover:border-[var(--rr-line-strong)]"
                          }`}
                        >
                          <span>{label}</span>
                          {lang === code ? <Check className="size-3.5" /> : null}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Row Density */}
                  <div className="flex flex-col gap-2">
                    <span className="text-[12px] font-semibold text-foreground">
                      {t("listDensity")}
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["compact", t("densityCompact")],
                          ["standard", t("densityStandard")],
                          ["comfortable", t("densityComfortable")],
                        ] as [DensityMode, string][]
                      ).map(([d, label]) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => onDensityChange(d)}
                          className={`h-8 cursor-pointer rounded-[var(--rr-r-8)] border px-2 text-[12px] font-medium transition-colors ${
                            density === d
                              ? "border-[var(--rr-signal)] bg-[var(--rr-signal-wash)] text-[var(--rr-signal)]"
                              : "border-[var(--rr-line)] bg-[var(--rr-frame)] text-foreground hover:border-[var(--rr-line-strong)]"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}

              {/* SECTION 2: WINDOWS SHELL */}
              {section === "system" ? (
                <div className="flex flex-col gap-4">
                  <div>
                    <h3 className="text-[15px] font-semibold text-foreground">
                      {t("settingsNavSystem")}
                    </h3>
                  </div>

                  <div className="rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-3.5">
                    <Field orientation="horizontal">
                      <div className="flex flex-col pr-4">
                        <FieldLabel>{t("contextMenuLabel")}</FieldLabel>
                        <FieldDescription>{t("contextMenuDesc")}</FieldDescription>
                      </div>
                      <Switch
                        checked={contextMenuStatus.enabled}
                        disabled={!contextMenuStatus.supported || savingCtx}
                        onCheckedChange={handleCtxToggle}
                        aria-label={t("contextMenuLabel")}
                      />
                    </Field>
                    {contextMenuStatus.executable ? (
                      <div className="mt-2.5 truncate rounded bg-[var(--rr-paper)] px-2 py-1 font-mono text-[11px] text-[var(--rr-text-subtle)]">
                        {contextMenuStatus.executable}
                      </div>
                    ) : null}
                  </div>

                  {ctxErr ? (
                    <Alert variant="destructive">
                      <AlertCircle className="size-4 shrink-0" />
                      <span>{ctxErr}</span>
                    </Alert>
                  ) : null}

                  <div className="rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-3.5">
                    <div className="mb-2 text-[12px] font-semibold text-foreground">
                      {t("settingsSupportedFormats")}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[".ZIP", ".7Z", ".RAR", ".TAR", ".TAR.GZ", ".TAR.ZST", ".GZ", ".ZST"].map(
                        (ext) => (
                          <span
                            key={ext}
                            className="rounded-[var(--rr-r-4)] border border-[var(--rr-line)] bg-[var(--rr-paper)] px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground"
                          >
                            {ext}
                          </span>
                        ),
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-3.5">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--rr-synced)]" />
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[12px] font-semibold text-foreground">
                        {t("settingsPrivacyTitle")}
                      </span>
                      <span className="text-[12px] text-[var(--rr-text-subtle)]">
                        {t("settingsPrivacyDesc")}
                      </span>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* SECTION 3: PERSONAL PASSWORD VAULT */}
              {section === "vault" ? (
                <div className="flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-[15px] font-semibold text-foreground">
                        {t("settingsVaultTitle")}
                      </h3>
                      <p className="text-[12px] text-[var(--rr-text-subtle)]">
                        {t("settingsVaultDesc")}
                      </p>
                    </div>
                    {savedPasswords.length > 0 ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => setRevealVault((r) => !r)}
                      >
                        {revealVault ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </Button>
                    ) : null}
                  </div>

                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newVaultPw.trim()) return;
                      onAddSavedPassword(newVaultPw.trim());
                      setNewVaultPw("");
                    }}
                  >
                    <Input
                      value={newVaultPw}
                      onChange={(e) => setNewVaultPw(e.target.value)}
                      placeholder={t("settingsVaultPlaceholder")}
                      className="font-mono"
                    />
                    <Button type="submit" size="sm">
                      <Plus data-icon="inline-start" />
                      {t("settingsVaultAdd")}
                    </Button>
                  </form>

                  <div className="max-h-56 overflow-y-auto rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-2">
                    {savedPasswords.length === 0 ? (
                      <div className="px-2 py-4 text-center text-[12px] text-[var(--rr-text-subtle)]">
                        {t("settingsVaultEmpty")}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {savedPasswords.map((pw) => (
                          <div
                            key={pw}
                            className="flex items-center justify-between rounded-[var(--rr-r-4)] bg-[var(--rr-paper)] px-2.5 py-1.5 text-[12px]"
                          >
                            <span className="font-mono text-foreground">
                              {revealVault ? pw : "•".repeat(Math.min(14, Math.max(6, pw.length)))}
                            </span>
                            <button
                              type="button"
                              onClick={() => onRemoveSavedPassword(pw)}
                              aria-label="Remove password"
                              className="cursor-pointer text-[var(--rr-text-subtle)] hover:text-[var(--rr-danger)]"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {savedPasswords.length > 0 ? (
                    <div className="flex justify-end">
                      <Button type="button" size="xs" variant="outline" onClick={onClearSavedPasswords}>
                        {t("settingsVaultClearAll")}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* SECTION 4: UPDATES */}
              {section === "updates" ? (
                <div className="flex flex-col gap-4">
                  <div>
                    <h3 className="text-[15px] font-semibold text-foreground">
                      {t("updatesTitle")}
                    </h3>
                  </div>

                  <div className="rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-3.5">
                    <Field orientation="horizontal">
                      <div className="flex flex-col pr-4">
                        <FieldLabel>{t("autoCheckUpdatesLabel")}</FieldLabel>
                        <FieldDescription>{t("autoCheckUpdatesDesc")}</FieldDescription>
                      </div>
                      <Switch
                        checked={autoCheckUpdates}
                        onCheckedChange={onAutoCheckUpdatesChange}
                        aria-label={t("autoCheckUpdatesLabel")}
                      />
                    </Field>
                  </div>

                  <div className="flex flex-col gap-3 rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[13px] font-semibold text-foreground">
                          {checkingUpdate
                            ? t("checkingUpdates")
                            : updateInfo?.updateAvailable
                              ? t("updateNewAvailable", {
                                  latest: updateInfo.latestVersion,
                                  current: appVersion,
                                })
                              : updateInfo
                                ? t("upToDate", { current: appVersion })
                                : t("currentVersion", { current: appVersion })}
                        </span>
                        <span className="flex items-center gap-1 text-[11px] text-[var(--rr-synced)]">
                          <ShieldCheck className="size-3.5" />
                          GitHub Releases · SHA-256 Verified
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={checkingUpdate || installingUpdate}
                          onClick={() => void onCheckUpdate()}
                        >
                          {checkingUpdate ? t("checking") : t("checkNow")}
                        </Button>
                        {updateInfo?.updateAvailable &&
                        updateInfo.installerUrl &&
                        updateInfo.installerName ? (
                          <Button
                            size="sm"
                            disabled={installingUpdate}
                            onClick={() => void onInstallUpdate()}
                          >
                            <Download data-icon="inline-start" />
                            {installingUpdate ? t("updating") : t("updateNow")}
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {updateInfo?.updateAvailable && updateInfo.notes ? (
                      <div className="max-h-32 overflow-y-auto rounded-[var(--rr-r-4)] border border-[var(--rr-line)] bg-[var(--rr-paper)] p-2.5 text-[11px] whitespace-pre-wrap text-[var(--rr-text-muted)]">
                        {updateInfo.notes.slice(0, 700)}
                      </div>
                    ) : null}
                  </div>

                  {updateError ? (
                    <Alert variant="destructive">
                      <AlertCircle className="size-4 shrink-0" />
                      <span>{updateError}</span>
                    </Alert>
                  ) : null}
                </div>
              ) : null}

              {/* SECTION 5: ABOUT ICTC */}
              {section === "about" ? (
                <div className="flex flex-col gap-4">
                  <div className="flex items-center gap-4 rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-4">
                    <RustyRarMark size={52} />
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-[18px] font-bold tracking-tight text-foreground">
                          {t("appName")}
                        </h3>
                        <span className="rounded bg-[var(--rr-signal)] px-2 py-0.5 text-[10px] font-bold text-[var(--rr-on-signal)]">
                          {t("proBadge")}
                        </span>
                      </div>
                      <p className="text-[12px] text-[var(--rr-text-muted)]">
                        {t("aboutDesc", { version: appVersion })}
                      </p>
                      <a
                        href="https://github.com/huyictc-source/ICTC-Archive"
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-[var(--rr-signal)] hover:underline"
                      >
                        github.com/huyictc-source/ICTC-Archive
                        <ExternalLink className="size-3" />
                      </a>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      ["Rust Core", "Memory-safe"],
                      ["Tauri v2", "Lightweight UI"],
                      ["AES-256", "Zstd · LZMA2"],
                    ].map(([title, sub]) => (
                      <div
                        key={title}
                        className="rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-frame)] p-2.5 text-center"
                      >
                        <div className="text-[12px] font-semibold text-foreground">{title}</div>
                        <div className="text-[11px] text-[var(--rr-text-subtle)]">{sub}</div>
                      </div>
                    ))}
                  </div>

                  <p className="text-[11px] leading-relaxed text-[var(--rr-text-subtle)]">
                    MIT Open Source License. Built &amp; branded by ICTC, evolved from the open-source RustyRAR project.
                  </p>
                </div>
              ) : null}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end border-t border-[var(--rr-line)] px-5 py-3">
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                {t("done")}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
