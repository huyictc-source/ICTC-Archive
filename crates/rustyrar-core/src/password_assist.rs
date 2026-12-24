use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};

use crate::detect::{archive_folder_stem, detect_format};
use crate::model::ArchiveFormat;
use crate::RustyRarError;

const MAX_COMPANION_FILE_BYTES: u64 = 64 * 1024;
const MAX_PREVIEW_CHARS: usize = 4096;

/// A single password candidate discovered from archive context or saved vault.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasswordCandidate {
    pub value: String,
    /// Origin kind: "filename" | "comment" | "companion" | "vault" | "wordlist"
    pub source: String,
    /// Human-readable source label (e.g. "pass.txt", "ZIP Comment", filename).
    pub source_label: String,
}

/// Companion text file found alongside the archive (e.g. `pass.txt`, `<archive>.txt`, `readme.txt`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionFileHint {
    pub path: PathBuf,
    pub name: String,
    pub size: u64,
    pub preview: String,
}

/// Full smart hint bundle gathered for an encrypted archive.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasswordHintBundle {
    pub archive_path: PathBuf,
    pub archive_comment: Option<String>,
    pub companion_files: Vec<CompanionFileHint>,
    pub candidates: Vec<PasswordCandidate>,
}

/// Result of attempting a list of candidate passwords against an encrypted archive.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasswordTryResult {
    pub found: bool,
    pub password: Option<String>,
    pub source: Option<String>,
    pub source_label: Option<String>,
    pub tested_count: usize,
}

fn push_candidate(
    list: &mut Vec<PasswordCandidate>,
    seen: &mut HashSet<String>,
    raw: &str,
    source: &str,
    source_label: &str,
) {
    let cleaned = raw
        .trim()
        .trim_matches(|c: char| matches!(c, '"' | '\'' | '`' | '[' | ']' | '(' | ')' | '{' | '}' | ',' | ';'));
    if cleaned.is_empty() || cleaned.len() > 128 {
        return;
    }
    if seen.insert(cleaned.to_owned()) {
        list.push(PasswordCandidate {
            value: cleaned.to_owned(),
            source: source.to_owned(),
            source_label: source_label.to_owned(),
        });
    }
}

/// Find `needle_lower` case-insensitively inside `haystack` (respecting word boundary before
/// the keyword) and return the remainder slice of `haystack` safely without byte-offset panics.
fn slice_after_keyword_ci<'a>(haystack: &'a str, needle_lower: &str) -> Option<&'a str> {
    let needle_chars: Vec<char> = needle_lower.chars().collect();
    if needle_chars.is_empty() {
        return None;
    }
    let char_indices: Vec<(usize, char)> = haystack.char_indices().collect();
    if char_indices.len() < needle_chars.len() {
        return None;
    }
    'outer: for start in 0..=(char_indices.len() - needle_chars.len()) {
        // Require a non-alphanumeric boundary before the keyword to avoid matching "bypass"/"keyboard"
        if start > 0 && char_indices[start - 1].1.is_alphanumeric() {
            continue;
        }
        for (j, &nc) in needle_chars.iter().enumerate() {
            let hc = char_indices[start + j].1;
            let mut lower_iter = hc.to_lowercase();
            if lower_iter.next() != Some(nc) || lower_iter.next().is_some() {
                continue 'outer;
            }
        }
        let end_idx = start + needle_chars.len();
        let byte_pos = if end_idx < char_indices.len() {
            char_indices[end_idx].0
        } else {
            haystack.len()
        };
        return Some(&haystack[byte_pos..]);
    }
    None
}

/// Extract password hints from lines of text (ZIP comment or companion `.txt` file).
fn extract_candidates_from_text(
    text: &str,
    source: &str,
    source_label: &str,
    out: &mut Vec<PasswordCandidate>,
    seen: &mut HashSet<String>,
) {
    let keywords = [
        "password",
        "pass giai nen",
        "pass giải nén",
        "mat khau",
        "mật khẩu",
        "matkhau",
        "pass",
        "pwd",
        "pw",
        "mk",
    ];

    let non_empty_lines: Vec<&str> = text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();

    // If a companion file like `pass.txt` has 1-3 short lines, each line itself is a strong candidate.
    if source == "companion" && non_empty_lines.len() <= 3 {
        for line in &non_empty_lines {
            if !line.contains(' ') && line.len() <= 64 {
                push_candidate(out, seen, line, source, source_label);
            }
        }
    }

    for line in non_empty_lines {
        for kw in &keywords {
            if let Some(after) = slice_after_keyword_ci(line, kw) {
                let trimmed = after
                    .trim_start_matches(|c: char| matches!(c, ' ' | '\t' | ':' | '=' | '-' | '_' | '→' | '>'))
                    .trim();
                if trimmed.is_empty() {
                    continue;
                }
                if let Some(first_tok) = trimmed.split_whitespace().next() {
                    push_candidate(out, seen, first_tok, source, source_label);
                }
                if trimmed.len() <= 48 && trimmed.contains(' ') {
                    push_candidate(out, seen, trimmed, source, source_label);
                }
                break;
            }
        }
    }
}

/// Extract password hints embedded in an archive filename (e.g. `Docs_pass_123456.zip`, `App[pw-ictc].rar`).
fn extract_candidates_from_filename(
    archive_path: &Path,
    out: &mut Vec<PasswordCandidate>,
    seen: &mut HashSet<String>,
) {
    let stem = archive_folder_stem(archive_path);
    let fname = archive_path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| stem.clone());

    let markers = ["password", "matkhau", "pass", "pwd", "pw", "mk"];

    for marker in markers {
        if let Some(after) = slice_after_keyword_ci(&stem, marker) {
            let cleaned = after.trim_start_matches(|c: char| {
                matches!(c, '_' | '-' | ' ' | '=' | ':' | '(' | '[')
            });
            if cleaned.is_empty() {
                continue;
            }
            let token: String = cleaned
                .chars()
                .take_while(|c| !matches!(c, ' ' | ')' | ']' | '}' | ',' | ';'))
                .collect();
            push_candidate(out, seen, &token, "filename", &fname);
            if let Some(first_seg) = token.split(['_', '-']).next() {
                push_candidate(out, seen, first_seg, "filename", &fname);
            }
        }
    }

    // Check bracketed/parenthesized hints like `file[123456].zip`
    for (open_ch, close_ch) in [('[', ']'), ('(', ')')] {
        let mut rest = stem.as_str();
        while let Some(s) = rest.find(open_ch) {
            let inner_start = &rest[s + 1..];
            if let Some(e) = inner_start.find(close_ch) {
                let inside = inner_start[..e].trim();
                if !inside.is_empty() && inside.len() <= 40 {
                    // If inside has `pass 123` extract `123`, otherwise try the whole bracket text
                    let before_len = out.len();
                    extract_candidates_from_text(inside, "filename", &fname, out, seen);
                    if out.len() == before_len && !inside.contains(' ') {
                        push_candidate(out, seen, inside, "filename", &fname);
                    }
                }
                rest = &inner_start[e + 1..];
            } else {
                break;
            }
        }
    }
}

fn is_companion_text_file(path: &Path, archive_stem_lower: &str) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    let ext_lower = ext.to_ascii_lowercase();
    if !matches!(ext_lower.as_str(), "txt" | "md" | "nfo") {
        return false;
    }
    let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
        return false;
    };
    let stem_lower = stem.to_ascii_lowercase();
    if stem_lower == archive_stem_lower || stem_lower.starts_with(archive_stem_lower) {
        return true;
    }
    let exact_names = [
        "pass",
        "password",
        "passwords",
        "matkhau",
        "mat_khau",
        "mat-khau",
        "mk",
        "readme",
        "huongdan",
        "huong_dan",
        "huong-dan",
    ];
    exact_names
        .iter()
        .any(|k| stem_lower == *k || stem_lower.starts_with(&format!("{k}_")) || stem_lower.starts_with(&format!("{k}-")))
}

/// Inspect filename, ZIP comment, and companion `.txt` files beside the archive for password hints.
pub fn discover_password_hints(archive_path: &Path) -> Result<PasswordHintBundle, RustyRarError> {
    let mut candidates = Vec::new();
    let mut seen = HashSet::new();
    let mut companion_files = Vec::new();
    let mut archive_comment = None;

    // 1. Filename hints
    extract_candidates_from_filename(archive_path, &mut candidates, &mut seen);

    // 2. ZIP comment (readable even when entries are encrypted)
    if let Ok(ArchiveFormat::Zip) = detect_format(archive_path) {
        if let Ok(file) = File::open(archive_path) {
            if let Ok(archive) = zip::ZipArchive::new(BufReader::new(file)) {
                let raw_comment = String::from_utf8_lossy(archive.comment()).trim().to_owned();
                if !raw_comment.is_empty() {
                    extract_candidates_from_text(
                        &raw_comment,
                        "comment",
                        "ZIP Comment",
                        &mut candidates,
                        &mut seen,
                    );
                    archive_comment = Some(raw_comment);
                }
            }
        }
    }

    // 3. Companion text files in the same directory (<= 64 KB)
    if let Some(parent) = archive_path.parent().filter(|p| p.is_dir()) {
        let stem_lower = archive_folder_stem(archive_path).to_ascii_lowercase();
        if let Ok(entries) = fs::read_dir(parent) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_file() || p == archive_path {
                    continue;
                }
                if !is_companion_text_file(&p, &stem_lower) {
                    continue;
                }
                let Ok(meta) = entry.metadata() else {
                    continue;
                };
                if meta.len() == 0 || meta.len() > MAX_COMPANION_FILE_BYTES {
                    continue;
                }
                if let Ok(bytes) = fs::read(&p) {
                    let content = String::from_utf8_lossy(&bytes).into_owned();
                    let name = p
                        .file_name()
                        .map(|n| n.to_string_lossy().into_owned())
                        .unwrap_or_default();
                    extract_candidates_from_text(
                        &content,
                        "companion",
                        &name,
                        &mut candidates,
                        &mut seen,
                    );
                    let preview: String = content.chars().take(MAX_PREVIEW_CHARS).collect();
                    companion_files.push(CompanionFileHint {
                        path: p,
                        name,
                        size: meta.len(),
                        preview,
                    });
                }
            }
        }
    }

    companion_files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    Ok(PasswordHintBundle {
        archive_path: archive_path.to_path_buf(),
        archive_comment,
        companion_files,
        candidates,
    })
}

/// Fast in-memory password verification without writing any extracted files to disk.
pub fn verify_archive_password(archive_path: &Path, password: &str) -> Result<bool, RustyRarError> {
    let format = detect_format(archive_path)?;
    match format {
        ArchiveFormat::Zip => {
            let mut archive = zip::ZipArchive::new(BufReader::new(File::open(archive_path)?))?;
            // Prefer the smallest encrypted file entry and read it completely to EOF so
            // AES-256 HMAC / ZipCrypto CRC32 is strictly validated with zero false positives.
            let mut encrypted_indices: Vec<(usize, u64)> = Vec::new();
            for i in 0..archive.len() {
                match archive.by_index(i) {
                    Ok(e) => {
                        if !e.is_dir() && e.encrypted() {
                            encrypted_indices.push((i, e.size()));
                        }
                    }
                    Err(zip::result::ZipError::UnsupportedArchive(_)) => {
                        encrypted_indices.push((i, 0));
                    }
                    Err(_) => {}
                }
            }
            if encrypted_indices.is_empty() {
                return Ok(true);
            }
            encrypted_indices.sort_by_key(|&(_, sz)| sz);
            for (idx, _) in encrypted_indices {
                match archive.by_index_decrypt(idx, password.as_bytes()) {
                    Ok(mut entry) => {
                        if entry.is_dir() {
                            continue;
                        }
                        return Ok(std::io::copy(&mut entry, &mut std::io::sink()).is_ok());
                    }
                    Err(_) => return Ok(false),
                }
            }
            Ok(false)
        }
        ArchiveFormat::SevenZ => {
            let pw = sevenz_rust::Password::from(password);
            let Ok(mut reader) = sevenz_rust::SevenZReader::open(archive_path, pw) else {
                return Ok(false);
            };
            let mut verified = false;
            let res = reader.for_each_entries(|entry, r| {
                if entry.is_directory() {
                    return Ok(true);
                }
                let mut buf = [0u8; 4096];
                r.read(&mut buf)?;
                verified = true;
                // Stop after verifying the first file
                Ok(false)
            });
            Ok(res.is_ok() && verified)
        }
        ArchiveFormat::Rar => {
            let Ok(mut open) = unrar::Archive::with_password(archive_path, password).open_for_processing() else {
                return Ok(false);
            };
            while let Ok(Some(header)) = open.read_header() {
                if header.entry().is_directory() {
                    match header.skip() {
                        Ok(next) => open = next,
                        Err(_) => return Ok(false),
                    }
                    continue;
                }
                return match header.read() {
                    Ok((_bytes, _next)) => Ok(true),
                    Err(_) => Ok(false),
                };
            }
            Ok(true)
        }
        _ => Ok(true),
    }
}

/// Try an ordered list of user/context password candidates until one unlocks the archive.
pub fn try_password_candidates(
    archive_path: &Path,
    candidates: &[PasswordCandidate],
) -> Result<PasswordTryResult, RustyRarError> {
    let mut tested = 0usize;
    let mut seen = HashSet::new();
    for cand in candidates {
        if cand.value.is_empty() || !seen.insert(cand.value.as_str()) {
            continue;
        }
        tested += 1;
        if verify_archive_password(archive_path, &cand.value)? {
            return Ok(PasswordTryResult {
                found: true,
                password: Some(cand.value.clone()),
                source: Some(cand.source.clone()),
                source_label: Some(cand.source_label.clone()),
                tested_count: tested,
            });
        }
    }
    Ok(PasswordTryResult {
        found: false,
        password: None,
        source: None,
        source_label: None,
        tested_count: tested,
    })
}

/// Read a user-supplied personal password list (`.txt`, one password per line, capped at 5,000 lines).
pub fn read_personal_wordlist(path: &Path) -> Result<Vec<PasswordCandidate>, RustyRarError> {
    if !path.is_file() {
        return Err(RustyRarError::InvalidInput(format!(
            "wordlist file not found: {}",
            path.display()
        )));
    }
    let meta = fs::metadata(path)?;
    if meta.len() > 2 * 1024 * 1024 {
        return Err(RustyRarError::InvalidInput(
            "personal wordlist file must be under 2 MB".to_owned(),
        ));
    }
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "wordlist.txt".to_owned());
    let text = String::from_utf8_lossy(&fs::read(path)?).into_owned();
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for line in text.lines().take(5000) {
        let trimmed = line.trim();
        if !trimmed.is_empty() && seen.insert(trimmed.to_owned()) {
            out.push(PasswordCandidate {
                value: trimmed.to_owned(),
                source: "wordlist".to_owned(),
                source_label: name.clone(),
            });
        }
    }
    Ok(out)
}
