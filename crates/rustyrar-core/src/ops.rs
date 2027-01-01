use std::path::{Path, PathBuf};

use crate::detect::{archive_folder_stem, detect_format};
use crate::formats::{rar_fmt, sevenz_fmt, tar_fmt, zip_fmt, zstd_fmt};
use crate::model::{
    ArchiveEntry, ArchiveFormat, ArchiveListing, CreateOptions, ExtractOptions, ExtractTarget,
    OperationSummary, PreviewContent, TestSummary,
};
use crate::progress::{CancelToken, ProgressTracker};
use crate::RustyRarError;

/// Inspect an archive's contents without extracting it to disk.
pub fn list_archive(
    archive_path: &Path,
    password: Option<&str>,
) -> Result<ArchiveListing, RustyRarError> {
    let format = detect_format(archive_path)?;
    match format {
        ArchiveFormat::Zip => zip_fmt::list_zip(archive_path, password),
        ArchiveFormat::SevenZ => sevenz_fmt::list_7z(archive_path, password),
        ArchiveFormat::Rar => rar_fmt::list_rar(archive_path, password),
        ArchiveFormat::Tar
        | ArchiveFormat::TarGz
        | ArchiveFormat::TarZst
        | ArchiveFormat::TarXz
        | ArchiveFormat::Gz
        | ArchiveFormat::Xz => tar_fmt::list_tar(archive_path, format),
        ArchiveFormat::Zst => zstd_fmt::list_zst(archive_path),
    }
}

/// Resolve the effective output directory for `ExtractTarget`.
/// For `ExtractTarget::Smart`, callers that already have the archive entry list should use
/// `resolve_smart_extract_destination`; this helper defaults `Smart` to `ToFolder`.
pub fn resolve_extract_destination(archive_path: &Path, target: &ExtractTarget) -> PathBuf {
    let parent = archive_path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    match target {
        ExtractTarget::Here => parent.to_path_buf(),
        ExtractTarget::ToFolder | ExtractTarget::Smart => {
            parent.join(archive_folder_stem(archive_path))
        }
        ExtractTarget::Custom(path) => path.clone(),
    }
}

/// Resolve the smart extraction destination from an archive's entry list:
/// - If every entry shares a single top-level directory segment (and it represents a directory,
///   not a lone root file), extract directly into the archive's parent (`Here`) to avoid
///   double-nested folders (`foo/foo/`).
/// - Otherwise (empty archive, single loose file, or multiple top-level items), extract into a
///   new subfolder named after the archive stem (`ToFolder`).
pub fn resolve_smart_extract_destination(archive_path: &Path, entries: &[ArchiveEntry]) -> PathBuf {
    let parent = archive_path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let to_folder = parent.join(archive_folder_stem(archive_path));

    if entries.is_empty() {
        return to_folder;
    }

    let mut single_root: Option<&str> = None;
    let mut has_nested_or_dir = false;

    for entry in entries {
        let trimmed = entry.path.trim_matches('/');
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.splitn(2, '/');
        let first = parts.next().unwrap_or("");
        let rest = parts.next();
        if rest.is_some() || entry.is_dir {
            has_nested_or_dir = true;
        }
        match single_root {
            None => single_root = Some(first),
            Some(existing) if existing == first => {}
            Some(_) => return to_folder,
        }
    }

    if single_root.is_some() && has_nested_or_dir {
        parent.to_path_buf()
    } else {
        to_folder
    }
}

/// Extract an archive (full or selected entries) with Zip-Slip protection, progress tracking,
/// and cooperative cancellation.
pub fn extract_archive(
    opts: &ExtractOptions,
    threads: usize,
    tracker: &ProgressTracker,
    cancel: &CancelToken,
) -> Result<OperationSummary, RustyRarError> {
    let format = detect_format(&opts.archive_path)?;
    let pw = opts.password.as_deref().filter(|s| !s.is_empty());
    let dest_dir = match &opts.target {
        ExtractTarget::Smart => {
            if matches!(format, ArchiveFormat::Gz | ArchiveFormat::Zst | ArchiveFormat::Xz) {
                resolve_extract_destination(&opts.archive_path, &ExtractTarget::Here)
            } else {
                let listing = list_archive(&opts.archive_path, pw)?;
                resolve_smart_extract_destination(&opts.archive_path, &listing.entries)
            }
        }
        other => resolve_extract_destination(&opts.archive_path, other),
    };

    let summary = match format {
        ArchiveFormat::Zip => zip_fmt::extract_zip(
            &opts.archive_path,
            &dest_dir,
            pw,
            &opts.selected_entries,
            opts.overwrite,
            threads,
            tracker,
            cancel,
        )?,
        ArchiveFormat::SevenZ => sevenz_fmt::extract_7z(
            &opts.archive_path,
            &dest_dir,
            pw,
            &opts.selected_entries,
            opts.overwrite,
            tracker,
            cancel,
        )?,
        ArchiveFormat::Rar => rar_fmt::extract_rar(
            &opts.archive_path,
            &dest_dir,
            pw,
            &opts.selected_entries,
            opts.overwrite,
            tracker,
            cancel,
        )?,
        ArchiveFormat::Tar
        | ArchiveFormat::TarGz
        | ArchiveFormat::TarZst
        | ArchiveFormat::TarXz
        | ArchiveFormat::Gz
        | ArchiveFormat::Xz => tar_fmt::extract_tar(
            &opts.archive_path,
            &dest_dir,
            format,
            &opts.selected_entries,
            opts.overwrite,
            tracker,
            cancel,
        )?,
        ArchiveFormat::Zst => zstd_fmt::extract_zst(
            &opts.archive_path,
            &dest_dir,
            opts.overwrite,
            tracker,
            cancel,
        )?,
    };

    // Propagate Windows Mark-of-the-Web (Zone.Identifier ADS) from archive to extracted files
    #[cfg(windows)]
    propagate_motw_windows(&opts.archive_path, &dest_dir);

    Ok(summary)
}

#[cfg(windows)]
fn propagate_motw_windows(archive_path: &Path, dest_dir: &Path) {
    let ads_src = format!("{}:Zone.Identifier", archive_path.to_string_lossy());
    let Ok(zone_bytes) = std::fs::read(&ads_src) else {
        return;
    };
    if zone_bytes.is_empty() || zone_bytes.len() > 8192 {
        return;
    }
    for entry in walkdir::WalkDir::new(dest_dir)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
        if entry.file_type().is_file() {
            let ads_dst = format!("{}:Zone.Identifier", entry.path().to_string_lossy());
            if !Path::new(&ads_dst).exists() {
                let _ = std::fs::write(&ads_dst, &zone_bytes);
            }
        }
    }
}

/// Create an archive (`.zip`, `.7z`, `.tar`, `.tar.gz`, `.tar.zst`, `.gz`, `.zst`) with optional
/// compression levels, multi-threading, and AES-256 encryption (`.zip` / `.7z`).
pub fn create_archive(
    opts: &CreateOptions,
    tracker: &ProgressTracker,
    cancel: &CancelToken,
) -> Result<OperationSummary, RustyRarError> {
    if !opts.format.supports_create() {
        return Err(RustyRarError::UnsupportedFormat(format!(
            "creating {} archives is not supported (RAR is extract-only)",
            opts.format.label()
        )));
    }
    let pw = opts.password.as_deref().filter(|s| !s.is_empty());
    if pw.is_some() && !opts.format.supports_encryption() {
        return Err(RustyRarError::InvalidInput(format!(
            "{} format does not support AES-256 encryption; choose ZIP or 7Z",
            opts.format.label()
        )));
    }

    let summary = match opts.format {
        ArchiveFormat::Zip => zip_fmt::create_zip(
            &opts.inputs,
            &opts.output_path,
            opts.level,
            opts.zip_method,
            pw,
            opts.comment.as_deref(),
            opts.threads,
            tracker,
            cancel,
        )?,
        ArchiveFormat::SevenZ => sevenz_fmt::create_7z(
            &opts.inputs,
            &opts.output_path,
            opts.level,
            pw,
            tracker,
            cancel,
        )?,
        ArchiveFormat::Tar
        | ArchiveFormat::TarGz
        | ArchiveFormat::TarXz
        | ArchiveFormat::Gz
        | ArchiveFormat::Xz => tar_fmt::create_tar_or_gz(
            &opts.inputs,
            &opts.output_path,
            opts.format,
            opts.level,
            tracker,
            cancel,
        )?,
        ArchiveFormat::Zst | ArchiveFormat::TarZst => zstd_fmt::create_zst(
            &opts.inputs,
            &opts.output_path,
            opts.format,
            opts.level,
            opts.threads,
            tracker,
            cancel,
        )?,
        ArchiveFormat::Rar => {
            return Err(RustyRarError::UnsupportedFormat(
                "creating RAR archives is not supported".to_owned(),
            ));
        }
    };

    // Safely delete original source files/folders only after the archive completed cleanly.
    // Guard against deleting any source that IS or CONTAINS the newly created archive.
    if opts.delete_sources && opts.output_path.exists() {
        let out_canon = std::fs::canonicalize(&opts.output_path).ok();
        for src in &opts.inputs {
            if let (Some(oc), Ok(sc)) = (&out_canon, std::fs::canonicalize(src)) {
                if oc == &sc || oc.starts_with(&sc) {
                    continue;
                }
            }
            if src.is_dir() {
                let _ = std::fs::remove_dir_all(src);
            } else if src.is_file() {
                let _ = std::fs::remove_file(src);
            }
        }
    }

    Ok(summary)
}

/// Verify archive readability, path safety, and decompression checksums without writing files.
pub fn test_archive(
    archive_path: &Path,
    password: Option<&str>,
    tracker: &ProgressTracker,
    cancel: &CancelToken,
) -> Result<TestSummary, RustyRarError> {
    let format = detect_format(archive_path)?;
    let pw = password.filter(|s| !s.is_empty());
    match format {
        ArchiveFormat::Zip => zip_fmt::test_zip(archive_path, pw, tracker, cancel),
        ArchiveFormat::SevenZ => sevenz_fmt::test_7z(archive_path, pw, tracker, cancel),
        ArchiveFormat::Rar => rar_fmt::test_rar(archive_path, pw, tracker, cancel),
        ArchiveFormat::Tar
        | ArchiveFormat::TarGz
        | ArchiveFormat::TarZst
        | ArchiveFormat::TarXz
        | ArchiveFormat::Gz
        | ArchiveFormat::Xz => tar_fmt::test_tar(archive_path, format, tracker, cancel),
        ArchiveFormat::Zst => zstd_fmt::test_zst(archive_path, tracker, cancel),
    }
}

/// Read an archive entry into memory (bounded to preview caps) for in-app text/code/image preview.
pub fn preview_entry(
    archive_path: &Path,
    entry_path: &str,
    password: Option<&str>,
) -> Result<PreviewContent, RustyRarError> {
    let format = detect_format(archive_path)?;
    let pw = password.filter(|s| !s.is_empty());
    match format {
        ArchiveFormat::Zip => zip_fmt::preview_zip(archive_path, entry_path, pw),
        ArchiveFormat::SevenZ => sevenz_fmt::preview_7z(archive_path, entry_path, pw),
        ArchiveFormat::Rar => rar_fmt::preview_rar(archive_path, entry_path, pw),
        ArchiveFormat::Tar
        | ArchiveFormat::TarGz
        | ArchiveFormat::TarZst
        | ArchiveFormat::TarXz
        | ArchiveFormat::Gz
        | ArchiveFormat::Xz => tar_fmt::preview_tar_or_gz(archive_path, format, entry_path),
        ArchiveFormat::Zst => zstd_fmt::preview_zst(archive_path, entry_path),
    }
}
