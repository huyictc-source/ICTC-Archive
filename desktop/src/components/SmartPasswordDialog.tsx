import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, Field, FieldGroup, FieldLabel, Input, Switch } from "@/components/ui/primitives";
import { useI18n } from "@/lib/i18n";
import {
  discoverPasswordHints,
  pickSingleFile,
  tryPasswordCandidates,
  tryPersonalWordlist,
} from "@/lib/tauri";
import type { PasswordCandidate, PasswordHintBundle } from "@/types/archive";

interface SmartPasswordDialogProps {
  open: boolean;
  archivePath: string;
  archiveName: string;
  errorMessage: string | null;
  savedPasswords: string[];
  onSavePasswordToVault: (pw: string) => void;
  onOpenChange: (open: boolean) => void;
  onSubmit: (password: string) => void;
}

export function SmartPasswordDialog({
  open,
  archivePath,
  archiveName,
  errorMessage,
  savedPasswords,
  onSavePasswordToVault,
  onOpenChange,
  onSubmit,
}: SmartPasswordDialogProps) {
  const { t } = useI18n();
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [saveToVault, setSaveToVault] = useState(false);

  const [hints, setHints] = useState<PasswordHintBundle | null>(null);
  const [activeDocTab, setActiveDocTab] = useState<string | null>(null);
  const [trying, setTrying] = useState(false);
  const [tryStatus, setTryStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setPw("");
    setShowPw(false);
    setTryStatus(null);
    setHints(null);
    setActiveDocTab(null);

    if (!archivePath) return;
    let cancelled = false;
    void discoverPasswordHints(archivePath)
      .then((bundle) => {
        if (cancelled) return;
        setHints(bundle);
        if (bundle.archiveComment) {
          setActiveDocTab("__comment__");
        } else if (bundle.companionFiles.length > 0) {
          setActiveDocTab(bundle.companionFiles[0].name);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, archivePath]);

  const allCandidates = useMemo<PasswordCandidate[]>(() => {
    const out: PasswordCandidate[] = [];
    const seen = new Set<string>();
    for (const c of hints?.candidates ?? []) {
      if (c.value && !seen.has(c.value)) {
        seen.add(c.value);
        out.push(c);
      }
    }
    for (const v of savedPasswords) {
      if (v && !seen.has(v)) {
        seen.add(v);
        out.push({ value: v, source: "vault", sourceLabel: t("pwSourceVault") });
      }
    }
    return out;
  }, [hints, savedPasswords, t]);

  const sourceBadge = (src: string, label: string) => {
    if (src === "filename") return t("pwSourceFilename");
    if (src === "comment") return t("pwSourceComment");
    if (src === "vault") return t("pwSourceVault");
    return label || t("pwSourceCompanion");
  };

  const handleAutoTry = async () => {
    if (!archivePath || allCandidates.length === 0) return;
    setTrying(true);
    setTryStatus(null);
    try {
      const res = await tryPasswordCandidates(archivePath, allCandidates);
      if (res.found && res.password) {
        setPw(res.password);
        setTryStatus({
          ok: true,
          text: t("pwFoundFrom", {
            source: sourceBadge(res.source ?? "", res.sourceLabel ?? ""),
            count: res.testedCount,
          }),
        });
      } else {
        setTryStatus({
          ok: false,
          text: t("pwNotFound", { count: res.testedCount }),
        });
      }
    } catch (e) {
      setTryStatus({ ok: false, text: String((e as { message?: string })?.message ?? e) });
    } finally {
      setTrying(false);
    }
  };

  const handleWordlistTry = async () => {
    if (!archivePath) return;
    const picked = await pickSingleFile(t("pwTryWordlist"));
    if (!picked) return;
    setTrying(true);
    setTryStatus(null);
    try {
      const res = await tryPersonalWordlist(archivePath, picked);
      if (res.found && res.password) {
        setPw(res.password);
        setTryStatus({
          ok: true,
          text: t("pwFoundFrom", {
            source: res.sourceLabel ?? "wordlist.txt",
            count: res.testedCount,
          }),
        });
      } else {
        setTryStatus({
          ok: false,
          text: t("pwNotFound", { count: res.testedCount }),
        });
      }
    } catch (e) {
      setTryStatus({ ok: false, text: String((e as { message?: string })?.message ?? e) });
    } finally {
      setTrying(false);
    }
  };

  const hasDocs = Boolean(hints?.archiveComment || (hints?.companionFiles.length ?? 0) > 0);
  const activeDocContent =
    activeDocTab === "__comment__"
      ? hints?.archiveComment ?? ""
      : hints?.companionFiles.find((f) => f.name === activeDocTab)?.preview ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (saveToVault && pw.trim()) {
              onSavePasswordToVault(pw);
            }
            onSubmit(pw);
          }}
        >
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--rr-r-8)] bg-[var(--rr-signal-wash)] text-[var(--rr-signal)]">
                <Lock className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <DialogTitle>{t("passwordRequired")}</DialogTitle>
                <DialogDescription className="truncate">
                  {t("passwordPromptDesc", { name: archiveName })}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <FieldGroup className="mt-4">
            {/* Password input with Eye toggle & Paste */}
            <Field>
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="archive-pw-prompt">{t("password")}</FieldLabel>
                {capsLock ? (
                  <span className="text-[11px] font-semibold text-[var(--rr-warn)]">
                    {t("pwCapsLock")}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Input
                    id="archive-pw-prompt"
                    type={showPw ? "text" : "password"}
                    value={pw}
                    onChange={(e) => setPw(e.target.value)}
                    onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                    className="pr-9 font-mono"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    aria-label={showPw ? t("pwHide") : t("pwShow")}
                    className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-[var(--rr-text-subtle)] hover:text-foreground"
                  >
                    {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      const clip = await navigator.clipboard.readText();
                      if (clip) setPw(clip.trim());
                    } catch {}
                  }}
                >
                  <ClipboardPaste data-icon="inline-start" />
                  {t("pwPaste")}
                </Button>
              </div>
            </Field>

            {/* Smart Auto-Try & Wordlist Recovery Action Bar */}
            <div className="flex flex-wrap items-center gap-2 rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] p-2.5">
              <Button
                type="button"
                size="sm"
                variant="default"
                disabled={trying || allCandidates.length === 0}
                onClick={() => void handleAutoTry()}
              >
                <Wand2 data-icon="inline-start" />
                {trying
                  ? t("pwAutoTrying")
                  : t("pwAutoTry", { count: allCandidates.length })}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={trying}
                onClick={() => void handleWordlistTry()}
              >
                <KeyRound data-icon="inline-start" />
                {t("pwTryWordlist")}
              </Button>
            </div>

            {tryStatus ? (
              <Alert variant={tryStatus.ok ? "default" : "destructive"}>
                {tryStatus.ok ? (
                  <CheckCircle2 className="size-4 shrink-0 text-[var(--rr-synced)]" />
                ) : (
                  <AlertCircle className="size-4 shrink-0" />
                )}
                <span>{tryStatus.text}</span>
              </Alert>
            ) : null}

            {/* 1-Click Smart Suggestion Chips */}
            {allCandidates.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--rr-text-muted)]">
                  <Sparkles className="size-3 text-[var(--rr-signal)]" />
                  {t("pwSuggestionsTitle")}
                </span>
                <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                  {allCandidates.slice(0, 12).map((c) => (
                    <button
                      key={`${c.source}-${c.value}`}
                      type="button"
                      onClick={() => setPw(c.value)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--rr-r-4)] border border-[var(--rr-line-strong)] bg-[var(--rr-paper)] px-2 py-1 text-[11px] transition-colors hover:border-[var(--rr-signal-line)] hover:bg-[var(--rr-signal-wash)]"
                    >
                      <span className="font-mono font-semibold text-foreground">{c.value}</span>
                      <span className="rounded bg-[var(--rr-wash)] px-1 text-[10px] text-[var(--rr-text-subtle)]">
                        {sourceBadge(c.source, c.sourceLabel)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[var(--rr-text-subtle)]">{t("pwNoHintsFound")}</p>
            )}

            {/* Companion Files & ZIP Comment Inline Viewer */}
            {hasDocs ? (
              <div className="flex flex-col gap-1.5 rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-paper)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--rr-text-muted)]">
                    <FileText className="size-3.5 text-[var(--rr-signal)]" />
                    {t("pwCompanionViewer")}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {hints?.archiveComment ? (
                      <button
                        type="button"
                        onClick={() => setActiveDocTab("__comment__")}
                        className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                          activeDocTab === "__comment__"
                            ? "bg-[var(--rr-signal-wash)] text-[var(--rr-signal)]"
                            : "bg-[var(--rr-wash)] text-[var(--rr-text-muted)] hover:text-foreground"
                        }`}
                      >
                        ZIP Comment
                      </button>
                    ) : null}
                    {hints?.companionFiles.map((f) => (
                      <button
                        key={f.name}
                        type="button"
                        onClick={() => setActiveDocTab(f.name)}
                        className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                          activeDocTab === f.name
                            ? "bg-[var(--rr-signal-wash)] text-[var(--rr-signal)]"
                            : "bg-[var(--rr-wash)] text-[var(--rr-text-muted)] hover:text-foreground"
                        }`}
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
                <pre className="selectable-text max-h-28 overflow-y-auto rounded-[var(--rr-r-4)] bg-[var(--rr-wash)] p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground">
                  {activeDocContent}
                </pre>
              </div>
            ) : null}

            <Field orientation="horizontal">
              <FieldLabel>{t("pwSaveToVault")}</FieldLabel>
              <Switch checked={saveToVault} onCheckedChange={setSaveToVault} />
            </Field>

            {errorMessage ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4 shrink-0" />
                <span>{errorMessage}</span>
              </Alert>
            ) : null}
          </FieldGroup>

          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit">{t("unlockArchive")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
