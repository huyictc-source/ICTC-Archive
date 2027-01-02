import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { startDrag } from "@crabnebula/tauri-plugin-drag";
import type {
  ArchiveAnalysisReport,
  ArchiveCompareReport,
  ArchiveListing,
  ArchiveSearchReport,
  BatchExtractOptions,
  BatchExtractSummary,
  BenchmarkReport,
  CompressionLevel,
  ContentSearchReport,
  ContextMenuStatus,
  ConvertOptions,
  CreateOptions,
  DiskItem,
  ExtractOptions,
  FileHashes,
  JobFinishedPayload,
  JobProgressPayload,
  JoinSummary,
  OpenedFileModifiedEvent,
  PasswordCandidate,
  PasswordHintBundle,
  PasswordTryResult,
  PreviewContent,
  QuickPlace,
  SplitSummary,
  StartupAction,
  UpdateInfo,
  UpdateProgressEvent,
  ZipMethod,
} from "@/types/archive";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getStartupArchive(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string | null>("get_startup_archive");
}

export async function getStartupAction(): Promise<StartupAction | null> {
  if (!isTauriRuntime()) return null;
  return invoke<StartupAction | null>("get_startup_action");
}

export async function listArchive(path: string, password?: string | null): Promise<ArchiveListing> {
  return invoke<ArchiveListing>("list_archive_cmd", {
    path,
    password: password || null,
  });
}

export async function previewArchiveEntry(
  archivePath: string,
  entryPath: string,
  password?: string | null,
): Promise<PreviewContent> {
  return invoke<PreviewContent>("preview_entry_cmd", {
    archivePath,
    entryPath,
    password: password || null,
  });
}

export async function startExtract(options: ExtractOptions, threads = 0): Promise<number> {
  return invoke<number>("start_extract_cmd", { options, threads });
}

export async function startCreate(options: CreateOptions): Promise<number> {
  return invoke<number>("start_create_cmd", { options });
}

export async function startTest(archivePath: string, password?: string | null): Promise<number> {
  return invoke<number>("start_test_cmd", {
    archivePath,
    password: password || null,
  });
}

export async function cancelJob(jobId: number): Promise<boolean> {
  return invoke<boolean>("cancel_job_cmd", { jobId });
}

export async function setJobPaused(jobId: number, paused: boolean): Promise<boolean> {
  return invoke<boolean>("set_job_paused_cmd", { jobId, paused });
}

export async function prepareDragOut(
  archivePath: string,
  entries: string[],
  password?: string | null,
): Promise<string[]> {
  return invoke<string[]>("prepare_drag_out_cmd", {
    archivePath,
    entries,
    password: password || null,
  });
}

export async function openArchiveEntryDirectly(
  archivePath: string,
  entryPath: string,
  password?: string | null,
): Promise<string> {
  return invoke<string>("open_entry_directly_cmd", {
    archivePath,
    entryPath,
    password: password || null,
  });
}

export async function nativeStartDragOut(paths: string[]): Promise<void> {
  if (!isTauriRuntime() || paths.length === 0) return;
  await startDrag({
    item: paths,
    icon: "",
  });
}

export async function getQuickPlaces(): Promise<QuickPlace[]> {
  if (!isTauriRuntime()) return [];
  return invoke<QuickPlace[]>("get_quick_places_cmd");
}

export async function listDiskDirectory(path: string): Promise<DiskItem[]> {
  return invoke<DiskItem[]>("list_disk_directory_cmd", { path });
}

export async function getContextMenuStatus(): Promise<ContextMenuStatus> {
  if (!isTauriRuntime()) {
    return { supported: false, enabled: false, executable: null };
  }
  return invoke<ContextMenuStatus>("get_context_menu_status_cmd");
}

export async function setContextMenuEnabled(enabled: boolean): Promise<ContextMenuStatus> {
  return invoke<ContextMenuStatus>("set_context_menu_enabled_cmd", { enabled });
}

export async function getAppVersion(): Promise<string> {
  if (!isTauriRuntime()) return "2.0.2";
  return invoke<string>("get_app_version_cmd");
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  return invoke<UpdateInfo>("check_for_update_cmd");
}

export async function installUpdate(installerUrl: string, installerName: string): Promise<void> {
  return invoke<void>("install_update_cmd", { installerUrl, installerName });
}

export async function onUpdateProgress(
  handler: (payload: UpdateProgressEvent) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<UpdateProgressEvent>("ictc://update-progress", (e) => handler(e.payload));
}

export async function computeFileHashes(path: string): Promise<FileHashes> {
  return invoke<FileHashes>("compute_file_hashes_cmd", { path });
}

export async function splitFile(
  source: string,
  outputDir: string,
  partSizeBytes: number,
): Promise<SplitSummary> {
  return invoke<SplitSummary>("split_file_cmd", { source, outputDir, partSizeBytes });
}

export async function joinVolumes(firstPart: string, outputPath: string): Promise<JoinSummary> {
  return invoke<JoinSummary>("join_volumes_cmd", { firstPart, outputPath });
}

export async function startConvert(options: ConvertOptions): Promise<number> {
  return invoke<number>("start_convert_cmd", { options });
}

export async function runBatchExtract(options: BatchExtractOptions): Promise<BatchExtractSummary> {
  return invoke<BatchExtractSummary>("batch_extract_cmd", { options });
}

export async function runBenchmark(threads = 0): Promise<BenchmarkReport> {
  return invoke<BenchmarkReport>("run_benchmark_cmd", { threads });
}

export async function setZipComment(archivePath: string, comment: string): Promise<void> {
  return invoke<void>("set_zip_comment_cmd", { archivePath, comment });
}

export async function addToZip(
  archivePath: string,
  inputs: string[],
  level?: CompressionLevel,
  zipMethod?: ZipMethod,
  password?: string | null,
): Promise<number> {
  return invoke<number>("add_to_zip_cmd", {
    archivePath,
    inputs,
    level: level ?? null,
    zipMethod: zipMethod ?? null,
    password: password ?? null,
  });
}

export async function deleteFromZip(archivePath: string, entryPaths: string[]): Promise<number> {
  return invoke<number>("delete_from_zip_cmd", { archivePath, entryPaths });
}

export async function findInArchives(
  folder: string,
  query: string,
  recursive = true,
): Promise<ArchiveSearchReport> {
  return invoke<ArchiveSearchReport>("find_in_archives_cmd", { folder, query, recursive });
}

export async function discoverPasswordHints(archivePath: string): Promise<PasswordHintBundle> {
  return invoke<PasswordHintBundle>("discover_password_hints_cmd", { archivePath });
}

export async function tryPasswordCandidates(
  archivePath: string,
  candidates: PasswordCandidate[],
): Promise<PasswordTryResult> {
  return invoke<PasswordTryResult>("try_password_candidates_cmd", { archivePath, candidates });
}

export async function tryPersonalWordlist(
  archivePath: string,
  wordlistPath: string,
): Promise<PasswordTryResult> {
  return invoke<PasswordTryResult>("try_personal_wordlist_cmd", { archivePath, wordlistPath });
}

export async function compareArchives(
  leftPath: string,
  rightPath: string,
  leftPassword?: string | null,
  rightPassword?: string | null,
): Promise<ArchiveCompareReport> {
  return invoke<ArchiveCompareReport>("compare_archives_cmd", {
    leftPath,
    rightPath,
    leftPassword: leftPassword || null,
    rightPassword: rightPassword || null,
  });
}

export async function analyzeArchive(
  archivePath: string,
  password?: string | null,
): Promise<ArchiveAnalysisReport> {
  return invoke<ArchiveAnalysisReport>("analyze_archive_cmd", {
    archivePath,
    password: password || null,
  });
}

export async function searchContentInArchives(
  folder: string,
  query: string,
  recursive = true,
): Promise<ContentSearchReport> {
  return invoke<ContentSearchReport>("search_content_in_archives_cmd", {
    folder,
    query,
    recursive,
  });
}

export async function onOpenedFileModified(
  handler: (payload: OpenedFileModifiedEvent) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<OpenedFileModifiedEvent>("ictc://opened-file-modified", (e) => handler(e.payload));
}

export async function pickMultipleArchives(): Promise<string[]> {
  const res = await open({
    multiple: true,
    title: "Select archives",
    filters: [
      {
        name: "Archives",
        extensions: ["zip", "rar", "7z", "tar", "gz", "tgz", "zst", "zstd", "tzst", "xz", "txz"],
      },
    ],
  });
  if (Array.isArray(res)) return res;
  if (typeof res === "string") return [res];
  return [];
}

export async function pickSingleFile(title = "Select file"): Promise<string | null> {
  const res = await open({
    multiple: false,
    directory: false,
    title,
  });
  return typeof res === "string" ? res : null;
}

export async function setWindowMode(compact: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("set_window_mode_cmd", { compact });
}

export async function openFolderInExplorer(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("open_folder_cmd", { path });
}

export async function isArchiveFile(path: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("is_archive_file_cmd", { path });
}

export async function pickArchiveToOpen(): Promise<string | null> {
  const res = await open({
    multiple: false,
    title: "Open archive",
    filters: [
      {
        name: "Archives",
        extensions: ["zip", "rar", "7z", "tar", "gz", "tgz", "zst", "zstd", "tzst", "xz", "txz"],
      },
    ],
  });
  return typeof res === "string" ? res : null;
}

export async function pickFilesOrFolders(directory = false): Promise<string[]> {
  const res = await open({
    multiple: true,
    directory,
    title: directory ? "Select folders to compress" : "Select files to compress",
  });
  if (Array.isArray(res)) return res;
  if (typeof res === "string") return [res];
  return [];
}

export async function pickFolderDestination(title = "Select extraction folder"): Promise<string | null> {
  const res = await open({
    directory: true,
    multiple: false,
    title,
  });
  return typeof res === "string" ? res : null;
}

export async function pickSaveArchivePath(defaultName: string, ext: string): Promise<string | null> {
  const res = await save({
    title: "Create archive",
    defaultPath: defaultName,
    filters: [{ name: `${ext.toUpperCase()} Archive`, extensions: ext.split(".") }],
  });
  return typeof res === "string" ? res : null;
}

export async function onJobProgress(
  handler: (payload: JobProgressPayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<JobProgressPayload>("rustyrar://progress", (e) => handler(e.payload));
}

export async function onJobFinished(
  handler: (payload: JobFinishedPayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<JobFinishedPayload>("rustyrar://job-done", (e) => handler(e.payload));
}

export async function onWindowFileDrop(
  handler: (paths: string[], type: "enter" | "over" | "drop" | "leave") => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  const win = getCurrentWindow();
  return win.onDragDropEvent((ev) => {
    const p = ev.payload;
    if (p.type === "enter") {
      handler(p.paths, "enter");
    } else if (p.type === "over") {
      handler([], "over");
    } else if (p.type === "drop") {
      handler(p.paths, "drop");
    } else {
      handler([], "leave");
    }
  });
}

export const windowControls = {
  minimize: () => (isTauriRuntime() ? getCurrentWindow().minimize() : Promise.resolve()),
  toggleMaximize: () =>
    isTauriRuntime() ? getCurrentWindow().toggleMaximize() : Promise.resolve(),
  close: () => (isTauriRuntime() ? getCurrentWindow().close() : Promise.resolve()),
  startDragging: () => (isTauriRuntime() ? getCurrentWindow().startDragging() : Promise.resolve()),
};
