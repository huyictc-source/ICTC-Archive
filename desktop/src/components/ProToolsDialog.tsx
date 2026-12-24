import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FolderArchive,
  Gauge,
  Hash,
  Layers,
  RefreshCw,
  Scissors,
  Search,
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, Field, FieldGroup, FieldLabel, Input, Switch } from "@/components/ui/primitives";
import { basename, dirname, formatBytes } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  computeFileHashes,
  findInArchives,
  joinVolumes,
  pickArchiveToOpen,
  pickFolderDestination,
  pickMultipleArchives,
  pickSaveArchivePath,
  pickSingleFile,
  runBatchExtract,
  runBenchmark,
  splitFile,
} from "@/lib/tauri";
import type {
  ArchiveFormat,
  ArchiveSearchReport,
  BatchExtractSummary,
  BenchmarkReport,
  CompressionLevel,
  ConvertOptions,
  ExtractTarget,
  FileHashes,
  JoinSummary,
  SplitSummary,
  ZipMethod,
} from "@/types/archive";

export type ProToolTab = "convert" | "split" | "batch" | "find" | "hash" | "benchmark";

interface ProToolsDialogProps {
  open: boolean;
  initialTab?: ProToolTab;
  activeArchivePath: string | null;
  activeDiskPath?: string | null;
  onOpenChange: (open: boolean) => void;
  onStartConvert: (opts: ConvertOptions) => Promise<void>;
  onOpenArchiveFromSearch?: (archivePath: string) => void;
}

const FORMAT_EXT: Record<ArchiveFormat, string> = {
  zip: "zip",
  seven_z: "7z",
  tar_gz: "tar.gz",
  zst: "zst",
  tar: "tar",
  tar_zst: "tar.zst",
  gz: "gz",
  rar: "rar",
};

const SPLIT_PRESETS: { label: string; bytes: number }[] = [
  { label: "10 MB (Email)", bytes: 10 * 1024 * 1024 },
  { label: "25 MB (Gmail)", bytes: 25 * 1024 * 1024 },
  { label: "100 MB (Cloud / Chat)", bytes: 100 * 1024 * 1024 },
  { label: "700 MB (CD)", bytes: 700 * 1024 * 1024 },
  { label: "4 GB (FAT32 USB)", bytes: 4000 * 1024 * 1024 },
];

export function ProToolsDialog({
  open,
  initialTab = "convert",
  activeArchivePath,
  activeDiskPath = null,
  onOpenChange,
  onStartConvert,
  onOpenArchiveFromSearch,
}: ProToolsDialogProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<ProToolTab>(initialTab);

  // Convert state
  const [convSrc, setConvSrc] = useState("");
  const [convFmt, setConvFmt] = useState<ArchiveFormat>("seven_z");
  const [convLevel, setConvLevel] = useState<CompressionLevel>("ultra");
  const [convZipMethod, setConvZipMethod] = useState<ZipMethod>("zstd");
  const [convOut, setConvOut] = useState("");
  const [convSrcPw, setConvSrcPw] = useState("");
  const [convDstPw, setConvDstPw] = useState("");
  const [convErr, setConvErr] = useState<string | null>(null);

  // Split / Join state
  const [splitMode, setSplitMode] = useState<"split" | "join">("split");
  const [splitSrc, setSplitSrc] = useState("");
  const [splitOutDir, setSplitOutDir] = useState("");
  const [splitBytes, setSplitBytes] = useState<number>(100 * 1024 * 1024);
  const [splitBusy, setSplitBusy] = useState(false);
  const [splitRes, setSplitRes] = useState<SplitSummary | null>(null);
  const [joinFirst, setJoinFirst] = useState("");
  const [joinOut, setJoinOut] = useState("");
  const [joinRes, setJoinRes] = useState<JoinSummary | null>(null);
  const [splitErr, setSplitErr] = useState<string | null>(null);

  // Batch Extract state
  const [batchFiles, setBatchFiles] = useState<string[]>([]);
  const [batchMode, setBatchMode] = useState<"smart" | "to_folder" | "here" | "custom">("smart");
  const [batchCustomDir, setBatchCustomDir] = useState("");
  const [batchPw, setBatchPw] = useState("");
  const [batchOverwrite, setBatchOverwrite] = useState(true);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchRes, setBatchRes] = useState<BatchExtractSummary | null>(null);
  const [batchErr, setBatchErr] = useState<string | null>(null);

  // Hash state
  const [hashPath, setHashPath] = useState("");
  const [hashBusy, setHashBusy] = useState(false);
  const [hashes, setHashes] = useState<FileHashes | null>(null);
  const [hashExpected, setHashExpected] = useState("");
  const [copiedAlgo, setCopiedAlgo] = useState<string | null>(null);
  const [hashErr, setHashErr] = useState<string | null>(null);

  // Benchmark state
  const [benchBusy, setBenchBusy] = useState(false);
  const [benchReport, setBenchReport] = useState<BenchmarkReport | null>(null);
  const [benchErr, setBenchErr] = useState<string | null>(null);

  // Find in Archives state (WinRAR 7.20+ style + Copy Results)
  const [findFolder, setFindFolder] = useState("");
  const [findQuery, setFindQuery] = useState("");
  const [findRecursive, setFindRecursive] = useState(true);
  const [findBusy, setFindBusy] = useState(false);
  const [findReport, setFindReport] = useState<ArchiveSearchReport | null>(null);
  const [findCopied, setFindCopied] = useState(false);
  const [findErr, setFindErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    if (activeDiskPath && !findFolder) {
      setFindFolder(activeDiskPath);
    }
    if (activeArchivePath) {
      if (!findFolder) setFindFolder(dirname(activeArchivePath));
      setConvSrc(activeArchivePath);
      const stripped = activeArchivePath.replace(
        /\.(zip|rar|7z|tar\.gz|tar\.zst|tgz|tzst|tar|gz|zst)$/i,
        "",
      );
      setConvOut(`${stripped}.${FORMAT_EXT[convFmt]}`);
      setSplitSrc(activeArchivePath);
      setSplitOutDir(dirname(activeArchivePath));
      setHashPath(activeArchivePath);
    }
  }, [open, initialTab, activeArchivePath]);

  const tabs: { id: ProToolTab; label: string; icon: React.ReactNode }[] = [
    { id: "convert", label: t("tabConvert"), icon: <RefreshCw className="size-3.5" /> },
    { id: "split", label: t("tabSplitJoin"), icon: <Scissors className="size-3.5" /> },
    { id: "batch", label: t("tabBatch"), icon: <Layers className="size-3.5" /> },
    { id: "find", label: t("tabFind"), icon: <Search className="size-3.5" /> },
    { id: "hash", label: t("tabHash"), icon: <Hash className="size-3.5" /> },
    { id: "benchmark", label: t("tabBenchmark"), icon: <Gauge className="size-3.5" /> },
  ];

  const handleConvertSubmit = async () => {
    setConvErr(null);
    if (!convSrc.trim() || !convOut.trim()) {
      setConvErr(t("errNoOutput"));
      return;
    }
    try {
      await onStartConvert({
        sourceArchive: convSrc.trim(),
        outputPath: convOut.trim(),
        targetFormat: convFmt,
        level: convLevel,
        zipMethod: convZipMethod,
        sourcePassword: convSrcPw || null,
        targetPassword: convDstPw || null,
        threads: 0,
      });
      onOpenChange(false);
    } catch (e) {
      setConvErr(String((e as { message?: string })?.message ?? e));
    }
  };

  const handleSplitRun = async () => {
    setSplitErr(null);
    setSplitRes(null);
    if (!splitSrc.trim() || !splitOutDir.trim()) return;
    setSplitBusy(true);
    try {
      const res = await splitFile(splitSrc.trim(), splitOutDir.trim(), splitBytes);
      setSplitRes(res);
    } catch (e) {
      setSplitErr(String((e as { message?: string })?.message ?? e));
    } finally {
      setSplitBusy(false);
    }
  };

  const handleJoinRun = async () => {
    setSplitErr(null);
    setJoinRes(null);
    if (!joinFirst.trim() || !joinOut.trim()) return;
    setSplitBusy(true);
    try {
      const res = await joinVolumes(joinFirst.trim(), joinOut.trim());
      setJoinRes(res);
    } catch (e) {
      setSplitErr(String((e as { message?: string })?.message ?? e));
    } finally {
      setSplitBusy(false);
    }
  };

  const handleBatchRun = async () => {
    setBatchErr(null);
    setBatchRes(null);
    if (batchFiles.length === 0) return;
    setBatchBusy(true);
    try {
      const target: ExtractTarget =
        batchMode === "smart"
          ? { mode: "smart" }
          : batchMode === "here"
            ? { mode: "here" }
            : batchMode === "to_folder"
              ? { mode: "to_folder" }
              : { mode: "custom", path: batchCustomDir };
      const res = await runBatchExtract({
        archives: batchFiles,
        target,
        password: batchPw || null,
        overwrite: batchOverwrite,
        threads: 0,
      });
      setBatchRes(res);
    } catch (e) {
      setBatchErr(String((e as { message?: string })?.message ?? e));
    } finally {
      setBatchBusy(false);
    }
  };

  const handleHashCompute = async (pathOverride?: string) => {
    const target = (pathOverride ?? hashPath).trim();
    if (!target) return;
    setHashErr(null);
    setHashBusy(true);
    try {
      const res = await computeFileHashes(target);
      setHashes(res);
    } catch (e) {
      setHashErr(String((e as { message?: string })?.message ?? e));
    } finally {
      setHashBusy(false);
    }
  };

  const handleBenchmarkRun = async () => {
    setBenchErr(null);
    setBenchBusy(true);
    try {
      const res = await runBenchmark(0);
      setBenchReport(res);
    } catch (e) {
      setBenchErr(String((e as { message?: string })?.message ?? e));
    } finally {
      setBenchBusy(false);
    }
  };

  const handleFindRun = async () => {
    if (!findFolder.trim() || !findQuery.trim()) return;
    setFindErr(null);
    setFindBusy(true);
    try {
      const res = await findInArchives(findFolder.trim(), findQuery.trim(), findRecursive);
      setFindReport(res);
    } catch (e) {
      setFindErr(String((e as { message?: string })?.message ?? e));
    } finally {
      setFindBusy(false);
    }
  };

  const normalizedExpected = hashExpected.trim().toLowerCase();
  const matchedAlgo =
    hashes && normalizedExpected.length >= 8
      ? normalizedExpected === hashes.crc32
        ? "CRC32"
        : normalizedExpected === hashes.md5
          ? "MD5"
          : normalizedExpected === hashes.sha1
            ? "SHA-1"
            : normalizedExpected === hashes.sha256
              ? "SHA-256"
              : null
      : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderArchive className="size-4 text-[var(--rr-signal)]" />
            {t("proToolsTitle")}
          </DialogTitle>
          <DialogDescription>{t("proToolsDesc")}</DialogDescription>
        </DialogHeader>

        {/* Flat segmented tab bar */}
        <div
          role="tablist"
          className="mt-3 flex flex-wrap gap-1 rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] p-1"
        >
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--rr-r-4)] px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  active
                    ? "bg-[var(--rr-paper)] text-[var(--rr-signal)] ring-1 ring-[var(--rr-line-strong)]"
                    : "text-[var(--rr-text-muted)] hover:text-foreground"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Convert Archive */}
        {tab === "convert" ? (
          <FieldGroup className="mt-4">
            <Field>
              <FieldLabel>{t("convertSource")}</FieldLabel>
              <div className="flex gap-2">
                <Input value={convSrc} onChange={(e) => setConvSrc(e.target.value)} />
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    const p = await pickArchiveToOpen();
                    if (p) {
                      setConvSrc(p);
                      const stripped = p.replace(
                        /\.(zip|rar|7z|tar\.gz|tar\.zst|tgz|tzst|tar|gz|zst)$/i,
                        "",
                      );
                      setConvOut(`${stripped}.${FORMAT_EXT[convFmt]}`);
                    }
                  }}
                >
                  {t("browse")}
                </Button>
              </div>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>{t("convertTargetFormat")}</FieldLabel>
                <Select
                  value={convFmt}
                  onValueChange={(v) => {
                    const next = v as ArchiveFormat;
                    setConvFmt(next);
                    if (convOut) {
                      const stripped = convOut.replace(
                        /\.(zip|rar|7z|tar\.gz|tar\.zst|tgz|tzst|tar|gz|zst)$/i,
                        "",
                      );
                      setConvOut(`${stripped}.${FORMAT_EXT[next]}`);
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="seven_z">7-Zip (.7z — LZMA2)</SelectItem>
                      <SelectItem value="zip">ZIP (.zip)</SelectItem>
                      <SelectItem value="tar_zst">TAR + Zstd (.tar.zst)</SelectItem>
                      <SelectItem value="tar_gz">TAR + GZip (.tar.gz)</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel>{t("compressionLevel")}</FieldLabel>
                <Select
                  value={convLevel}
                  onValueChange={(v) => setConvLevel(v as CompressionLevel)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="fast">{t("levelFast")}</SelectItem>
                      <SelectItem value="normal">{t("levelNormal")}</SelectItem>
                      <SelectItem value="maximum">{t("levelMaximum")}</SelectItem>
                      <SelectItem value="ultra">{t("levelUltra")}</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            {convFmt === "zip" ? (
              <Field>
                <FieldLabel>{t("zipMethod")}</FieldLabel>
                <Select
                  value={convZipMethod}
                  onValueChange={(v) => setConvZipMethod(v as ZipMethod)}
                >
                  <SelectTrigger>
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
              <FieldLabel>{t("destinationArchive")}</FieldLabel>
              <div className="flex gap-2">
                <Input value={convOut} onChange={(e) => setConvOut(e.target.value)} />
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    const p = await pickSaveArchivePath(
                      convOut || `converted.${FORMAT_EXT[convFmt]}`,
                      FORMAT_EXT[convFmt],
                    );
                    if (p) setConvOut(p);
                  }}
                >
                  {t("browse")}
                </Button>
              </div>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>{t("convertSourcePw")}</FieldLabel>
                <Input
                  type="password"
                  value={convSrcPw}
                  onChange={(e) => setConvSrcPw(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>{t("convertTargetPw")}</FieldLabel>
                <Input
                  type="password"
                  value={convDstPw}
                  onChange={(e) => setConvDstPw(e.target.value)}
                  disabled={convFmt !== "zip" && convFmt !== "seven_z"}
                />
              </Field>
            </div>

            {convErr ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4 shrink-0" />
                <span>{convErr}</span>
              </Alert>
            ) : null}

            <div className="flex justify-end">
              <Button type="button" onClick={() => void handleConvertSubmit()}>
                <RefreshCw data-icon="inline-start" />
                {t("convertStart")}
              </Button>
            </div>
          </FieldGroup>
        ) : null}

        {/* Tab 2: Split / Join */}
        {tab === "split" ? (
          <FieldGroup className="mt-4">
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={splitMode === "split" ? "default" : "outline"}
                onClick={() => setSplitMode("split")}
              >
                {t("splitMode")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={splitMode === "join" ? "default" : "outline"}
                onClick={() => setSplitMode("join")}
              >
                {t("joinMode")}
              </Button>
            </div>

            {splitMode === "split" ? (
              <>
                <Field>
                  <FieldLabel>{t("splitSource")}</FieldLabel>
                  <div className="flex gap-2">
                    <Input value={splitSrc} onChange={(e) => setSplitSrc(e.target.value)} />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={async () => {
                        const p = await pickSingleFile(t("splitSource"));
                        if (p) {
                          setSplitSrc(p);
                          if (!splitOutDir) setSplitOutDir(dirname(p));
                        }
                      }}
                    >
                      {t("browse")}
                    </Button>
                  </div>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field>
                    <FieldLabel>{t("splitPartSize")}</FieldLabel>
                    <Select
                      value={String(splitBytes)}
                      onValueChange={(v) => setSplitBytes(Number(v))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {SPLIT_PRESETS.map((p) => (
                            <SelectItem key={p.bytes} value={String(p.bytes)}>
                              {p.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel>{t("splitOutputDir")}</FieldLabel>
                    <div className="flex gap-2">
                      <Input value={splitOutDir} onChange={(e) => setSplitOutDir(e.target.value)} />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={async () => {
                          const d = await pickFolderDestination(t("splitOutputDir"));
                          if (d) setSplitOutDir(d);
                        }}
                      >
                        {t("browse")}
                      </Button>
                    </div>
                  </Field>
                </div>
                {splitRes ? (
                  <Alert>
                    <CheckCircle2 className="size-4 shrink-0 text-[var(--rr-synced)]" />
                    <span>
                      {t("splitDone", {
                        count: splitRes.parts.length,
                        size: formatBytes(splitRes.totalBytes),
                        ms: splitRes.elapsedMs,
                      })}
                    </span>
                  </Alert>
                ) : null}
                <div className="flex justify-end">
                  <Button type="button" disabled={splitBusy} onClick={() => void handleSplitRun()}>
                    {t("splitStart")}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <Field>
                  <FieldLabel>{t("joinFirstPart")}</FieldLabel>
                  <div className="flex gap-2">
                    <Input value={joinFirst} onChange={(e) => setJoinFirst(e.target.value)} />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={async () => {
                        const p = await pickSingleFile(t("joinFirstPart"));
                        if (p) {
                          setJoinFirst(p);
                          setJoinOut(p.replace(/\.\d{3}$/, ""));
                        }
                      }}
                    >
                      {t("browse")}
                    </Button>
                  </div>
                </Field>
                <Field>
                  <FieldLabel>{t("joinOutputFile")}</FieldLabel>
                  <Input value={joinOut} onChange={(e) => setJoinOut(e.target.value)} />
                </Field>
                {joinRes ? (
                  <Alert>
                    <CheckCircle2 className="size-4 shrink-0 text-[var(--rr-synced)]" />
                    <span>
                      {t("joinDone", {
                        count: joinRes.partsMerged,
                        size: formatBytes(joinRes.totalBytes),
                        ms: joinRes.elapsedMs,
                      })}
                    </span>
                  </Alert>
                ) : null}
                <div className="flex justify-end">
                  <Button type="button" disabled={splitBusy} onClick={() => void handleJoinRun()}>
                    {t("joinStart")}
                  </Button>
                </div>
              </>
            )}

            {splitErr ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4 shrink-0" />
                <span>{splitErr}</span>
              </Alert>
            ) : null}
          </FieldGroup>
        ) : null}

        {/* Tab 3: Batch Extract */}
        {tab === "batch" ? (
          <FieldGroup className="mt-4">
            <Field>
              <div className="flex items-center justify-between">
                <FieldLabel>{t("batchArchives", { count: batchFiles.length })}</FieldLabel>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={async () => {
                    const picked = await pickMultipleArchives();
                    if (picked.length > 0) {
                      setBatchFiles((prev) => Array.from(new Set([...prev, ...picked])));
                    }
                  }}
                >
                  {t("batchAddArchives")}
                </Button>
              </div>
              <div className="max-h-28 overflow-y-auto rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] p-1.5 text-[12px]">
                {batchFiles.length === 0 ? (
                  <span className="px-2 text-[var(--rr-text-subtle)]">{t("noInputsYet")}</span>
                ) : (
                  batchFiles.map((f) => (
                    <div key={f} className="truncate px-2 py-0.5 font-mono text-foreground">
                      {basename(f)}
                    </div>
                  ))
                )}
              </div>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>{t("extractMode")}</FieldLabel>
                <Select value={batchMode} onValueChange={(v) => setBatchMode(v as typeof batchMode)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="smart">{t("extractModeSmart")}</SelectItem>
                      <SelectItem value="to_folder">{t("extractModeToFolder")}</SelectItem>
                      <SelectItem value="here">{t("extractModeHere")}</SelectItem>
                      <SelectItem value="custom">{t("extractModeCustom")}</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>{t("passwordIfEncrypted")}</FieldLabel>
                <Input
                  type="password"
                  value={batchPw}
                  onChange={(e) => setBatchPw(e.target.value)}
                />
              </Field>
            </div>

            {batchMode === "custom" ? (
              <Field>
                <FieldLabel>{t("destinationFolder")}</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    value={batchCustomDir}
                    onChange={(e) => setBatchCustomDir(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={async () => {
                      const d = await pickFolderDestination(t("destinationFolder"));
                      if (d) setBatchCustomDir(d);
                    }}
                  >
                    {t("browse")}
                  </Button>
                </div>
              </Field>
            ) : null}

            <Field orientation="horizontal">
              <FieldLabel>{t("overwriteExisting")}</FieldLabel>
              <Switch checked={batchOverwrite} onCheckedChange={setBatchOverwrite} />
            </Field>

            {batchRes ? (
              <div className="flex flex-col gap-2">
                <Alert variant={batchRes.failed.length > 0 && batchRes.succeeded === 0 ? "destructive" : "default"}>
                  {batchRes.failed.length > 0 && batchRes.succeeded === 0 ? (
                    <AlertCircle className="size-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="size-4 shrink-0 text-[var(--rr-synced)]" />
                  )}
                  <span>
                    {t("batchDone", {
                      ok: batchRes.succeeded,
                      total: batchRes.totalArchives,
                      files: batchRes.totalFiles,
                      size: formatBytes(batchRes.totalBytes),
                      ms: batchRes.elapsedMs,
                    })}
                  </span>
                </Alert>
                {batchRes.failed.length > 0 ? (
                  <Alert variant="destructive">
                    <AlertCircle className="size-4 shrink-0" />
                    <div className="flex min-w-0 flex-col gap-1 text-[11px]">
                      <span className="font-semibold">
                        {t("batchFailedCount", { count: batchRes.failed.length })}
                      </span>
                      {batchRes.failed.map(([path, msg]) => (
                        <span key={path} className="truncate font-mono">
                          {basename(path)}: {msg}
                        </span>
                      ))}
                    </div>
                  </Alert>
                ) : null}
              </div>
            ) : null}

            {batchErr ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4 shrink-0" />
                <span>{batchErr}</span>
              </Alert>
            ) : null}

            <div className="flex justify-end">
              <Button
                type="button"
                disabled={batchBusy || batchFiles.length === 0}
                onClick={() => void handleBatchRun()}
              >
                {batchBusy ? t("batchRunning") : t("batchStart")}
              </Button>
            </div>
          </FieldGroup>
        ) : null}

        {/* Tab 4: Find in Archives (WinRAR 7.20+ style) */}
        {tab === "find" ? (
          <FieldGroup className="mt-4">
            <Field>
              <FieldLabel>{t("findFolderLabel")}</FieldLabel>
              <div className="flex gap-2">
                <Input value={findFolder} onChange={(e) => setFindFolder(e.target.value)} />
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    const d = await pickFolderDestination(t("findFolderLabel"));
                    if (d) setFindFolder(d);
                  }}
                >
                  {t("browse")}
                </Button>
              </div>
            </Field>

            <div className="grid grid-cols-[1fr_auto] items-end gap-3">
              <Field>
                <FieldLabel>{t("findQueryLabel")}</FieldLabel>
                <Input
                  value={findQuery}
                  onChange={(e) => setFindQuery(e.target.value)}
                  placeholder={t("findQueryPlaceholder")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleFindRun();
                    }
                  }}
                />
              </Field>
              <Button
                type="button"
                disabled={findBusy || !findFolder.trim() || !findQuery.trim()}
                onClick={() => void handleFindRun()}
              >
                <Search data-icon="inline-start" />
                {findBusy ? t("findRunning") : t("findStart")}
              </Button>
            </div>

            <Field orientation="horizontal">
              <FieldLabel>{t("findRecursive")}</FieldLabel>
              <Switch checked={findRecursive} onCheckedChange={setFindRecursive} />
            </Field>

            {findReport ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-foreground">
                    {t("findSummary", {
                      hits: findReport.hits.length,
                      archives: findReport.archivesScanned,
                      ms: findReport.elapsedMs,
                    })}
                  </span>
                  {findReport.hits.length > 0 ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        const text = findReport.hits
                          .map((h) => `${h.archivePath} :: ${h.entryPath} (${formatBytes(h.size)})`)
                          .join("\n");
                        void navigator.clipboard.writeText(text);
                        setFindCopied(true);
                        setTimeout(() => setFindCopied(false), 1500);
                      }}
                    >
                      {findCopied ? <Check className="size-3 text-[var(--rr-synced)]" /> : <Copy className="size-3" />}
                      {findCopied ? t("hashCopied") : t("findCopyResults")}
                    </Button>
                  ) : null}
                </div>
                <div className="max-h-44 overflow-y-auto rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] p-1.5 text-[12px]">
                  {findReport.hits.length === 0 ? (
                    <div className="px-2 py-2 text-[var(--rr-text-subtle)]">{t("findNoHits")}</div>
                  ) : (
                    findReport.hits.map((h, i) => (
                      <button
                        key={`${h.archivePath}-${h.entryPath}-${i}`}
                        type="button"
                        onClick={() => {
                          onOpenArchiveFromSearch?.(h.archivePath);
                          onOpenChange(false);
                        }}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--rr-r-4)] px-2 py-1 text-left hover:bg-[var(--rr-wash-strong)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-mono font-medium text-foreground">
                            {h.entryPath}
                          </div>
                          <div className="truncate text-[11px] text-[var(--rr-text-subtle)]">
                            {basename(h.archivePath)}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--rr-text-muted)]">
                          {h.isDir ? "<DIR>" : formatBytes(h.size)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {findErr ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4 shrink-0" />
                <span>{findErr}</span>
              </Alert>
            ) : null}
          </FieldGroup>
        ) : null}

        {/* Tab 5: Hash & Checksum */}
        {tab === "hash" ? (
          <FieldGroup className="mt-4">
            <Field>
              <FieldLabel>{t("hashPickFile")}</FieldLabel>
              <div className="flex gap-2">
                <Input value={hashPath} onChange={(e) => setHashPath(e.target.value)} />
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    const p = await pickSingleFile(t("hashPickFile"));
                    if (p) {
                      setHashPath(p);
                      void handleHashCompute(p);
                    }
                  }}
                >
                  {t("browse")}
                </Button>
                <Button
                  type="button"
                  disabled={hashBusy || !hashPath.trim()}
                  onClick={() => void handleHashCompute()}
                >
                  {hashBusy ? t("hashComputing") : t("hashCompute")}
                </Button>
              </div>
            </Field>

            {hashes ? (
              <div className="flex flex-col gap-1.5 rounded-[var(--rr-r-8)] border border-[var(--rr-line)] bg-[var(--rr-wash)] p-3 font-mono text-[12px]">
                {(
                  [
                    ["CRC32", hashes.crc32],
                    ["MD5", hashes.md5],
                    ["SHA-1", hashes.sha1],
                    ["SHA-256", hashes.sha256],
                  ] as const
                ).map(([algo, value]) => (
                  <div key={algo} className="flex items-center justify-between gap-2">
                    <span className="w-16 shrink-0 font-semibold text-[var(--rr-text-muted)]">
                      {algo}
                    </span>
                    <span className="selectable-text min-w-0 flex-1 truncate text-foreground">
                      {value}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(value);
                        setCopiedAlgo(algo);
                        setTimeout(() => setCopiedAlgo(null), 1500);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--rr-r-4)] border border-[var(--rr-line)] bg-[var(--rr-paper)] px-2 py-0.5 text-[11px] text-foreground hover:bg-[var(--rr-wash-strong)]"
                    >
                      {copiedAlgo === algo ? (
                        <>
                          <Check className="size-3 text-[var(--rr-synced)]" />
                          {t("hashCopied")}
                        </>
                      ) : (
                        <Copy className="size-3" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            <Field>
              <FieldLabel>{t("hashVerifyLabel")}</FieldLabel>
              <Input
                value={hashExpected}
                onChange={(e) => setHashExpected(e.target.value)}
                placeholder={t("hashVerifyPlaceholder")}
                className="font-mono text-[12px]"
              />
              {hashes && normalizedExpected.length >= 8 ? (
                <div
                  className={`mt-1 inline-flex items-center gap-1.5 text-[12px] font-semibold ${
                    matchedAlgo ? "text-[var(--rr-synced)]" : "text-[var(--rr-danger)]"
                  }`}
                >
                  {matchedAlgo ? (
                    <>
                      <CheckCircle2 className="size-3.5" />
                      {t("hashMatch", { algo: matchedAlgo })}
                    </>
                  ) : (
                    <>
                      <AlertCircle className="size-3.5" />
                      {t("hashMismatch")}
                    </>
                  )}
                </div>
              ) : null}
            </Field>

            {hashErr ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4 shrink-0" />
                <span>{hashErr}</span>
              </Alert>
            ) : null}
          </FieldGroup>
        ) : null}

        {/* Tab 5: CPU Benchmark */}
        {tab === "benchmark" ? (
          <FieldGroup className="mt-4">
            <p className="text-[12px] text-[var(--rr-text-muted)]">{t("benchDesc")}</p>
            <div>
              <Button type="button" disabled={benchBusy} onClick={() => void handleBenchmarkRun()}>
                <Gauge data-icon="inline-start" />
                {benchBusy ? t("benchRunning") : t("benchRun")}
              </Button>
            </div>

            {benchReport ? (
              <div className="overflow-hidden rounded-[var(--rr-r-8)] border border-[var(--rr-line)]">
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-[var(--rr-line)] bg-[var(--rr-wash)] text-[var(--rr-text-muted)]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">{t("benchCodec")}</th>
                      <th className="px-3 py-2 text-right font-semibold">{t("benchCompress")}</th>
                      <th className="px-3 py-2 text-right font-semibold">{t("benchDecompress")}</th>
                      <th className="px-3 py-2 text-right font-semibold">{t("benchSaved")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--rr-line)] bg-[var(--rr-paper)] font-mono tabular-nums">
                    {benchReport.rows.map((r) => (
                      <tr key={r.label}>
                        <td className="px-3 py-2 font-sans font-medium text-foreground">
                          {r.label}
                        </td>
                        <td className="px-3 py-2 text-right text-foreground">
                          {r.compressMbS.toFixed(1)}
                        </td>
                        <td className="px-3 py-2 text-right text-[var(--rr-signal)] font-semibold">
                          {r.decompressMbS.toFixed(1)}
                        </td>
                        <td className="px-3 py-2 text-right text-[var(--rr-synced)] font-semibold">
                          {r.ratioPercent.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {benchErr ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4 shrink-0" />
                <span>{benchErr}</span>
              </Alert>
            ) : null}
          </FieldGroup>
        ) : null}

        <DialogFooter className="mt-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
