use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const REPO_API_LATEST: &str = "https://api.github.com/repos/huyictc-source/ICTC-Archive/releases/latest";
const ALLOWED_DOWNLOAD_PREFIX: &str = "https://github.com/huyictc-source/ICTC-Archive/";
const RELEASES_PAGE_URL: &str = "https://github.com/huyictc-source/ICTC-Archive/releases";
const USER_AGENT: &str = "ICTC-Archive/2.0";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_url: String,
    pub notes: String,
    pub installer_url: Option<String>,
    pub installer_name: Option<String>,
    pub installer_size: Option<u64>,
    pub published_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressEvent {
    pub stage: String,
    pub bytes_done: u64,
    pub bytes_total: u64,
    pub percent: f64,
    pub speed_mb_s: f64,
}

pub fn current_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim().trim_start_matches('v').trim_start_matches('V');
    let core = trimmed.split(['-', '+']).next()?;
    let mut parts = core.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next().unwrap_or("0").parse().ok()?;
    let patch = parts.next().unwrap_or("0").parse().ok()?;
    Some((major, minor, patch))
}

fn is_newer(latest: &str, current: &str) -> bool {
    match (parse_semver(latest), parse_semver(current)) {
        (Some(l), Some(c)) => l > c,
        _ => false,
    }
}

/// Extract the expected lowercase SHA-256 hex digest for `filename` from a `SHA256SUMS.txt` file.
pub fn parse_sha256_for_file(sums_text: &str, filename: &str) -> Option<String> {
    let target = filename.to_ascii_lowercase();
    for line in sums_text.trim_start_matches('\u{feff}').lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let hash = parts.next()?;
        let name = parts.next()?.trim_start_matches('*').trim_start_matches("./");
        if hash.len() == 64
            && hash.bytes().all(|b| b.is_ascii_hexdigit())
            && name.to_ascii_lowercase() == target
        {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

fn http_agent(timeout_secs: u64) -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(10))
        .timeout(Duration::from_secs(timeout_secs))
        .user_agent(USER_AGENT)
        .build()
}

pub fn check_for_update() -> Result<UpdateInfo, String> {
    let agent = http_agent(15);
    let resp = agent
        .get(REPO_API_LATEST)
        .set("Accept", "application/vnd.github+json")
        .call()
        .map_err(|e| format!("update check failed: {e}"))?;

    let body = resp
        .into_string()
        .map_err(|e| format!("failed reading update metadata: {e}"))?;
    let trimmed = body.trim().trim_start_matches('\u{feff}');
    let json: serde_json::Value =
        serde_json::from_str(trimmed).map_err(|e| format!("invalid release metadata: {e}"))?;

    let tag = json["tag_name"]
        .as_str()
        .ok_or_else(|| "release tag missing".to_owned())?;
    let latest_version = tag.trim_start_matches('v').trim_start_matches('V').to_owned();
    let release_url = json["html_url"]
        .as_str()
        .unwrap_or(RELEASES_PAGE_URL)
        .to_owned();
    let notes = json["body"].as_str().unwrap_or("").trim().to_owned();
    let published_at = json["published_at"].as_str().map(str::to_owned);

    let mut installer_url = None;
    let mut installer_name = None;
    let mut installer_size = None;
    if let Some(assets) = json["assets"].as_array() {
        for a in assets {
            if let Some(name) = a["name"].as_str() {
                let lower = name.to_lowercase();
                if lower.ends_with("-setup.exe") && lower.contains("windows") {
                    if let Some(url) = a["browser_download_url"].as_str() {
                        if url.starts_with(ALLOWED_DOWNLOAD_PREFIX) {
                            installer_url = Some(url.to_owned());
                            installer_name = Some(name.to_owned());
                            installer_size = a["size"].as_u64();
                            break;
                        }
                    }
                }
            }
        }
    }

    let current = current_version().to_owned();
    let update_available = is_newer(&latest_version, &current);

    Ok(UpdateInfo {
        current_version: current,
        latest_version,
        update_available,
        release_url,
        notes,
        installer_url,
        installer_name,
        installer_size,
        published_at,
    })
}

#[cfg(windows)]
fn fetch_expected_sha256(installer_url: &str, safe_name: &str) -> Result<String, String> {
    let base = installer_url
        .rsplit_once('/')
        .map(|(b, _)| b)
        .ok_or_else(|| "invalid installer URL".to_owned())?;
    let sums_url = format!("{base}/SHA256SUMS.txt");
    if !sums_url.starts_with(ALLOWED_DOWNLOAD_PREFIX) {
        return Err("refusing to fetch checksums from untrusted URL".to_owned());
    }
    let agent = http_agent(20);
    let resp = agent
        .get(&sums_url)
        .call()
        .map_err(|e| format!("could not download SHA256SUMS.txt: {e}"))?;

    // Read raw bytes so Content-Type: application/octet-stream is always decoded safely as UTF-8
    let mut raw = Vec::new();
    resp.into_reader()
        .take(64 * 1024)
        .read_to_end(&mut raw)
        .map_err(|e| format!("failed reading SHA256SUMS.txt: {e}"))?;
    let content = String::from_utf8_lossy(&raw);
    parse_sha256_for_file(&content, safe_name)
        .ok_or_else(|| format!("SHA-256 entry for {safe_name} missing in SHA256SUMS.txt"))
}

#[cfg(windows)]
pub fn download_and_launch_installer<F>(
    installer_url: &str,
    installer_name: &str,
    on_progress: F,
) -> Result<(), String>
where
    F: Fn(UpdateProgressEvent),
{
    if !installer_url.starts_with(ALLOWED_DOWNLOAD_PREFIX) {
        return Err("refusing to download update from untrusted URL".to_owned());
    }
    let safe_name = PathBuf::from(installer_name)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|n| n.to_lowercase().ends_with(".exe"))
        .ok_or_else(|| "invalid installer filename".to_owned())?;

    on_progress(UpdateProgressEvent {
        stage: "downloading".to_owned(),
        bytes_done: 0,
        bytes_total: 0,
        percent: 0.0,
        speed_mb_s: 0.0,
    });

    // Fail-closed: require a valid SHA-256 checksum before downloading installer.
    let expected_sha = fetch_expected_sha256(installer_url, &safe_name)?;

    let temp_path = std::env::temp_dir().join(&safe_name);
    let temp_str = temp_path.to_string_lossy().into_owned();

    // Pure-Rust streaming download + simultaneous SHA-256 hashing (zero PowerShell for HTTP!)
    let agent = http_agent(300);
    let resp = agent
        .get(installer_url)
        .call()
        .map_err(|e| format!("update download failed: {e}"))?;
    let total = resp
        .header("Content-Length")
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(0);

    let mut reader = resp.into_reader();
    let mut out_file =
        File::create(&temp_path).map_err(|e| format!("failed creating temp installer: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    let mut done = 0u64;
    let started = Instant::now();
    let mut last_emit = Instant::now();

    loop {
        let n = reader
            .read(&mut buf)
            .map_err(|e| format!("error downloading update: {e}"))?;
        if n == 0 {
            break;
        }
        if let Err(e) = out_file.write_all(&buf[..n]) {
            drop(out_file);
            let _ = std::fs::remove_file(&temp_path);
            return Err(format!("error writing temp installer: {e}"));
        }
        hasher.update(&buf[..n]);
        done = done.saturating_add(n as u64);

        if last_emit.elapsed() >= Duration::from_millis(120) {
            let secs = started.elapsed().as_secs_f64().max(0.001);
            let speed = (done as f64 / (1024.0 * 1024.0)) / secs;
            let percent = if total > 0 {
                ((done as f64 / total as f64) * 100.0).clamp(0.0, 100.0)
            } else {
                0.0
            };
            on_progress(UpdateProgressEvent {
                stage: "downloading".to_owned(),
                bytes_done: done,
                bytes_total: total,
                percent,
                speed_mb_s: speed,
            });
            last_emit = Instant::now();
        }
    }
    let _ = out_file.flush();
    drop(out_file);

    on_progress(UpdateProgressEvent {
        stage: "verifying".to_owned(),
        bytes_done: done,
        bytes_total: total.max(done),
        percent: 100.0,
        speed_mb_s: 0.0,
    });

    // Strict fail-closed SHA-256 verification computed in pure Rust
    let actual: String = hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    if actual != expected_sha {
        let _ = std::fs::remove_file(&temp_path);
        return Err(format!(
            "update integrity check failed (SHA-256 mismatch: expected {expected_sha}, got {actual})"
        ));
    }

    on_progress(UpdateProgressEvent {
        stage: "installing".to_owned(),
        bytes_done: done,
        bytes_total: total.max(done),
        percent: 100.0,
        speed_mb_s: 0.0,
    });

    // Prefer relaunching the newly installed binary in %LOCALAPPDATA%\Programs\ICTC Archive
    let installed_exe = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|p| p.join("Programs").join("ICTC Archive").join("ictc-archive.exe"))
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();
    let fallback_exe = std::env::current_exe()
        .ok()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();

    let helper = "Start-Sleep -Milliseconds 900; \
         $p = Start-Process -FilePath $env:ICTC_UPD_TMP -ArgumentList '/S' -Wait -PassThru; \
         Remove-Item -LiteralPath $env:ICTC_UPD_TMP -Force -ErrorAction SilentlyContinue; \
         if ($p.ExitCode -eq 0) { \
           if ($env:ICTC_UPD_INSTALLED -and (Test-Path -LiteralPath $env:ICTC_UPD_INSTALLED)) { \
             Start-Process -FilePath $env:ICTC_UPD_INSTALLED \
           } elseif ($env:ICTC_UPD_FALLBACK -and (Test-Path -LiteralPath $env:ICTC_UPD_FALLBACK)) { \
             Start-Process -FilePath $env:ICTC_UPD_FALLBACK \
           } \
         }";
    Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", helper])
        .env("ICTC_UPD_TMP", &temp_str)
        .env("ICTC_UPD_INSTALLED", &installed_exe)
        .env("ICTC_UPD_FALLBACK", &fallback_exe)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("failed to start updater: {e}"))?;

    Ok(())
}

#[cfg(not(windows))]
pub fn download_and_launch_installer<F>(
    _url: &str,
    _name: &str,
    _on_progress: F,
) -> Result<(), String>
where
    F: Fn(UpdateProgressEvent),
{
    Err("one-click update is currently supported on Windows only".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_works() {
        assert!(is_newer("2.0.0", "1.5.2"));
        assert!(is_newer("v2.0.0", "1.9.9"));
        assert!(!is_newer("2.0.0", "2.0.0"));
        assert!(!is_newer("1.5.2", "2.0.0"));
    }

    #[test]
    fn sha256_sum_parsing_handles_bom_and_star() {
        let sample = "\u{feff}e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  ICTC-Archive-v2.0.0-windows-x64-setup.exe\n\
0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef *ICTC-Archive-v2.0.0-windows-x64.zip\n";
        assert_eq!(
            parse_sha256_for_file(sample, "ICTC-Archive-v2.0.0-windows-x64-setup.exe").as_deref(),
            Some("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")
        );
        assert_eq!(
            parse_sha256_for_file(sample, "ICTC-Archive-v2.0.0-windows-x64.zip").as_deref(),
            Some("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
        );
        assert_eq!(parse_sha256_for_file(sample, "missing.exe"), None);
    }
}
