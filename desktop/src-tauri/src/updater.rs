use serde::Serialize;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Command, Stdio};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const REPO_API_LATEST: &str = "https://api.github.com/repos/huyictc-source/ICTC-Archive/releases/latest";
const ALLOWED_DOWNLOAD_PREFIX: &str = "https://github.com/huyictc-source/ICTC-Archive/";
const RELEASES_PAGE_URL: &str = "https://github.com/huyictc-source/ICTC-Archive/releases";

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

#[cfg(windows)]
pub fn check_for_update() -> Result<UpdateInfo, String> {
    let ps_script = "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); \
         [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
         $ProgressPreference='SilentlyContinue'; \
         $r=Invoke-WebRequest -Uri $env:ICTC_UPD_API -Headers @{'User-Agent'='ICTC-Archive';'Accept'='application/vnd.github+json'} -UseBasicParsing -TimeoutSec 12; \
         $txt = if ($r.Content -is [byte[]]) { [System.Text.Encoding]::UTF8.GetString($r.Content) } else { [string]$r.Content }; \
         [Console]::Out.Write($txt)";

    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", ps_script])
        .env("ICTC_UPD_API", REPO_API_LATEST)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("failed to launch update check: {e}"))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        return Err(format!("update check failed: {}", stderr.trim()));
    }

    let raw = String::from_utf8_lossy(&out.stdout);
    let trimmed = raw.trim().trim_start_matches('\u{feff}');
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

#[cfg(not(windows))]
pub fn check_for_update() -> Result<UpdateInfo, String> {
    Ok(UpdateInfo {
        current_version: current_version().to_owned(),
        latest_version: current_version().to_owned(),
        update_available: false,
        release_url: RELEASES_PAGE_URL.to_owned(),
        notes: String::new(),
        installer_url: None,
        installer_name: None,
        installer_size: None,
        published_at: None,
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
    let ps_script = "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); \
         [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
         $ProgressPreference='SilentlyContinue'; \
         $r=Invoke-WebRequest -Uri $env:ICTC_UPD_SUMS -Headers @{'User-Agent'='ICTC-Archive'} -UseBasicParsing -TimeoutSec 15; \
         $txt = if ($r.Content -is [byte[]]) { [System.Text.Encoding]::UTF8.GetString($r.Content) } else { [string]$r.Content }; \
         [Console]::Out.Write($txt)";
    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", ps_script])
        .env("ICTC_UPD_SUMS", &sums_url)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("failed to fetch SHA256SUMS.txt: {e}"))?;
    if !out.status.success() {
        return Err("could not download SHA256SUMS.txt for update verification".to_owned());
    }
    let content = String::from_utf8_lossy(&out.stdout);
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

    // Fail-closed: require a valid SHA-256 checksum before proceeding.
    let expected_sha = fetch_expected_sha256(installer_url, &safe_name)?;

    let temp_path = std::env::temp_dir().join(&safe_name);
    let temp_str = temp_path.to_string_lossy().into_owned();

    // Stream download with .NET HttpClient using env vars (zero shell-quoting injection risk)
    let dl_script = "$ErrorActionPreference='Stop'; \
         [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
         Add-Type -AssemblyName System.Net.Http; \
         $handler = New-Object System.Net.Http.HttpClientHandler; \
         $handler.AllowAutoRedirect = $true; \
         $client = New-Object System.Net.Http.HttpClient($handler); \
         $client.Timeout = [TimeSpan]::FromSeconds(300); \
         $client.DefaultRequestHeaders.UserAgent.ParseAdd('ICTC-Archive/1.4'); \
         $resp = $client.GetAsync($env:ICTC_UPD_URL, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult(); \
         $resp.EnsureSuccessStatusCode() | Out-Null; \
         $total = if ($resp.Content.Headers.ContentLength) { [int64]$resp.Content.Headers.ContentLength } else { 0 }; \
         $inStream = $resp.Content.ReadAsStreamAsync().GetAwaiter().GetResult(); \
         $outStream = [System.IO.File]::Create($env:ICTC_UPD_TMP); \
         $buf = New-Object byte[] 65536; \
         $done = [int64]0; \
         $sw = [System.Diagnostics.Stopwatch]::StartNew(); \
         $lastEmit = [int64]0; \
         try { \
           while (($n = $inStream.Read($buf, 0, $buf.Length)) -gt 0) { \
             $outStream.Write($buf, 0, $n); \
             $done += $n; \
             $ms = $sw.ElapsedMilliseconds; \
             if ($ms - $lastEmit -ge 120) { \
               $spd = if ($ms -gt 0) { ($done / 1048576.0) / ($ms / 1000.0) } else { 0.0 }; \
               [Console]::Out.WriteLine(('PROGRESS|' + $done + '|' + $total + '|' + $spd.ToString('F2', [System.Globalization.CultureInfo]::InvariantCulture))); \
               [Console]::Out.Flush(); \
               $lastEmit = $ms; \
             } \
           } \
           $ms = [Math]::Max(1, $sw.ElapsedMilliseconds); \
           $spd = ($done / 1048576.0) / ($ms / 1000.0); \
           [Console]::Out.WriteLine(('PROGRESS|' + $done + '|' + $total + '|' + $spd.ToString('F2', [System.Globalization.CultureInfo]::InvariantCulture))); \
           [Console]::Out.Flush(); \
         } finally { \
           $outStream.Dispose(); \
           $inStream.Dispose(); \
           $resp.Dispose(); \
           $client.Dispose(); \
         }";

    let mut child = Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", dl_script])
        .env("ICTC_UPD_URL", installer_url)
        .env("ICTC_UPD_TMP", &temp_str)
        .creation_flags(CREATE_NO_WINDOW)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("failed to start update download: {e}"))?;

    let mut last_done = 0u64;
    let mut last_total = 0u64;
    if let Some(stdout) = child.stdout.take() {
        let reader = BufReader::new(stdout);
        for line in reader.lines().map_while(Result::ok) {
            if let Some(rest) = line.strip_prefix("PROGRESS|") {
                let mut parts = rest.split('|');
                let done = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
                let total = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
                let speed = parts.next().and_then(|s| s.parse::<f64>().ok()).unwrap_or(0.0);
                last_done = done;
                last_total = total;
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
            }
        }
    }

    let status = child
        .wait_with_output()
        .map_err(|e| format!("failed waiting for download: {e}"))?;

    if !status.status.success() || !temp_path.exists() {
        let _ = std::fs::remove_file(&temp_path);
        let stderr = String::from_utf8_lossy(&status.stderr);
        return Err(format!("update download failed: {}", stderr.trim()));
    }

    // Strict fail-closed SHA-256 verification
    on_progress(UpdateProgressEvent {
        stage: "verifying".to_owned(),
        bytes_done: last_done,
        bytes_total: last_total.max(last_done),
        percent: 100.0,
        speed_mb_s: 0.0,
    });

    let hash_script = "(Get-FileHash -LiteralPath $env:ICTC_UPD_TMP -Algorithm SHA256).Hash.ToLowerInvariant()";
    let h_out = Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", hash_script])
        .env("ICTC_UPD_TMP", &temp_str)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("failed to verify update checksum: {e}"))?;
    let actual = String::from_utf8_lossy(&h_out.stdout).trim().to_ascii_lowercase();
    if actual != expected_sha {
        let _ = std::fs::remove_file(&temp_path);
        return Err(format!(
            "update integrity check failed (SHA-256 mismatch: expected {expected_sha}, got {actual})"
        ));
    }

    on_progress(UpdateProgressEvent {
        stage: "installing".to_owned(),
        bytes_done: last_done,
        bytes_total: last_total.max(last_done),
        percent: 100.0,
        speed_mb_s: 0.0,
    });

    // Prefer relaunching the newly installed binary in %LOCALAPPDATA%\Programs\ICTC Archive
    // so updating from a portable copy does not relaunch the old executable.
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
        assert!(is_newer("1.4.0", "1.3.2"));
        assert!(is_newer("v2.0.0", "1.9.9"));
        assert!(!is_newer("1.4.0", "1.4.0"));
        assert!(!is_newer("1.3.2", "1.4.0"));
    }

    #[test]
    fn sha256_sum_parsing_works() {
        let sample = "\
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  ICTC-Archive-v1.4.0-windows-x64-setup.exe
0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef *ICTC-Archive-v1.4.0-windows-x64.zip
";
        assert_eq!(
            parse_sha256_for_file(sample, "ICTC-Archive-v1.4.0-windows-x64-setup.exe").as_deref(),
            Some("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")
        );
        assert_eq!(
            parse_sha256_for_file(sample, "ICTC-Archive-v1.4.0-windows-x64.zip").as_deref(),
            Some("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
        );
        assert_eq!(parse_sha256_for_file(sample, "missing.exe"), None);
    }
}
