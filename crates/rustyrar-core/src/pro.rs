use md5::Md5;
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::time::Instant;

use crate::model::{
    ArchiveFormat, CompressionLevel, CreateOptions, ExtractOptions, ExtractTarget, OperationSummary,
    ZipMethod,
};
use crate::ops::{create_archive, extract_archive};
use crate::progress::{CancelToken, ProgressTracker};
use crate::RustyRarError;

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
