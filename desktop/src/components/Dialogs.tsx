import React, { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, Eye, EyeOff, FolderPlus, Lock, Plus, Trash2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Alert,
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  Input,
  Switch,
} from "@/components/ui/primitives";
import { pickFilesOrFolders, pickFolderDestination, pickSaveArchivePath } from "@/lib/tauri";
import { basename, dirname } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type {
  ArchiveFormat,
  CompressionLevel,
  ExtractTarget,
  ZipMethod,
} from "@/types/archive";

/* --- Create Archive Dialog --- */

interface CreateArchiveDialogProps {
  open: boolean;
  initialInputs: string[];
  onOpenChange: (open: boolean) => void;
  onConfirm: (opts: {
    inputs: string[];
    outputPath: string;
    format: ArchiveFormat;
    level: CompressionLevel;
    zipMethod: ZipMethod;
    password: string | null;
    comment: string | null;
    deleteSources: boolean;
    threads: number;
  }) => void;
}

const FORMAT_EXT: Record<ArchiveFormat, string> = {
  zip: "zip",
  seven_z: "7z",
  tar_gz: "tar.gz",
  zst: "zst",
  tar: "tar",
  tar_zst: "tar.zst",
  tar_xz: "tar.xz",
  gz: "gz",
  xz: "xz",
  rar: "rar",
};

export function CreateArchiveDialog({
  open,
  initialInputs,
  onOpenChange,
  onConfirm,
}: CreateArchiveDialogProps) {
  const { t } = useI18n();
  const [inputs, setInputs] = useState<string[]>(initialInputs);
  const [format, setFormat] = useState<ArchiveFormat>("zip");
  const [level, setLevel] = useState<CompressionLevel>("normal");
  const [zipMethod, setZipMethod] = useState<ZipMethod>("deflate");
  const [outputPath, setOutputPath] = useState<string>("");
  const [encrypt, setEncrypt] = useState(false);
  const [password, setPassword] = useState("");
  const [comment, setComment] = useState("");
  const [deleteSources, setDeleteSources] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [pwCopied, setPwCopied] = useState(false);
  const [threads, setThreads] = useState<string>("0");
  const [err, setErr] = useState<string | null>(null);

  const generateStrongPassword = () => {
    const charset = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*-_";
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    let out = "";
    for (let i = 0; i < bytes.length; i += 1) {
      out += charset[bytes[i] % charset.length];
    }
    setPassword(out);
    setShowPassword(true);
    setPwCopied(false);
  };

  const passwordStrength = (() => {
    if (!password) return 0;
    let score = 0;
    if (password.length >= 8) score += 1;
    if (password.length >= 12) score += 1;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
    if (/\d/.test(password)) score += 1;
    if (/[^A-Za-z0-9]/.test(password)) score += 1;
    if (score <= 1) return 1;
    if (score === 2) return 2;
    if (score <= 4) return 3;
    return 4;
  })();

  useEffect(() => {
    if (!open) return;
    setInputs(initialInputs);
    setErr(null);
    setEncrypt(false);
    setPassword("");
    setComment("");
    setDeleteSources(false);
    if (initialInputs.length > 0) {
      const first = initialInputs[0];
      const base = basename(first).replace(/\.[^.]+$/, "") || "archive";
      const sep = first.includes("\\") ? "\\" : "/";
      setOutputPath(`${dirname(first)}${sep}${base}.${FORMAT_EXT[format]}`);
    } else {
      setOutputPath("");
    }
  }, [open, initialInputs]);

  const handleFormatChange = (next: ArchiveFormat) => {
    setFormat(next);
    if (next !== "zip" && next !== "seven_z") {
      setEncrypt(false);
      setPassword("");
    }
    if (outputPath) {
      const stripped = outputPath.replace(/\.(zip|7z|tar\.gz|tar\.zst|tgz|tzst|tar|gz|zst)$/i, "");
      setOutputPath(`${stripped}.${FORMAT_EXT[next]}`);
    }
  };

  const supportsAes = format === "zip" || format === "seven_z";

  const addItems = async (dir: boolean) => {
    const picked = await pickFilesOrFolders(dir);
    if (picked.length === 0) return;
    setInputs((prev) => Array.from(new Set([...prev, ...picked])));
    if (!outputPath && picked[0]) {
      const first = picked[0];
      const base = basename(first).replace(/\.[^.]+$/, "") || "archive";
      const sep = first.includes("\\") ? "\\" : "/";
      setOutputPath(`${dirname(first)}${sep}${base}.${FORMAT_EXT[format]}`);
    }
  };

  const browseOutput = async () => {
    const def = outputPath || `archive.${FORMAT_EXT[format]}`;
    const chosen = await pickSaveArchivePath(def, FORMAT_EXT[format]);
    if (chosen) setOutputPath(chosen);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputs.length === 0) {
      setErr(t("errNoInputs"));
      return;
    }
    if (!outputPath.trim()) {
      setErr(t("errNoOutput"));
      return;
    }
    if (encrypt && !password.trim()) {
      setErr(t("errNoPassword"));
      return;
    }
    onConfirm({
      inputs,
      outputPath: outputPath.trim(),
      format,
      level,
      zipMethod,
      password: encrypt && supportsAes ? password : null,
      comment: format === "zip" && comment.trim() ? comment.trim() : null,
      deleteSources,
      threads: Math.max(0, Number.parseInt(threads, 10) || 0),
    });
    onOpenChange(false);
  };

  const applyProfile = (profile: "compat" | "ultra7z" | "fastzstd" | "secure") => {
    if (profile === "compat") {
      handleFormatChange("zip");
      setLevel("normal");
      setZipMethod("deflate");
      setEncrypt(false);
    } else if (profile === "ultra7z") {
      handleFormatChange("seven_z");
      setLevel("ultra");
      setEncrypt(false);
    } else if (profile === "fastzstd") {
      handleFormatChange("zip");
      setLevel("fast");
      setZipMethod("zstd");
      setEncrypt(false);
    } else if (profile === "secure") {
      handleFormatChange("zip");
      setLevel("maximum");
      setZipMethod("deflate");
      setEncrypt(true);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("createTitle")}</DialogTitle>
            <DialogDescription>{t("createDesc")}</DialogDescription>
          </DialogHeader>

          <FieldGroup className="mt-4">
            {/* WinRAR-style 1-click Compression Profiles */}
            <Field>
              <FieldLabel>{t("profilesLabel")}</FieldLabel>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="xs" variant="outline" onClick={() => applyProfile("compat")}>
                  {t("profileCompat")}
                </Button>
                <Button type="button" size="xs" variant="outline" onClick={() => applyProfile("ultra7z")}>
                  {t("profileUltra7z")}
                </Button>
                <Button type="button" size="xs" variant="outline" onClick={() => applyProfile("fastzstd")}>
                  {t("profileFastZstd")}
                </Button>
                <Button type="button" size="xs" variant="outline" onClick={() => applyProfile("secure")}>
                  {t("profileSecure")}
                </Button>
              </div>
            </Field>

            <Field>
              <div className="flex items-center justify-between">
                <FieldLabel>{t("sourceItems", { count: inputs.length })}</FieldLabel>
                <div className="flex items-center gap-1.5">
                  <Button type="button" size="xs" variant="outline" onClick={() => addItems(false)}>
                    <Plus data-icon="inline-start" />
                    {t("addFiles")}
                  </Button>
                  <Button type="button" size="xs" variant="outline" onClick={() => addItems(true)}>
                    <FolderPlus data-icon="inline-start" />
                    {t("addFolders")}
                  </Button>
                </div>
              </div>
              <div className="max-h-28 overflow-y-auto rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] p-1.5">
                {inputs.length === 0 ? (
                  <p className="px-2 py-2 text-[12px] text-[var(--rr-text-subtle)]">
                    {t("noInputsYet")}
                  </p>
                ) : (
                  inputs.map((item) => (
                    <div
                      key={item}
                      className="flex items-center justify-between gap-2 rounded-[var(--rr-r-4)] px-2 py-1 text-[12px] hover:bg-[var(--rr-wash)]"
                    >
                      <span className="truncate font-mono text-foreground">{item}</span>
                      <button
                        type="button"
                        onClick={() => setInputs((p) => p.filter((x) => x !== item))}
                        aria-label={`Remove ${basename(item)}`}
                        className="shrink-0 cursor-pointer text-[var(--rr-text-subtle)] hover:text-[var(--rr-danger)]"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="create-format">{t("archiveFormat")}</FieldLabel>
                <Select value={format} onValueChange={(v) => handleFormatChange(v as ArchiveFormat)}>
                  <SelectTrigger id="create-format" aria-label={t("archiveFormat")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="zip">ZIP (.zip)</SelectItem>
                      <SelectItem value="seven_z">7-Zip (.7z)</SelectItem>
                      <SelectItem value="tar_gz">TAR + GZip (.tar.gz)</SelectItem>
                      <SelectItem value="tar_xz">TAR + XZ (.tar.xz)</SelectItem>
                      <SelectItem value="zst">Zstandard (.zst)</SelectItem>
                      <SelectItem value="tar_zst">TAR + Zstd (.tar.zst)</SelectItem>
                      <SelectItem value="tar">TAR (.tar)</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="create-level">{t("compressionLevel")}</FieldLabel>
                <Select value={level} onValueChange={(v) => setLevel(v as CompressionLevel)}>
                  <SelectTrigger id="create-level" aria-label={t("compressionLevel")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="store">{t("levelStore")}</SelectItem>
                      <SelectItem value="fast">{t("levelFast")}</SelectItem>
                      <SelectItem value="normal">{t("levelNormal")}</SelectItem>
                      <SelectItem value="maximum">{t("levelMaximum")}</SelectItem>
                      <SelectItem value="ultra">{t("levelUltra")}</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            {format === "zip" ? (
              <Field>
                <FieldLabel htmlFor="create-zip-method">{t("zipMethod")}</FieldLabel>
                <Select value={zipMethod} onValueChange={(v) => setZipMethod(v as ZipMethod)}>
                  <SelectTrigger id="create-zip-method" aria-label={t("zipMethod")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="deflate">{t("zipMethodDeflate")}</SelectItem>
                      <SelectItem value="zstd">{t("zipMethodZstd")}</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            ) : null}

            <Field>
              <FieldLabel htmlFor="create-output">{t("destinationArchive")}</FieldLabel>
              <div className="flex gap-2">
                <Input
                  id="create-output"
                  value={outputPath}
                  onChange={(e) => setOutputPath(e.target.value)}
                  placeholder="C:\Users\...\archive.zip"
                />
                <Button type="button" variant="outline" onClick={browseOutput}>
                  {t("browse")}
                </Button>
              </div>
            </Field>

            <div className="grid grid-cols-[1fr_140px] gap-3">
              <Field orientation="horizontal" className="rounded-[var(--rr-r-8)] border border-[var(--rr-line)] px-3 py-2">
                <div className="flex flex-col">
                  <FieldLabel className="flex items-center gap-1.5">
                    <Lock className="size-3.5 text-[var(--rr-text-muted)]" />
                    {t("aesEncryption")}
                  </FieldLabel>
                  <FieldDescription>
                    {supportsAes ? t("aesDescAvailable") : t("aesDescUnavailable")}
                  </FieldDescription>
                </div>
                <Switch
                  checked={encrypt}
                  disabled={!supportsAes}
                  onCheckedChange={setEncrypt}
                  aria-label={t("aesEncryption")}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="threads-input">{t("workerThreads")}</FieldLabel>
                <Input
                  id="threads-input"
                  type="number"
                  min={0}
                  max={64}
                  value={threads}
                  onChange={(e) => setThreads(e.target.value)}
                  placeholder={t("threadsPlaceholder")}
                />
              </Field>
            </div>

            {encrypt && supportsAes ? (
              <Field>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="create-password">{t("encryptionPassword")}</FieldLabel>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={generateStrongPassword}
                    >
                      <Wand2 className="size-3" />
                      {t("pwGenerate")}
                    </Button>
                    {password ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => {
                          void navigator.clipboard.writeText(password);
                          setPwCopied(true);
                          setTimeout(() => setPwCopied(false), 1500);
                        }}
                      >
                        {pwCopied ? <Check className="size-3 text-[var(--rr-synced)]" /> : <Copy className="size-3" />}
                        {pwCopied ? t("pwCopied") : t("pwCopy")}
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <Input
                    id="create-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("enterStrongPassword")}
                    autoFocus
                    className="font-mono"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </Button>
                </div>
                {password ? (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="grid flex-1 grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((lvl) => (
                        <div
                          key={lvl}
                          className={`h-1 rounded-full transition-colors ${
                            passwordStrength >= lvl
                              ? passwordStrength === 1
                                ? "bg-[var(--rr-danger)]"
                                : passwordStrength === 2
                                  ? "bg-[var(--rr-warn)]"
                                  : passwordStrength === 3
                                    ? "bg-[var(--rr-signal)]"
                                    : "bg-[var(--rr-synced)]"
                              : "bg-[var(--rr-line)]"
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[11px] font-medium text-[var(--rr-text-muted)]">
                      {passwordStrength === 1
                        ? t("pwStrengthWeak")
                        : passwordStrength === 2
                          ? t("pwStrengthFair")
                          : passwordStrength === 3
                            ? t("pwStrengthGood")
                            : t("pwStrengthStrong")}
                    </span>
                  </div>
                ) : null}
              </Field>
            ) : null}

            {format === "zip" ? (
              <Field>
                <FieldLabel htmlFor="create-comment">{t("archiveCommentLabel")}</FieldLabel>
                <Input
                  id="create-comment"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t("archiveCommentPlaceholder")}
                />
              </Field>
            ) : null}

            <Field
              orientation="horizontal"
              className="rounded-[var(--rr-r-8)] border border-[var(--rr-line)] px-3 py-2"
            >
              <div className="flex flex-col pr-4">
                <FieldLabel>{t("deleteSourcesLabel")}</FieldLabel>
                <FieldDescription>{t("deleteSourcesDesc")}</FieldDescription>
              </div>
              <Switch
                checked={deleteSources}
                onCheckedChange={setDeleteSources}
                aria-label={t("deleteSourcesLabel")}
              />
            </Field>

            {err ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4 shrink-0" />
                <span>{err}</span>
              </Alert>
            ) : null}
          </FieldGroup>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit">{t("createArchive")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* --- Extract Custom / Options Dialog --- */

interface ExtractDialogProps {
  open: boolean;
  archivePath: string;
  selectedCount: number;
  onOpenChange: (open: boolean) => void;
  onConfirm: (
    target: ExtractTarget,
    overwrite: boolean,
    password: string | null,
    openAfterExtract: boolean,
  ) => void;
}

export function ExtractDialog({
  open,
  archivePath,
  selectedCount,
  onOpenChange,
  onConfirm,
}: ExtractDialogProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"smart" | "to_folder" | "here" | "custom">("smart");
  const [customDir, setCustomDir] = useState<string>(dirname(archivePath));
  const [overwrite, setOverwrite] = useState(true);
  const [openAfterExtract, setOpenAfterExtract] = useState(false);
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (open) {
      setCustomDir(dirname(archivePath));
      setPassword("");
    }
  }, [open, archivePath]);

  const browse = async () => {
    const dir = await pickFolderDestination(t("destinationFolder"));
    if (dir) setCustomDir(dir);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const target: ExtractTarget =
      mode === "smart"
        ? { mode: "smart" }
        : mode === "here"
          ? { mode: "here" }
          : mode === "to_folder"
            ? { mode: "to_folder" }
            : { mode: "custom", path: customDir };
    onConfirm(target, overwrite, password || null, openAfterExtract);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("extractTitle")}</DialogTitle>
            <DialogDescription>
              {selectedCount > 0
                ? t("extractDescSelected", { count: selectedCount })
                : t("extractDescAll", { name: basename(archivePath) })}
            </DialogDescription>
          </DialogHeader>

          <FieldGroup className="mt-4">
            <Field>
              <FieldLabel htmlFor="extract-mode">{t("extractMode")}</FieldLabel>
              <Select value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
                <SelectTrigger id="extract-mode" aria-label={t("extractMode")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="smart">{t("extractModeSmart")}</SelectItem>
                    <SelectItem value="custom">{t("extractModeCustom")}</SelectItem>
                    <SelectItem value="to_folder">{t("extractModeToFolder")}</SelectItem>
                    <SelectItem value="here">{t("extractModeHere")}</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>

            {mode === "custom" ? (
              <Field>
                <FieldLabel htmlFor="extract-dir">{t("destinationFolder")}</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    id="extract-dir"
                    value={customDir}
                    onChange={(e) => setCustomDir(e.target.value)}
                  />
                  <Button type="button" variant="outline" onClick={browse}>
                    {t("browse")}
                  </Button>
                </div>
              </Field>
            ) : null}

            <Field>
              <FieldLabel htmlFor="extract-pw">{t("passwordIfEncrypted")}</FieldLabel>
              <Input
                id="extract-pw"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("leaveBlankIfNone")}
              />
            </Field>

            <Field orientation="horizontal">
              <FieldLabel>{t("overwriteExisting")}</FieldLabel>
              <Switch checked={overwrite} onCheckedChange={setOverwrite} />
            </Field>

            <Field orientation="horizontal">
              <FieldLabel>{t("openAfterExtractLabel")}</FieldLabel>
              <Switch checked={openAfterExtract} onCheckedChange={setOpenAfterExtract} />
            </Field>
          </FieldGroup>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit">{t("extractFiles")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* --- ZIP Comment Editor Dialog --- */

interface ZipCommentDialogProps {
  open: boolean;
  initialComment: string;
  onOpenChange: (open: boolean) => void;
  onSave: (comment: string) => Promise<void>;
}

export function ZipCommentDialog({
  open,
  initialComment,
  onOpenChange,
  onSave,
}: ZipCommentDialogProps) {
  const { t } = useI18n();
  const [text, setText] = useState(initialComment);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setText(initialComment);
  }, [open, initialComment]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await onSave(text);
              onOpenChange(false);
            } finally {
              setSaving(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("commentDialogTitle")}</DialogTitle>
          </DialogHeader>

          <FieldGroup className="mt-4">
            <Field>
              <textarea
                rows={5}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t("archiveCommentPlaceholder")}
                className="w-full rounded-[var(--rr-r-8)] border border-[var(--rr-line-strong)] bg-[var(--rr-surface)] p-2.5 text-[13px] text-foreground placeholder:text-[var(--rr-text-subtle)] focus:border-[var(--rr-signal-line)] focus:outline-none"
              />
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {t("commentSave")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
