use serde::Serialize;
use std::path::PathBuf;
use std::process::Command;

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
    for line in sums_text.lines() {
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
    let ps_script = format!(
        "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); \
         $ProgressPreference='SilentlyContinue'; \
         $r=Invoke-WebRequest -Uri '{REPO_API_LATEST}' -Headers @{{'User-Agent'='ICTC-Archive';'Accept'='application/vnd.github+json'}} -UseBasicParsing -TimeoutSec 12; \
         [Console]::Out.Write($r.Content)"
    );

    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_script])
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

    let mut installer_url = None;
    let mut installer_name = None;
    let mut installer_size = None;
    if let Some(assets) = json["assets"].as_array() {
        for a in assets {
            if let Some(name) = a["name"].as_str() {
                let lower = name.to_lowercase();
                if lower.ends_with("-setup.exe") && lower.contains("windows") {
                    if let Some(url) = a["browser_download_url"].as_str() {
                        installer_url = Some(url.to_owned());
                        installer_name = Some(name.to_owned());
                        installer_size = a["size"].as_u64();
                        break;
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
    })
}

#[cfg(windows)]
fn fetch_expected_sha256(installer_url: &str, safe_name: &str) -> Option<String> {
    let base = installer_url.rsplit_once('/')?.0;
    let sums_url = format!("{base}/SHA256SUMS.txt");
    if !sums_url.starts_with(ALLOWED_DOWNLOAD_PREFIX) {
        return None;
    }
    let sums_esc = sums_url.replace('\'', "''");
    let ps_script = format!(
        "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); \
         $ProgressPreference='SilentlyContinue'; \
         try {{ $r=Invoke-WebRequest -Uri '{sums_esc}' -Headers @{{'User-Agent'='ICTC-Archive'}} -UseBasicParsing -TimeoutSec 12; [Console]::Out.Write($r.Content) }} catch {{}}"
    );
    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let content = String::from_utf8_lossy(&out.stdout);
    parse_sha256_for_file(&content, safe_name)
}

#[cfg(windows)]
pub fn download_and_launch_installer(
    installer_url: &str,
    installer_name: &str,
) -> Result<(), String> {
    if !installer_url.starts_with(ALLOWED_DOWNLOAD_PREFIX) {
        return Err("refusing to download update from untrusted URL".to_owned());
    }
    let safe_name = PathBuf::from(installer_name)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|n| n.to_lowercase().ends_with(".exe"))
        .ok_or_else(|| "invalid installer filename".to_owned())?;

    let expected_sha = fetch_expected_sha256(installer_url, &safe_name);

    let temp_path = std::env::temp_dir().join(&safe_name);
    let temp_str = temp_path.to_string_lossy().replace('\'', "''");
    let url_esc = installer_url.replace('\'', "''");

    let dl_script = format!(
        "$ProgressPreference='SilentlyContinue'; \
         Invoke-WebRequest -Uri '{url_esc}' -OutFile '{temp_str}' -Headers @{{'User-Agent'='ICTC-Archive'}} -UseBasicParsing -TimeoutSec 180"
    );
    let dl = Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &dl_script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("failed to download update: {e}"))?;

    if !dl.status.success() || !temp_path.exists() {
        let stderr = String::from_utf8_lossy(&dl.stderr);
        return Err(format!("update download failed: {}", stderr.trim()));
    }

    // Verify SHA-256 checksum when SHA256SUMS.txt is published alongside the release
    if let Some(expected) = expected_sha {
        let hash_script = format!(
            "(Get-FileHash -LiteralPath '{temp_str}' -Algorithm SHA256).Hash.ToLowerInvariant()"
        );
        let h_out = Command::new("powershell.exe")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &hash_script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("failed to verify update checksum: {e}"))?;
        let actual = String::from_utf8_lossy(&h_out.stdout).trim().to_ascii_lowercase();
        if actual != expected {
            let _ = std::fs::remove_file(&temp_path);
            return Err(format!(
                "update integrity check failed (SHA-256 mismatch: expected {expected}, got {actual})"
            ));
        }
    }

    let relaunch_exe = std::env::current_exe()
        .ok()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default()
        .replace('\'', "''");

    // Wait briefly for current process to exit, run silent installer in-place, relaunch updated app, clean up temp file.
    let helper = format!(
        "Start-Sleep -Milliseconds 900; \
         $p = Start-Process -FilePath '{temp_str}' -ArgumentList '/S' -Wait -PassThru; \
         Remove-Item -LiteralPath '{temp_str}' -Force -ErrorAction SilentlyContinue; \
         if ($p.ExitCode -eq 0 -and (Test-Path -LiteralPath '{relaunch_exe}')) {{ Start-Process -FilePath '{relaunch_exe}' }}"
    );
    Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &helper])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("failed to start updater: {e}"))?;

    Ok(())
}

#[cfg(not(windows))]
pub fn download_and_launch_installer(_url: &str, _name: &str) -> Result<(), String> {
    Err("one-click update is currently supported on Windows only".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_works() {
        assert!(is_newer("1.1.0", "1.0.0"));
        assert!(is_newer("v2.0.0", "1.9.9"));
        assert!(!is_newer("1.0.0", "1.0.0"));
        assert!(!is_newer("0.9.9", "1.0.0"));
    }

    #[test]
    fn sha256_sum_parsing_works() {
        let sample = "\
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  ICTC-Archive-v1.0.0-windows-x64-setup.exe
0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef *ICTC-Archive-v1.0.0-windows-x64.zip
";
        assert_eq!(
            parse_sha256_for_file(sample, "ICTC-Archive-v1.0.0-windows-x64-setup.exe").as_deref(),
            Some("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")
        );
        assert_eq!(
            parse_sha256_for_file(sample, "ICTC-Archive-v1.0.0-windows-x64.zip").as_deref(),
            Some("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
        );
        assert_eq!(parse_sha256_for_file(sample, "missing.exe"), None);
    }
}
