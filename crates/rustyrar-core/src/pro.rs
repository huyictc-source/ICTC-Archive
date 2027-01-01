use md5::Md5;
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::time::Instant;

use crate::detect::detect_format;
use crate::model::{
    ArchiveFormat, CompressionLevel, CreateOptions, ExtractOptions, ExtractTarget, OperationSummary,
    ZipMethod,
};
use crate::ops::{create_archive, extract_archive, list_archive};
use crate::progress::{CancelToken, ProgressTracker};
use crate::RustyRarError;
use rayon::prelude::*;
use walkdir::WalkDir;

/// Multi-algorithm checksum digest for a single file (computed in one streaming pass).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileHashes {
    pub path: PathBuf,
    pub size: u64,
    pub crc32: String,
    pub md5: String,
    pub sha1: String,
    pub sha256: String,
    pub elapsed_ms: u64,
}

/// Result of splitting a file into numbered `.001`, `.002`, ... volumes.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitSummary {
    pub source_path: PathBuf,
    pub parts: Vec<PathBuf>,
    pub total_bytes: u64,
    pub part_size_bytes: u64,
    pub elapsed_ms: u64,
}

/// Result of joining `.001`, `.002`, ... volumes back into a single file.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinSummary {
    pub output_path: PathBuf,
    pub parts_merged: usize,
    pub total_bytes: u64,
    pub elapsed_ms: u64,
}

/// Options for converting one archive format into another (e.g. RAR -> 7z Ultra or ZIP-Zstd).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertOptions {
    pub source_archive: PathBuf,
    pub output_path: PathBuf,
    pub target_format: ArchiveFormat,
    pub level: CompressionLevel,
    #[serde(default)]
    pub zip_method: ZipMethod,
    pub source_password: Option<String>,
    pub target_password: Option<String>,
    pub threads: usize,
}

/// Options for batch-extracting multiple archives sequentially.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchExtractOptions {
    pub archives: Vec<PathBuf>,
    pub target: ExtractTarget,
    pub password: Option<String>,
    pub overwrite: bool,
    pub threads: usize,
}

/// Summary after a batch extraction run.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchExtractSummary {
    pub total_archives: usize,
    pub succeeded: usize,
    pub failed: Vec<(String, String)>,
    pub total_files: u64,
    pub total_bytes: u64,
    pub elapsed_ms: u64,
}

/// Single codec measurement row from the built-in compression benchmark.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchmarkRow {
    pub label: String,
    pub format: String,
    pub method: String,
    pub original_bytes: u64,
    pub compressed_bytes: u64,
    pub ratio_percent: f64,
    pub compress_mb_s: f64,
    pub decompress_mb_s: f64,
}

/// Single match found by `find_in_archives`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveSearchHit {
    pub archive_path: PathBuf,
    pub entry_path: String,
    pub entry_name: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: Option<String>,
}

/// Summary report returned by `find_in_archives`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveSearchReport {
    pub folder: PathBuf,
    pub query: String,
    pub archives_scanned: usize,
    pub hits: Vec<ArchiveSearchHit>,
    pub elapsed_ms: u64,
}

fn wildcard_match_ci(pattern: &str, text: &str) -> bool {
    let p: Vec<char> = pattern.to_lowercase().chars().collect();
    let t: Vec<char> = text.to_lowercase().chars().collect();
    if !p.contains(&'*') && !p.contains(&'?') {
        return text.to_lowercase().contains(&pattern.to_lowercase());
    }
    let (mut pi, mut ti) = (0usize, 0usize);
    let (mut star_idx, mut match_idx) = (None::<usize>, 0usize);
    while ti < t.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star_idx = Some(pi);
            match_idx = ti;
            pi += 1;
        } else if let Some(s) = star_idx {
            pi = s + 1;
            match_idx += 1;
            ti = match_idx;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == '*' {
        pi += 1;
    }
    pi == p.len()
}

/// Search across all supported archives inside `folder` in parallel using Rayon.
/// Supports substring queries (e.g. "invoice") and wildcards (`*.pdf`, `config*.json`).
pub fn find_in_archives(
    folder: &Path,
    query: &str,
    recursive: bool,
) -> Result<ArchiveSearchReport, RustyRarError> {
    if !folder.is_dir() {
        return Err(RustyRarError::InvalidInput(format!(
            "search folder does not exist: {}",
            folder.display()
        )));
    }
    let q = query.trim();
    if q.is_empty() {
        return Err(RustyRarError::InvalidInput(
            "search query cannot be empty".to_owned(),
        ));
    }

    let started = Instant::now();
    let walker = if recursive {
        WalkDir::new(folder).follow_links(false)
    } else {
        WalkDir::new(folder).max_depth(1).follow_links(false)
    };

    let archives: Vec<PathBuf> = walker
        .into_iter()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file())
        .map(|e| e.into_path())
        .filter(|p| detect_format(p).is_ok())
        .collect();

    let archives_scanned = archives.len();
    let mut hits: Vec<ArchiveSearchHit> = archives
        .par_iter()
        .flat_map(|archive_path| {
            let Ok(listing) = list_archive(archive_path, None) else {
                return Vec::new();
            };
            listing
                .entries
                .into_iter()
                .filter(|e| wildcard_match_ci(q, &e.name) || wildcard_match_ci(q, &e.path))
                .map(|e| ArchiveSearchHit {
                    archive_path: archive_path.clone(),
                    entry_path: e.path,
                    entry_name: e.name,
                    is_dir: e.is_dir,
                    size: e.size,
                    modified: e.modified,
                })
                .collect::<Vec<_>>()
        })
        .collect();

    hits.sort_by(|a, b| {
        a.archive_path
            .cmp(&b.archive_path)
            .then_with(|| a.entry_path.cmp(&b.entry_path))
    });

    Ok(ArchiveSearchReport {
        folder: folder.to_path_buf(),
        query: q.to_owned(),
        archives_scanned,
        hits,
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

/// Full benchmark report across ZIP Deflate, ZIP Zstd, and 7z LZMA2.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchmarkReport {
    pub payload_bytes: u64,
    pub cpu_threads: usize,
    pub rows: Vec<BenchmarkRow>,
    pub total_elapsed_ms: u64,
}

fn to_hex_lower(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        use std::fmt::Write as _;
        let _ = write!(&mut s, "{b:02x}");
    }
    s
}

/// Compute CRC32, MD5, SHA-1, and SHA-256 in a single 1 MB buffered streaming pass.
pub fn compute_file_hashes(path: &Path) -> Result<FileHashes, RustyRarError> {
    if !path.is_file() {
        return Err(RustyRarError::InvalidInput(format!(
            "not a readable file: {}",
            path.display()
        )));
    }
    let started = Instant::now();
    let mut reader = BufReader::with_capacity(1024 * 1024, File::open(path)?);
    let mut buf = vec![0u8; 1024 * 1024];

    let mut crc = crc32fast::Hasher::new();
    let mut md5 = Md5::new();
    let mut sha1 = Sha1::new();
    let mut sha256 = Sha256::new();
    let mut size = 0u64;

    loop {
        let n = reader.read(&mut buf)?;
        if n == 0 {
            break;
        }
        let slice = &buf[..n];
        crc.update(slice);
        md5.update(slice);
        sha1.update(slice);
        sha256.update(slice);
        size = size.saturating_add(n as u64);
    }

    Ok(FileHashes {
        path: path.to_path_buf(),
        size,
        crc32: format!("{:08x}", crc.finalize()),
        md5: to_hex_lower(&md5.finalize()),
        sha1: to_hex_lower(&sha1.finalize()),
        sha256: to_hex_lower(&sha256.finalize()),
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

/// Split a file into `.001`, `.002`, ... volume parts of `part_size_bytes` each.
pub fn split_file(
    source: &Path,
    output_dir: &Path,
    part_size_bytes: u64,
) -> Result<SplitSummary, RustyRarError> {
    if !source.is_file() {
        return Err(RustyRarError::InvalidInput(format!(
            "source file not found: {}",
            source.display()
        )));
    }
    if part_size_bytes < 64 * 1024 {
        return Err(RustyRarError::InvalidInput(
            "part size must be at least 64 KB".to_owned(),
        ));
    }

    let started = Instant::now();
    fs::create_dir_all(output_dir)?;

    let file_name = source
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or_else(|| RustyRarError::InvalidInput("invalid source filename".to_owned()))?;

    let mut reader = BufReader::with_capacity(1024 * 1024, File::open(source)?);
    let mut buf = vec![0u8; 1024 * 1024];
    let mut parts: Vec<PathBuf> = Vec::new();
    let mut total_bytes = 0u64;
    let mut part_idx = 1usize;

    let mut current_writer: Option<BufWriter<File>> = None;
    let mut written_in_part = 0u64;

    loop {
        let max_read = if current_writer.is_some() {
            let rem = part_size_bytes.saturating_sub(written_in_part);
            (rem as usize).min(buf.len())
        } else {
            buf.len().min(part_size_bytes as usize)
        };

        let n = reader.read(&mut buf[..max_read])?;
        if n == 0 {
            break;
        }

        if current_writer.is_none() {
            let part_path = output_dir.join(format!("{file_name}.{part_idx:03}"));
            let w = BufWriter::with_capacity(1024 * 1024, File::create(&part_path)?);
            parts.push(part_path);
            current_writer = Some(w);
            written_in_part = 0;
        }

        if let Some(w) = current_writer.as_mut() {
            w.write_all(&buf[..n])?;
            written_in_part = written_in_part.saturating_add(n as u64);
            total_bytes = total_bytes.saturating_add(n as u64);
        }

        if written_in_part >= part_size_bytes {
            if let Some(mut w) = current_writer.take() {
                w.flush()?;
            }
            part_idx += 1;
        }
    }

    if let Some(mut w) = current_writer.take() {
        w.flush()?;
    }

    Ok(SplitSummary {
        source_path: source.to_path_buf(),
        parts,
        total_bytes,
        part_size_bytes,
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

/// Join sequential `.001`, `.002`, ... volume parts starting from `first_part` into `output_path`.
pub fn join_volumes(first_part: &Path, output_path: &Path) -> Result<JoinSummary, RustyRarError> {
    if !first_part.is_file() {
        return Err(RustyRarError::InvalidInput(format!(
            "volume file not found: {}",
            first_part.display()
        )));
    }
    let started = Instant::now();
    let parent = first_part.parent().unwrap_or_else(|| Path::new("."));
    let fname = first_part
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or_else(|| RustyRarError::InvalidInput("invalid volume filename".to_owned()))?;

    let (base_name, start_idx) = match fname.rsplit_once('.') {
        Some((stem, ext)) if ext.len() == 3 && ext.bytes().all(|b| b.is_ascii_digit()) => {
            let idx = ext.parse::<usize>().unwrap_or(1);
            (stem.to_owned(), idx)
        }
        _ => {
            return Err(RustyRarError::InvalidInput(
                "expected a numbered volume file ending in .001".to_owned(),
            ));
        }
    };

    if let (Ok(in_c), Ok(out_c)) = (fs::canonicalize(first_part), fs::canonicalize(output_path)) {
        if in_c == out_c {
            return Err(RustyRarError::InvalidInput(
                "output path cannot overwrite the first volume part".to_owned(),
            ));
        }
    }

    if let Some(out_parent) = output_path.parent() {
        if !out_parent.as_os_str().is_empty() {
            fs::create_dir_all(out_parent)?;
        }
    }

    let mut writer = BufWriter::with_capacity(1024 * 1024, File::create(output_path)?);
    let mut buf = vec![0u8; 1024 * 1024];
    let mut idx = start_idx;
    let mut parts_merged = 0usize;
    let mut total_bytes = 0u64;

    loop {
        let candidate = parent.join(format!("{base_name}.{idx:03}"));
        if !candidate.is_file() {
            break;
        }
        let mut reader = BufReader::with_capacity(1024 * 1024, File::open(&candidate)?);
        loop {
            let n = reader.read(&mut buf)?;
            if n == 0 {
                break;
            }
            writer.write_all(&buf[..n])?;
            total_bytes = total_bytes.saturating_add(n as u64);
        }
        parts_merged += 1;
        idx += 1;
    }

    writer.flush()?;

    if parts_merged == 0 {
        return Err(RustyRarError::InvalidInput(
            "no matching volume parts found".to_owned(),
        ));
    }

    Ok(JoinSummary {
        output_path: output_path.to_path_buf(),
        parts_merged,
        total_bytes,
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

/// Convert an archive from any supported format (including RAR) to another format (ZIP/7Z/TAR.ZST/etc.).
pub fn convert_archive(
    opts: &ConvertOptions,
    tracker: &ProgressTracker,
    cancel: &CancelToken,
) -> Result<OperationSummary, RustyRarError> {
    cancel.check()?;
    let staging = tempfile::tempdir()?;
    let extract_dir = staging.path().join("extracted");
    fs::create_dir_all(&extract_dir)?;

    extract_archive(
        &ExtractOptions {
            archive_path: opts.source_archive.clone(),
            target: ExtractTarget::Custom(extract_dir.clone()),
            password: opts.source_password.clone(),
            selected_entries: vec![],
            overwrite: true,
        },
        opts.threads,
        tracker,
        cancel,
    )?;

    cancel.check()?;
    let mut inputs: Vec<PathBuf> = Vec::new();
    for entry in fs::read_dir(&extract_dir)? {
        let entry = entry?;
        inputs.push(entry.path());
    }
    if inputs.is_empty() {
        return Err(RustyRarError::InvalidInput(
            "source archive is empty; nothing to convert".to_owned(),
        ));
    }

    create_archive(
        &CreateOptions {
            inputs,
            output_path: opts.output_path.clone(),
            format: opts.target_format,
            level: opts.level,
            zip_method: opts.zip_method,
            password: opts.target_password.clone(),
            comment: None,
            delete_sources: false,
            threads: opts.threads,
        },
        tracker,
        cancel,
    )
}

/// Sequentially extract multiple archives with cooperative cancel/pause support.
pub fn batch_extract(
    opts: &BatchExtractOptions,
    tracker: &ProgressTracker,
    cancel: &CancelToken,
) -> Result<BatchExtractSummary, RustyRarError> {
    let started = Instant::now();
    let total_archives = opts.archives.len();
    let mut succeeded = 0usize;
    let mut failed: Vec<(String, String)> = Vec::new();
    let mut total_files = 0u64;
    let mut total_bytes = 0u64;

    for archive in &opts.archives {
        cancel.check()?;
        let res = extract_archive(
            &ExtractOptions {
                archive_path: archive.clone(),
                target: opts.target.clone(),
                password: opts.password.clone(),
                selected_entries: vec![],
                overwrite: opts.overwrite,
            },
            opts.threads,
            tracker,
            cancel,
        );
        match res {
            Ok(summary) => {
                succeeded += 1;
                total_files = total_files.saturating_add(summary.files_processed);
                total_bytes = total_bytes.saturating_add(summary.bytes_processed);
            }
            Err(RustyRarError::Cancelled) => return Err(RustyRarError::Cancelled),
            Err(e) => failed.push((archive.display().to_string(), e.to_string())),
        }
    }

    Ok(BatchExtractSummary {
        total_archives,
        succeeded,
        failed,
        total_files,
        total_bytes,
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

/// Run an in-tempdir compression & extraction speed benchmark on an 8 MB realistic corpus.
pub fn run_benchmark(threads: usize) -> Result<BenchmarkReport, RustyRarError> {
    let started = Instant::now();
    let tmp = tempfile::tempdir()?;
    let corpus_dir = tmp.path().join("corpus");
    fs::create_dir_all(&corpus_dir)?;

    // Build deterministic 8 MB mixed text/JSON/source corpus
    let mut payload = Vec::with_capacity(8 * 1024 * 1024);
    let template = b"{\"brand\":\"ICTC Archive Pro\",\"engine\":\"rust\",\"codec\":\"zstd-lzma2-deflate\",\"speed\":true,\"id\":";
    let mut idx = 0u32;
    while payload.len() < 8 * 1024 * 1024 {
        payload.extend_from_slice(template);
        let num = format!("{idx:06}}}\n");
        payload.extend_from_slice(num.as_bytes());
        idx = idx.wrapping_add(1);
    }
    let payload_bytes = payload.len() as u64;
    let corpus_file = corpus_dir.join("benchmark_corpus.jsonl");
    fs::write(&corpus_file, &payload)?;

    let cpu_threads = if threads > 0 {
        threads
    } else {
        std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(4)
    };

    let configs = [
        (
            "ZIP (Deflate)",
            "ZIP",
            "Deflate Normal",
            ArchiveFormat::Zip,
            ZipMethod::Deflate,
            CompressionLevel::Normal,
            "bench_deflate.zip",
        ),
        (
            "ZIP (Zstandard)",
            "ZIP",
            "Zstd Normal",
            ArchiveFormat::Zip,
            ZipMethod::Zstd,
            CompressionLevel::Normal,
            "bench_zstd.zip",
        ),
        (
            "7-Zip (LZMA2)",
            "7Z",
            "LZMA2 Fast",
            ArchiveFormat::SevenZ,
            ZipMethod::Deflate,
            CompressionLevel::Fast,
            "bench_lzma2.7z",
        ),
    ];

    let cancel = CancelToken::new();
    let mut rows = Vec::with_capacity(configs.len());

    for (label, fmt_name, method_name, format, zip_method, level, fname) in configs {
        let out_archive = tmp.path().join(fname);
        let t_comp = Instant::now();
        create_archive(
            &CreateOptions {
                inputs: vec![corpus_file.clone()],
                output_path: out_archive.clone(),
                format,
                level,
                zip_method,
                password: None,
                comment: None,
                delete_sources: false,
                threads: cpu_threads,
            },
            &ProgressTracker::noop("create"),
            &cancel,
        )?;
        let comp_secs = t_comp.elapsed().as_secs_f64().max(0.001);
        let compressed_bytes = fs::metadata(&out_archive)?.len();

        let ex_dir = tmp.path().join(format!("out_{fname}"));
        let t_decomp = Instant::now();
        extract_archive(
            &ExtractOptions {
                archive_path: out_archive,
                target: ExtractTarget::Custom(ex_dir),
                password: None,
                selected_entries: vec![],
                overwrite: true,
            },
            cpu_threads,
            &ProgressTracker::noop("extract"),
            &cancel,
        )?;
        let decomp_secs = t_decomp.elapsed().as_secs_f64().max(0.001);

        let mb = payload_bytes as f64 / (1024.0 * 1024.0);
        let ratio_percent = if payload_bytes > 0 && compressed_bytes <= payload_bytes {
            ((payload_bytes - compressed_bytes) as f64 / payload_bytes as f64) * 100.0
        } else {
            0.0
        };

        rows.push(BenchmarkRow {
            label: label.to_owned(),
            format: fmt_name.to_owned(),
            method: method_name.to_owned(),
            original_bytes: payload_bytes,
            compressed_bytes,
            ratio_percent,
            compress_mb_s: mb / comp_secs,
            decompress_mb_s: mb / decomp_secs,
        });
    }

    Ok(BenchmarkReport {
        payload_bytes,
        cpu_threads,
        rows,
        total_elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

/// Diff status for a single entry when comparing two archives.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CompareEntryStatus {
    Added,
    Removed,
    Modified,
    Identical,
}

/// Single entry difference between left (A) and right (B) archives.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveCompareEntry {
    pub path: String,
    pub status: CompareEntryStatus,
    pub left_size: Option<u64>,
    pub right_size: Option<u64>,
    pub size_delta: i64,
    pub left_crc32: Option<u32>,
    pub right_crc32: Option<u32>,
}

/// Full side-by-side comparison report between two archives.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveCompareReport {
    pub left_path: PathBuf,
    pub right_path: PathBuf,
    pub left_total_files: usize,
    pub right_total_files: usize,
    pub added_count: usize,
    pub removed_count: usize,
    pub modified_count: usize,
    pub identical_count: usize,
    pub left_total_bytes: u64,
    pub right_total_bytes: u64,
    pub size_delta_bytes: i64,
    pub entries: Vec<ArchiveCompareEntry>,
    pub elapsed_ms: u64,
}

/// Compare two archives (A vs B) by normalized entry path, size, and CRC32.
pub fn compare_archives(
    left_path: &Path,
    right_path: &Path,
    left_password: Option<&str>,
    right_password: Option<&str>,
) -> Result<ArchiveCompareReport, RustyRarError> {
    use std::collections::BTreeMap;

    let started = Instant::now();
    let left = list_archive(left_path, left_password)?;
    let right = list_archive(right_path, right_password)?;

    let mut left_map: BTreeMap<String, (u64, Option<u32>)> = BTreeMap::new();
    let mut left_total_bytes = 0u64;
    for e in &left.entries {
        if !e.is_dir {
            left_total_bytes = left_total_bytes.saturating_add(e.size);
            left_map.insert(e.path.clone(), (e.size, e.crc32));
        }
    }

    let mut right_map: BTreeMap<String, (u64, Option<u32>)> = BTreeMap::new();
    let mut right_total_bytes = 0u64;
    for e in &right.entries {
        if !e.is_dir {
            right_total_bytes = right_total_bytes.saturating_add(e.size);
            right_map.insert(e.path.clone(), (e.size, e.crc32));
        }
    }

    let mut all_paths: Vec<String> = left_map
        .keys()
        .chain(right_map.keys())
        .cloned()
        .collect();
    all_paths.sort();
    all_paths.dedup();

    let mut entries = Vec::with_capacity(all_paths.len());
    let mut added_count = 0usize;
    let mut removed_count = 0usize;
    let mut modified_count = 0usize;
    let mut identical_count = 0usize;

    for p in all_paths {
        match (left_map.get(&p), right_map.get(&p)) {
            (Some(&(ls, lc)), Some(&(rs, rc))) => {
                let same_crc = match (lc, rc) {
                    (Some(a), Some(b)) => a == b,
                    _ => true,
                };
                let status = if ls == rs && same_crc {
                    identical_count += 1;
                    CompareEntryStatus::Identical
                } else {
                    modified_count += 1;
                    CompareEntryStatus::Modified
                };
                entries.push(ArchiveCompareEntry {
                    path: p,
                    status,
                    left_size: Some(ls),
                    right_size: Some(rs),
                    size_delta: (rs as i64).saturating_sub(ls as i64),
                    left_crc32: lc,
                    right_crc32: rc,
                });
            }
            (Some(&(ls, lc)), None) => {
                removed_count += 1;
                entries.push(ArchiveCompareEntry {
                    path: p,
                    status: CompareEntryStatus::Removed,
                    left_size: Some(ls),
                    right_size: None,
                    size_delta: -(ls as i64),
                    left_crc32: lc,
                    right_crc32: None,
                });
            }
            (None, Some(&(rs, rc))) => {
                added_count += 1;
                entries.push(ArchiveCompareEntry {
                    path: p,
                    status: CompareEntryStatus::Added,
                    left_size: None,
                    right_size: Some(rs),
                    size_delta: rs as i64,
                    left_crc32: None,
                    right_crc32: rc,
                });
            }
            (None, None) => {}
        }
    }

    Ok(ArchiveCompareReport {
        left_path: left_path.to_path_buf(),
        right_path: right_path.to_path_buf(),
        left_total_files: left_map.len(),
        right_total_files: right_map.len(),
        added_count,
        removed_count,
        modified_count,
        identical_count,
        left_total_bytes,
        right_total_bytes,
        size_delta_bytes: (right_total_bytes as i64).saturating_sub(left_total_bytes as i64),
        entries,
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

/// Extension size/count aggregation row for archive analytics.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionBreakdown {
    pub extension: String,
    pub file_count: usize,
    pub total_bytes: u64,
    pub compressed_bytes: u64,
    pub share_percent: f64,
}

/// Single entry in the largest-files breakdown.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LargestFileItem {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub compressed_size: Option<u64>,
    pub share_percent: f64,
}

/// Group of duplicate files inside an archive sharing identical size and CRC32.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    pub size: u64,
    pub crc32: u32,
    pub paths: Vec<String>,
    pub wasted_bytes: u64,
}

/// Security / health finding detected before extraction.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityFinding {
    pub severity: String,
    pub kind: String,
    pub entry_path: String,
    pub detail: String,
}

/// Comprehensive space, duplicate, and pre-extract security audit report.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveAnalysisReport {
    pub archive_path: PathBuf,
    pub format_label: String,
    pub total_files: usize,
    pub total_folders: usize,
    pub total_uncompressed: u64,
    pub total_compressed: u64,
    pub overall_ratio_percent: f64,
    pub safety_level: String,
    pub extensions: Vec<ExtensionBreakdown>,
    pub largest_files: Vec<LargestFileItem>,
    pub duplicates: Vec<DuplicateGroup>,
    pub total_wasted_bytes: u64,
    pub security_findings: Vec<SecurityFinding>,
    pub elapsed_ms: u64,
}

const RISKY_EXEC_EXTS: &[&str] = &[
    "exe", "bat", "cmd", "ps1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "msi", "scr", "hta",
    "com", "pif", "reg", "dll", "cpl",
];

const DECOY_DOC_EXTS: &[&str] = &[
    "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "jpg", "jpeg", "png", "gif", "mp3",
    "mp4", "zip", "rar",
];

/// Analyze an archive for space breakdown, duplicate files, and pre-extraction security risks.
pub fn analyze_archive(
    archive_path: &Path,
    password: Option<&str>,
) -> Result<ArchiveAnalysisReport, RustyRarError> {
    use std::collections::HashMap;

    let started = Instant::now();
    let listing = list_archive(archive_path, password)?;

    let mut ext_map: HashMap<String, (usize, u64, u64)> = HashMap::new();
    let mut dup_map: HashMap<(u64, u32), Vec<String>> = HashMap::new();
    let mut largest: Vec<LargestFileItem> = Vec::new();
    let mut findings: Vec<SecurityFinding> = Vec::new();

    let total_uncompressed = listing.total_uncompressed;
    let total_compressed = listing.total_compressed;

    for e in &listing.entries {
        // Path traversal / suspicious absolute path check
        if e.path.contains("..") || e.path.starts_with('/') || e.path.starts_with('\\') {
            if findings.len() < 100 {
                findings.push(SecurityFinding {
                    severity: "high".to_owned(),
                    kind: "unsafe_path".to_owned(),
                    entry_path: e.path.clone(),
                    detail: "Path contains traversal or root prefix (blocked by Zip-Slip guard)".to_owned(),
                });
            }
        }

        if e.is_dir {
            continue;
        }

        // Extension aggregation
        let lower_name = e.name.to_ascii_lowercase();
        let parts: Vec<&str> = lower_name.split('.').collect();
        let ext = if parts.len() >= 2 && !parts.last().unwrap_or(&"").is_empty() {
            parts.last().unwrap().to_string()
        } else {
            "(no ext)".to_owned()
        };

        let entry_agg = ext_map.entry(ext.clone()).or_insert((0, 0, 0));
        entry_agg.0 += 1;
        entry_agg.1 = entry_agg.1.saturating_add(e.size);
        entry_agg.2 = entry_agg.2.saturating_add(e.compressed_size.unwrap_or(e.size));

        // Duplicate detection (by size + crc32 for non-empty files)
        if e.size > 0 {
            if let Some(crc) = e.crc32 {
                dup_map.entry((e.size, crc)).or_default().push(e.path.clone());
            }
        }

        // Largest file tracking
        let share_percent = if total_uncompressed > 0 {
            (e.size as f64 / total_uncompressed as f64) * 100.0
        } else {
            0.0
        };
        largest.push(LargestFileItem {
            path: e.path.clone(),
            name: e.name.clone(),
            size: e.size,
            compressed_size: e.compressed_size,
            share_percent,
        });

        // Security checks
        if findings.len() < 100 {
            // 1. Zip bomb / extreme compression ratio (> 100:1 and >= 10 MB uncompressed)
            if let Some(csize) = e.compressed_size {
                if csize > 0 && e.size >= 10 * 1024 * 1024 && (e.size / csize) >= 100 {
                    findings.push(SecurityFinding {
                        severity: "high".to_owned(),
                        kind: "zip_bomb".to_owned(),
                        entry_path: e.path.clone(),
                        detail: format!(
                            "Extreme compression ratio ({}:1, {} uncompressed)",
                            e.size / csize,
                            e.size
                        ),
                    });
                }
            }

            // 2. Double extension spoofing (e.g., invoice.pdf.exe)
            if parts.len() >= 3 {
                let last_ext = parts[parts.len() - 1];
                let prev_ext = parts[parts.len() - 2];
                if RISKY_EXEC_EXTS.contains(&last_ext) && DECOY_DOC_EXTS.contains(&prev_ext) {
                    findings.push(SecurityFinding {
                        severity: "high".to_owned(),
                        kind: "double_extension".to_owned(),
                        entry_path: e.path.clone(),
                        detail: format!("Double extension masquerading (.{prev_ext}.{last_ext})"),
                    });
                    continue;
                }
            }

            // 3. Executable / script file notice
            if RISKY_EXEC_EXTS.contains(&ext.as_str()) {
                findings.push(SecurityFinding {
                    severity: "medium".to_owned(),
                    kind: "executable".to_owned(),
                    entry_path: e.path.clone(),
                    detail: format!("Executable or script file (.{ext})"),
                });
            }
        }
    }

    let mut extensions: Vec<ExtensionBreakdown> = ext_map
        .into_iter()
        .map(|(extension, (file_count, total_bytes, compressed_bytes))| ExtensionBreakdown {
            extension,
            file_count,
            total_bytes,
            compressed_bytes,
            share_percent: if total_uncompressed > 0 {
                (total_bytes as f64 / total_uncompressed as f64) * 100.0
            } else {
                0.0
            },
        })
        .collect();
    extensions.sort_by(|a, b| b.total_bytes.cmp(&a.total_bytes));
    extensions.truncate(12);

    largest.sort_by(|a, b| b.size.cmp(&a.size));
    largest.truncate(10);

    let mut total_wasted_bytes = 0u64;
    let mut duplicates: Vec<DuplicateGroup> = dup_map
        .into_iter()
        .filter_map(|((size, crc32), mut paths)| {
            if paths.len() < 2 {
                return None;
            }
            paths.sort();
            let wasted = size.saturating_mul((paths.len() - 1) as u64);
            total_wasted_bytes = total_wasted_bytes.saturating_add(wasted);
            Some(DuplicateGroup {
                size,
                crc32,
                paths,
                wasted_bytes: wasted,
            })
        })
        .collect();
    duplicates.sort_by(|a, b| b.wasted_bytes.cmp(&a.wasted_bytes));
    duplicates.truncate(30);

    // Sort findings by severity (high -> medium -> low)
    findings.sort_by_key(|f| match f.severity.as_str() {
        "high" => 0,
        "medium" => 1,
        _ => 2,
    });

    let safety_level = if findings.iter().any(|f| f.severity == "high") {
        "warning"
    } else if !findings.is_empty() {
        "caution"
    } else {
        "safe"
    }
    .to_owned();

    let overall_ratio_percent = if total_uncompressed > 0 && total_compressed <= total_uncompressed {
        ((total_uncompressed - total_compressed) as f64 / total_uncompressed as f64) * 100.0
    } else {
        0.0
    };

    Ok(ArchiveAnalysisReport {
        archive_path: archive_path.to_path_buf(),
        format_label: listing.format_label,
        total_files: listing.entry_count,
        total_folders: listing.folder_count,
        total_uncompressed,
        total_compressed,
        overall_ratio_percent,
        safety_level,
        extensions,
        largest_files: largest,
        duplicates,
        total_wasted_bytes,
        security_findings: findings,
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

/// Single full-text match inside a document or text file within an archive.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentSearchHit {
    pub archive_path: PathBuf,
    pub entry_path: String,
    pub entry_name: String,
    pub doc_kind: String,
    pub snippet: String,
}

/// Summary report returned by `search_content_in_archives`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentSearchReport {
    pub folder: PathBuf,
    pub query: String,
    pub archives_scanned: usize,
    pub files_inspected: usize,
    pub hits: Vec<ContentSearchHit>,
    pub elapsed_ms: u64,
}

const SEARCHABLE_TEXT_EXTS: &[&str] = &[
    "txt", "md", "json", "xml", "csv", "log", "yaml", "yml", "toml", "ini", "cfg", "html", "htm",
    "css", "js", "ts", "tsx", "jsx", "rs", "py", "sql", "sh", "ps1", "bat",
];

fn extract_docx_plain_text(bytes: &[u8]) -> Option<String> {
    let cursor = std::io::Cursor::new(bytes);
    let mut inner = zip::ZipArchive::new(cursor).ok()?;
    let mut doc_xml = inner.by_name("word/document.xml").ok()?;
    let mut xml = String::new();
    doc_xml.read_to_string(&mut xml).ok()?;

    // Fast deterministic XML tag stripper preserving paragraph breaks (<w:p>, <w:br>)
    let mut out = String::with_capacity(xml.len() / 2);
    let mut in_tag = false;
    let mut tag_buf = String::new();
    for ch in xml.chars() {
        if ch == '<' {
            in_tag = true;
            tag_buf.clear();
        } else if ch == '>' {
            in_tag = false;
            if tag_buf.starts_with("/w:p") || tag_buf.starts_with("w:br") || tag_buf.starts_with("w:tab") {
                out.push(' ');
            }
        } else if in_tag {
            if tag_buf.len() < 16 {
                tag_buf.push(ch);
            }
        } else {
            out.push(ch);
        }
    }
    Some(
        out.replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&apos;", "'"),
    )
}

fn find_snippet_ci(text: &str, query: &str) -> Option<String> {
    let lower_text = text.to_lowercase();
    let lower_query = query.to_lowercase();
    let byte_pos = lower_text.find(&lower_query)?;
    // Map byte offset safely to char boundaries in lower_text
    let char_idx = lower_text[..byte_pos].chars().count();
    let chars: Vec<char> = text.chars().collect();
    let start = char_idx.saturating_sub(45);
    let end = (char_idx + query.chars().count() + 65).min(chars.len());
    let mut snippet: String = chars[start..end]
        .iter()
        .map(|&c| if c == '\n' || c == '\r' || c == '\t' { ' ' } else { c })
        .collect();
    snippet = snippet.split_whitespace().collect::<Vec<_>>().join(" ");
    if start > 0 {
        snippet.insert_str(0, "…");
    }
    if end < chars.len() {
        snippet.push('…');
    }
    Some(snippet)
}

/// Full-text search inside `.docx` and plain-text files stored inside `.zip` archives (100% offline, Rayon parallel).
pub fn search_content_in_archives(
    folder: &Path,
    query: &str,
    recursive: bool,
) -> Result<ContentSearchReport, RustyRarError> {
    let q = query.trim();
    if q.is_empty() {
        return Err(RustyRarError::InvalidInput("search query is empty".to_owned()));
    }
    let started = Instant::now();
    let max_depth = if recursive { usize::MAX } else { 1 };
    let mut zip_paths: Vec<PathBuf> = Vec::new();
    for entry in WalkDir::new(folder).max_depth(max_depth).into_iter().flatten() {
        if entry.file_type().is_file() {
            let p = entry.path();
            if p.extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("zip"))
                .unwrap_or(false)
            {
                zip_paths.push(p.to_path_buf());
            }
        }
    }

    let archives_scanned = zip_paths.len();
    let per_archive: Vec<(usize, Vec<ContentSearchHit>)> = zip_paths
        .par_iter()
        .map(|zp| {
            let mut inspected = 0usize;
            let mut local_hits = Vec::new();
            let Ok(file) = File::open(zp) else {
                return (0, local_hits);
            };
            let Ok(mut archive) = zip::ZipArchive::new(file) else {
                return (0, local_hits);
            };
            for i in 0..archive.len() {
                if local_hits.len() >= 50 {
                    break;
                }
                let Ok(mut entry) = archive.by_index(i) else {
                    continue;
                };
                if entry.is_dir() || entry.size() == 0 || entry.size() > 8 * 1024 * 1024 {
                    continue;
                }
                let Ok(name_cow) = entry.name() else {
                    continue;
                };
                let name = name_cow.into_owned();
                let ext = Path::new(&name)
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(str::to_ascii_lowercase)
                    .unwrap_or_default();
                let is_docx = ext == "docx";
                let is_text = SEARCHABLE_TEXT_EXTS.contains(&ext.as_str());
                if !is_docx && !is_text {
                    continue;
                }
                inspected += 1;
                let mut buf = Vec::new();
                if entry.read_to_end(&mut buf).is_err() {
                    continue;
                }
                let content_opt = if is_docx {
                    extract_docx_plain_text(&buf)
                } else {
                    Some(String::from_utf8_lossy(&buf).into_owned())
                };
                if let Some(content) = content_opt {
                    if let Some(snippet) = find_snippet_ci(&content, q) {
                        let entry_name = Path::new(&name)
                            .file_name()
                            .map(|n| n.to_string_lossy().into_owned())
                            .unwrap_or_else(|| name.clone());
                        local_hits.push(ContentSearchHit {
                            archive_path: zp.clone(),
                            entry_path: name,
                            entry_name,
                            doc_kind: if is_docx { "DOCX".to_owned() } else { ext.to_uppercase() },
                            snippet,
                        });
                    }
                }
            }
            (inspected, local_hits)
        })
        .collect();

    let mut files_inspected = 0usize;
    let mut hits = Vec::new();
    for (n, mut h) in per_archive {
        files_inspected += n;
        hits.append(&mut h);
        if hits.len() >= 250 {
            hits.truncate(250);
            break;
        }
    }

    Ok(ContentSearchReport {
        folder: folder.to_path_buf(),
        query: q.to_owned(),
        archives_scanned,
        files_inspected,
        hits,
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tar_xz_and_content_search_work() {
        let tmp = tempfile::tempdir().unwrap();
        let src = tmp.path().join("docs");
        fs::create_dir_all(&src).unwrap();
        fs::write(src.join("notes.txt"), "Hội thi chính luận năm 2027 ICTC Archive").unwrap();

        // Build a synthetic .docx (ZIP containing word/document.xml)
        let docx_path = src.join("to_trinh.docx");
        {
            let f = File::create(&docx_path).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            let opts = zip::write::SimpleFileOptions::default();
            zw.start_file("word/document.xml", opts).unwrap();
            zw.write_all(b"<w:document><w:body><w:p><w:r><w:t>K\xe1\xba\xbf ho\xe1\xba\xa1ch H\xe1\xbb\x99i thi ch\xc3\xadnh lu\xe1\xba\xadn 2027</w:t></w:r></w:p></w:body></w:document>").unwrap();
            zw.finish().unwrap();
        }

        // 1. Test .tar.xz create + list + extract
        let tar_xz = tmp.path().join("bundle.tar.xz");
        let cancel = CancelToken::new();
        create_archive(
            &CreateOptions {
                inputs: vec![src.join("notes.txt")],
                output_path: tar_xz.clone(),
                format: ArchiveFormat::TarXz,
                level: CompressionLevel::Fast,
                zip_method: ZipMethod::Deflate,
                password: None,
                comment: None,
                delete_sources: false,
                threads: 1,
            },
            &ProgressTracker::noop("create"),
            &cancel,
        )
        .unwrap();
        let listing = list_archive(&tar_xz, None).unwrap();
        assert_eq!(listing.format, ArchiveFormat::TarXz);
        assert_eq!(listing.entry_count, 1);

        // 2. Test full-text search inside .zip containing .docx + .txt
        let zpath = tmp.path().join("hoso.zip");
        create_archive(
            &CreateOptions {
                inputs: vec![src.join("notes.txt"), docx_path],
                output_path: zpath.clone(),
                format: ArchiveFormat::Zip,
                level: CompressionLevel::Normal,
                zip_method: ZipMethod::Deflate,
                password: None,
                comment: None,
                delete_sources: false,
                threads: 2,
            },
            &ProgressTracker::noop("create"),
            &cancel,
        )
        .unwrap();
        let report = search_content_in_archives(tmp.path(), "chính luận", false).unwrap();
        assert_eq!(report.archives_scanned, 1);
        assert_eq!(report.hits.len(), 2);
        assert!(report.hits.iter().any(|h| h.doc_kind == "DOCX"));
    }

    #[test]
    fn compare_and_analyze_zip_archives() {
        let tmp = tempfile::tempdir().unwrap();
        let src_a = tmp.path().join("src_a");
        let src_b = tmp.path().join("src_b");
        fs::create_dir_all(&src_a).unwrap();
        fs::create_dir_all(&src_b).unwrap();

        fs::write(src_a.join("same.txt"), b"hello ictc").unwrap();
        fs::write(src_a.join("dup_copy.txt"), b"hello ictc").unwrap();
        fs::write(src_a.join("changed.txt"), b"version 1").unwrap();
        fs::write(src_a.join("removed.txt"), b"old file").unwrap();
        fs::write(src_a.join("invoice.pdf.exe"), b"MZ-fake").unwrap();

        fs::write(src_b.join("same.txt"), b"hello ictc").unwrap();
        fs::write(src_b.join("changed.txt"), b"version 2 updated").unwrap();
        fs::write(src_b.join("added.txt"), b"new file").unwrap();

        let zip_a = tmp.path().join("a.zip");
        let zip_b = tmp.path().join("b.zip");
        let cancel = CancelToken::new();

        create_archive(
            &CreateOptions {
                inputs: vec![
                    src_a.join("same.txt"),
                    src_a.join("dup_copy.txt"),
                    src_a.join("changed.txt"),
                    src_a.join("removed.txt"),
                    src_a.join("invoice.pdf.exe"),
                ],
                output_path: zip_a.clone(),
                format: ArchiveFormat::Zip,
                level: CompressionLevel::Normal,
                zip_method: ZipMethod::Deflate,
                password: None,
                comment: None,
                delete_sources: false,
                threads: 2,
            },
            &ProgressTracker::noop("create"),
            &cancel,
        )
        .unwrap();

        create_archive(
            &CreateOptions {
                inputs: vec![
                    src_b.join("same.txt"),
                    src_b.join("changed.txt"),
                    src_b.join("added.txt"),
                ],
                output_path: zip_b.clone(),
                format: ArchiveFormat::Zip,
                level: CompressionLevel::Normal,
                zip_method: ZipMethod::Deflate,
                password: None,
                comment: None,
                delete_sources: false,
                threads: 2,
            },
            &ProgressTracker::noop("create"),
            &cancel,
        )
        .unwrap();

        let diff = compare_archives(&zip_a, &zip_b, None, None).unwrap();
        assert_eq!(diff.identical_count, 1);
        assert_eq!(diff.modified_count, 1);
        assert_eq!(diff.added_count, 1);
        assert_eq!(diff.removed_count, 3);

        let report = analyze_archive(&zip_a, None).unwrap();
        assert_eq!(report.safety_level, "warning");
        assert_eq!(report.duplicates.len(), 1);
        assert_eq!(report.total_wasted_bytes, 10);
        assert!(report
            .security_findings
            .iter()
            .any(|f| f.kind == "double_extension"));
    }
}
