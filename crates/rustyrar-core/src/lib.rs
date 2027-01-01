pub mod detect;
pub mod formats;
pub mod model;
pub mod ops;
pub mod password_assist;
pub mod preview;
pub mod pro;
pub mod progress;
pub mod security;

use thiserror::Error;

pub use detect::{archive_folder_stem, detect_by_extension, detect_format};
pub use model::{
    ArchiveEntry, ArchiveFormat, ArchiveListing, CompressionLevel, CreateOptions, ExtractOptions,
    ExtractTarget, OperationSummary, PreviewContent, TestSummary, ZipMethod,
};
pub use ops::{
    create_archive, extract_archive, list_archive, preview_entry, resolve_extract_destination,
    resolve_smart_extract_destination, test_archive,
};
pub use formats::zip_fmt::{add_to_zip, delete_from_zip, set_zip_comment};
pub use password_assist::{
    CompanionFileHint, PasswordCandidate, PasswordHintBundle, PasswordTryResult,
    discover_password_hints, read_personal_wordlist, try_password_candidates,
    verify_archive_password,
};
pub use pro::{
    ArchiveAnalysisReport, ArchiveCompareEntry, ArchiveCompareReport, ArchiveSearchHit,
    ArchiveSearchReport, BatchExtractOptions, BatchExtractSummary, BenchmarkReport, BenchmarkRow,
    CompareEntryStatus, ContentSearchHit, ContentSearchReport, ConvertOptions, DuplicateGroup,
    ExtensionBreakdown, FileHashes, JoinSummary, LargestFileItem, SecurityFinding, SplitSummary,
    analyze_archive, batch_extract, compare_archives, compute_file_hashes, convert_archive,
    find_in_archives, join_volumes, run_benchmark, search_content_in_archives, split_file,
};
pub use progress::{CancelToken, ProgressEvent, ProgressTracker};
pub use security::{normalize_archive_entry_path, sanitize_extract_path};

#[derive(Debug, Error)]
pub enum RustyRarError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),

    #[error("ZIP archive error: {0}")]
    Zip(#[from] zip::result::ZipError),

    #[error("7z archive error: {0}")]
    SevenZ(String),

    #[error("RAR archive error: {0}")]
    Rar(String),

    #[error("unsupported archive format: {0}")]
    UnsupportedFormat(String),

    #[error("unsafe path blocked (Zip-Slip protection) for entry '{entry}': {reason}")]
    UnsafePath { entry: String, reason: String },

    #[error("password required to open or extract this archive")]
    PasswordRequired,

    #[error("incorrect password for encrypted archive")]
    InvalidPassword,

    #[error("entry not found inside archive: {0}")]
    EntryNotFound(String),

    #[error("destination file already exists: {0}")]
    AlreadyExists(String),

    #[error("invalid input: {0}")]
    InvalidInput(String),

    #[error("operation cancelled by user")]
    Cancelled,

    #[error("{0}")]
    Other(String),
}
