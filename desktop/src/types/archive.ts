export type ArchiveFormat =
  | "zip"
  | "seven_z"
  | "rar"
  | "tar"
  | "tar_gz"
  | "tar_zst"
  | "tar_xz"
  | "gz"
  | "zst"
  | "xz";

export type CompressionLevel = "store" | "fast" | "normal" | "maximum" | "ultra";
export type ZipMethod = "deflate" | "zstd";

export type ThemeMode = "system" | "light" | "dark" | "gray";
export type DensityMode = "compact" | "standard" | "comfortable";

export interface ArchiveEntry {
  path: string;
  name: string;
  parent: string;
  isDir: boolean;
  size: number;
  compressedSize: number | null;
  ratio: number | null;
  modified: string | null;
  encrypted: boolean;
  method: string | null;
  crc32: number | null;
}

export interface ArchiveListing {
  archivePath: string;
  format: ArchiveFormat;
  formatLabel: string;
  archiveSize: number;
  totalUncompressed: number;
  totalCompressed: number;
  entryCount: number;
  folderCount: number;
  hasEncryptedEntries: boolean;
  comment?: string | null;
  entries: ArchiveEntry[];
}

export type ExtractTarget =
  | { mode: "here" }
  | { mode: "to_folder" }
  | { mode: "smart" }
  | { mode: "custom"; path: string };

export interface ExtractOptions {
  archivePath: string;
  target: ExtractTarget;
  password: string | null;
  selectedEntries: string[];
  overwrite: boolean;
}

export interface CreateOptions {
  inputs: string[];
  outputPath: string;
  format: ArchiveFormat;
  level: CompressionLevel;
  zipMethod?: ZipMethod;
  password: string | null;
  comment?: string | null;
  deleteSources?: boolean;
  threads: number;
}

export interface ProgressEvent {
  operation: string;
  currentFile: string;
  filesDone: number;
  filesTotal: number;
  bytesDone: number;
  bytesTotal: number;
  elapsedMs: number;
  etaMs: number | null;
  speedMbS: number;
  percent: number;
  paused: boolean;
}

export type StartupAction =
  | { kind: "extractHere"; archivePath: string }
  | { kind: "extractToFolder"; archivePath: string }
  | { kind: "extractSmart"; archivePath: string }
  | { kind: "createZip"; outputPath: string; inputs: string[] };

export interface OperationSummary {
  outputPath: string;
  format: ArchiveFormat;
  filesProcessed: number;
  bytesProcessed: number;
  elapsedMs: number;
  averageSpeedMbS: number;
}

export interface TestSummary {
  archivePath: string;
  format: ArchiveFormat;
  filesTested: number;
  bytesVerified: number;
  elapsedMs: number;
  ok: boolean;
}

export type PreviewContent =
  | {
      kind: "text";
      text: string;
      language: string;
      truncated: boolean;
      total_size: number;
    }
  | {
      kind: "image";
      mime: string;
      base64_data: string;
      size: number;
    }
  | {
      kind: "binary";
      size: number;
      hex_head: string;
      message: string;
    };

export interface JobProgressPayload {
  jobId: number;
  progress: ProgressEvent;
}

export interface JobFinishedPayload {
  jobId: number;
  ok: boolean;
  cancelled: boolean;
  summary: OperationSummary | null;
  testSummary: TestSummary | null;
  error: string | null;
  errorCode: string | null;
}

export interface DiskItem {
  path: string;
  name: string;
  isDir: boolean;
  size: number;
  isArchive: boolean;
  modified: string | null;
}

export interface QuickPlace {
  id: string;
  label: string;
  path: string;
}

export interface ContextMenuStatus {
  supported: boolean;
  enabled: boolean;
  executable: string | null;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
  notes: string;
  installerUrl: string | null;
  installerName: string | null;
  installerSize: number | null;
  publishedAt?: string | null;
}

export interface UpdateProgressEvent {
  stage: "downloading" | "verifying" | "installing" | string;
  bytesDone: number;
  bytesTotal: number;
  percent: number;
  speedMbS: number;
}

export interface FileHashes {
  path: string;
  size: number;
  crc32: string;
  md5: string;
  sha1: string;
  sha256: string;
  elapsedMs: number;
}

export interface SplitSummary {
  sourcePath: string;
  parts: string[];
  totalBytes: number;
  partSizeBytes: number;
  elapsedMs: number;
}

export interface JoinSummary {
  outputPath: string;
  partsMerged: number;
  totalBytes: number;
  elapsedMs: number;
}

export interface ConvertOptions {
  sourceArchive: string;
  outputPath: string;
  targetFormat: ArchiveFormat;
  level: CompressionLevel;
  zipMethod: ZipMethod;
  sourcePassword: string | null;
  targetPassword: string | null;
  threads: number;
}

export interface BatchExtractOptions {
  archives: string[];
  target: ExtractTarget;
  password: string | null;
  overwrite: boolean;
  threads: number;
}

export interface BatchExtractSummary {
  totalArchives: number;
  succeeded: number;
  failed: [string, string][];
  totalFiles: number;
  totalBytes: number;
  elapsedMs: number;
}

export interface BenchmarkRow {
  label: string;
  format: string;
  method: string;
  originalBytes: number;
  compressedBytes: number;
  ratioPercent: number;
  compressMbS: number;
  decompressMbS: number;
}

export interface BenchmarkReport {
  payloadBytes: number;
  cpuThreads: number;
  rows: BenchmarkRow[];
  totalElapsedMs: number;
}

export interface ArchiveSearchHit {
  archivePath: string;
  entryPath: string;
  entryName: string;
  isDir: boolean;
  size: number;
  modified: string | null;
}

export interface ArchiveSearchReport {
  folder: string;
  query: string;
  archivesScanned: number;
  hits: ArchiveSearchHit[];
  elapsedMs: number;
}

export interface PasswordCandidate {
  value: string;
  source: string;
  sourceLabel: string;
}

export interface CompanionFileHint {
  path: string;
  name: string;
  size: number;
  preview: string;
}

export interface PasswordHintBundle {
  archivePath: string;
  archiveComment: string | null;
  companionFiles: CompanionFileHint[];
  candidates: PasswordCandidate[];
}

export interface PasswordTryResult {
  found: boolean;
  password: string | null;
  source: string | null;
  sourceLabel: string | null;
  testedCount: number;
}

export type CompareEntryStatus = "added" | "removed" | "modified" | "identical";

export interface ArchiveCompareEntry {
  path: string;
  status: CompareEntryStatus;
  leftSize: number | null;
  rightSize: number | null;
  sizeDelta: number;
  leftCrc32: number | null;
  rightCrc32: number | null;
}

export interface ArchiveCompareReport {
  leftPath: string;
  rightPath: string;
  leftTotalFiles: number;
  rightTotalFiles: number;
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  identicalCount: number;
  leftTotalBytes: number;
  rightTotalBytes: number;
  sizeDeltaBytes: number;
  entries: ArchiveCompareEntry[];
  elapsedMs: number;
}

export interface ExtensionBreakdown {
  extension: string;
  fileCount: number;
  totalBytes: number;
  compressedBytes: number;
  sharePercent: number;
}

export interface LargestFileItem {
  path: string;
  name: string;
  size: number;
  compressedSize: number | null;
  sharePercent: number;
}

export interface DuplicateGroup {
  size: number;
  crc32: number;
  paths: string[];
  wastedBytes: number;
}

export interface SecurityFinding {
  severity: "high" | "medium" | "low" | string;
  kind: "zip_bomb" | "double_extension" | "executable" | "unsafe_path" | string;
  entryPath: string;
  detail: string;
}

export interface ArchiveAnalysisReport {
  archivePath: string;
  formatLabel: string;
  totalFiles: number;
  totalFolders: number;
  totalUncompressed: number;
  totalCompressed: number;
  overallRatioPercent: number;
  safetyLevel: "safe" | "caution" | "warning" | string;
  extensions: ExtensionBreakdown[];
  largestFiles: LargestFileItem[];
  duplicates: DuplicateGroup[];
  totalWastedBytes: number;
  securityFindings: SecurityFinding[];
  elapsedMs: number;
}

export interface ContentSearchHit {
  archivePath: string;
  entryPath: string;
  entryName: string;
  docKind: string;
  snippet: string;
}

export interface ContentSearchReport {
  folder: string;
  query: string;
  archivesScanned: number;
  filesInspected: number;
  hits: ContentSearchHit[];
  elapsedMs: number;
}

export interface OpenedFileModifiedEvent {
  archivePath: string;
  entryPath: string;
  tempPath: string;
  fileName: string;
}
