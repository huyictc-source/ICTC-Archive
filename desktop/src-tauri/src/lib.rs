mod context_menu;
mod updater;

use context_menu::ContextMenuStatus;
use updater::UpdateInfo;
use rustyrar_core::{
    ArchiveAnalysisReport, ArchiveCompareReport, ArchiveListing, ArchiveSearchReport,
    BatchExtractOptions, BatchExtractSummary, BenchmarkReport, CancelToken, CompressionLevel,
    ContentSearchReport, ConvertOptions, CreateOptions, ExtractOptions, ExtractTarget, FileHashes,
    JoinSummary, OperationSummary, PasswordCandidate, PasswordHintBundle, PasswordTryResult,
    PreviewContent, ProgressEvent, ProgressTracker, RustyRarError, SplitSummary, TestSummary,
    ZipMethod, add_to_zip, analyze_archive, batch_extract, compare_archives, compute_file_hashes,
    convert_archive, create_archive, delete_from_zip, discover_password_hints, extract_archive,
    find_in_archives, join_volumes, list_archive, preview_entry, read_personal_wordlist,
    run_benchmark, search_content_in_archives, set_zip_comment, split_file, test_archive,
    try_password_candidates,
};
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum StartupAction {
    #[serde(rename_all = "camelCase")]
    ExtractHere { archive_path: String },
    #[serde(rename_all = "camelCase")]
    ExtractToFolder { archive_path: String },
    #[serde(rename_all = "camelCase")]
    ExtractSmart { archive_path: String },
    #[serde(rename_all = "camelCase")]
    CreateZip {
        output_path: String,
        inputs: Vec<String>,
    },
}

struct ActiveJob {
    cancel: CancelToken,
    tracker: Arc<ProgressTracker>,
}

#[derive(Default)]
pub struct AppState {
    next_job_id: AtomicU64,
    active_jobs: Mutex<HashMap<u64, ActiveJob>>,
    startup_archive: Mutex<Option<PathBuf>>,
    startup_action: Mutex<Option<StartupAction>>,
    drag_staging_dirs: Mutex<Vec<tempfile::TempDir>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct JobProgressPayload {
    job_id: u64,
    progress: ProgressEvent,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct JobFinishedPayload {
    job_id: u64,
    ok: bool,
    cancelled: bool,
    summary: Option<OperationSummary>,
    test_summary: Option<TestSummary>,
    error: Option<String>,
    error_code: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskItem {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    pub size: u64,
    pub is_archive: bool,
    pub modified: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickPlace {
    pub id: String,
    pub label: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandError {
    pub code: String,
    pub message: String,
}

impl From<RustyRarError> for CommandError {
    fn from(err: RustyRarError) -> Self {
        let code = match &err {
            RustyRarError::PasswordRequired => "password_required",
            RustyRarError::InvalidPassword => "invalid_password",
            RustyRarError::UnsafePath { .. } => "zip_slip_blocked",
            RustyRarError::Cancelled => "cancelled",
            RustyRarError::AlreadyExists(_) => "already_exists",
            _ => "operation_failed",
        };
        Self {
            code: code.to_owned(),
            message: err.to_string(),
        }
    }
}

#[tauri::command]
fn get_startup_archive(state: State<'_, AppState>) -> Option<String> {
    state
        .startup_archive
        .lock()
        .ok()
        .and_then(|g| g.as_ref().map(|p| p.to_string_lossy().into_owned()))
}

#[tauri::command]
fn get_startup_action(state: State<'_, AppState>) -> Option<StartupAction> {
    state
        .startup_action
        .lock()
        .ok()
        .and_then(|g| g.clone())
}

#[tauri::command]
async fn list_archive_cmd(
    path: String,
    password: Option<String>,
) -> Result<ArchiveListing, CommandError> {
    tokio::task::spawn_blocking(move || {
        let pw = password.as_deref().filter(|s| !s.is_empty());
        list_archive(Path::new(&path), pw).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn preview_entry_cmd(
    archive_path: String,
    entry_path: String,
    password: Option<String>,
) -> Result<PreviewContent, CommandError> {
    tokio::task::spawn_blocking(move || {
        let pw = password.as_deref().filter(|s| !s.is_empty());
        preview_entry(Path::new(&archive_path), &entry_path, pw).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
fn start_extract_cmd(
    app: AppHandle,
    state: State<'_, AppState>,
    options: ExtractOptions,
    threads: Option<usize>,
) -> Result<u64, CommandError> {
    let job_id = state.next_job_id.fetch_add(1, Ordering::SeqCst) + 1;
    let cancel = CancelToken::new();
    let app_ev = app.clone();
    let tracker = Arc::new(ProgressTracker::new("extract", 0, 0, move |progress| {
        let _ = app_ev.emit(
            "rustyrar://progress",
            JobProgressPayload { job_id, progress },
        );
    }));
    if let Ok(mut jobs) = state.active_jobs.lock() {
        jobs.insert(
            job_id,
            ActiveJob {
                cancel: cancel.clone(),
                tracker: Arc::clone(&tracker),
            },
        );
    }

    let worker_threads = threads.unwrap_or(0);
    let app_clone = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let result = extract_archive(&options, worker_threads, &tracker, &cancel);
        finish_job(&app_clone, job_id, result.map(|s| (Some(s), None)));
    });

    Ok(job_id)
}

#[tauri::command]
fn start_create_cmd(
    app: AppHandle,
    state: State<'_, AppState>,
    options: CreateOptions,
) -> Result<u64, CommandError> {
    let job_id = state.next_job_id.fetch_add(1, Ordering::SeqCst) + 1;
    let cancel = CancelToken::new();
    let app_ev = app.clone();
    let tracker = Arc::new(ProgressTracker::new("create", 0, 0, move |progress| {
        let _ = app_ev.emit(
            "rustyrar://progress",
            JobProgressPayload { job_id, progress },
        );
    }));
    if let Ok(mut jobs) = state.active_jobs.lock() {
        jobs.insert(
            job_id,
            ActiveJob {
                cancel: cancel.clone(),
                tracker: Arc::clone(&tracker),
            },
        );
    }

    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = create_archive(&options, &tracker, &cancel);
        finish_job(&app_clone, job_id, result.map(|s| (Some(s), None)));
    });

    Ok(job_id)
}

#[tauri::command]
fn start_test_cmd(
    app: AppHandle,
    state: State<'_, AppState>,
    archive_path: String,
    password: Option<String>,
) -> Result<u64, CommandError> {
    let job_id = state.next_job_id.fetch_add(1, Ordering::SeqCst) + 1;
    let cancel = CancelToken::new();
    let app_ev = app.clone();
    let tracker = Arc::new(ProgressTracker::new("test", 0, 0, move |progress| {
        let _ = app_ev.emit(
            "rustyrar://progress",
            JobProgressPayload { job_id, progress },
        );
    }));
    if let Ok(mut jobs) = state.active_jobs.lock() {
        jobs.insert(
            job_id,
            ActiveJob {
                cancel: cancel.clone(),
                tracker: Arc::clone(&tracker),
            },
        );
    }

    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = test_archive(
            Path::new(&archive_path),
            password.as_deref(),
            &tracker,
            &cancel,
        );
        finish_job(&app_clone, job_id, result.map(|t| (None, Some(t))));
    });

    Ok(job_id)
}

fn finish_job(
    app: &AppHandle,
    job_id: u64,
    result: Result<(Option<OperationSummary>, Option<TestSummary>), RustyRarError>,
) {
    let state: State<'_, AppState> = app.state();
    if let Ok(mut jobs) = state.active_jobs.lock() {
        jobs.remove(&job_id);
    }

    let payload = match result {
        Ok((summary, test_summary)) => JobFinishedPayload {
            job_id,
            ok: true,
            cancelled: false,
            summary,
            test_summary,
            error: None,
            error_code: None,
        },
        Err(RustyRarError::Cancelled) => JobFinishedPayload {
            job_id,
            ok: false,
            cancelled: true,
            summary: None,
            test_summary: None,
            error: Some("Operation cancelled.".to_owned()),
            error_code: Some("cancelled".to_owned()),
        },
        Err(err) => {
            let cmd_err = CommandError::from(err);
            JobFinishedPayload {
                job_id,
                ok: false,
                cancelled: false,
                summary: None,
                test_summary: None,
                error: Some(cmd_err.message),
                error_code: Some(cmd_err.code),
            }
        }
    };

    let _ = app.emit("rustyrar://job-done", payload);
}

#[tauri::command]
fn cancel_job_cmd(state: State<'_, AppState>, job_id: u64) -> bool {
    if let Ok(jobs) = state.active_jobs.lock() {
        if let Some(job) = jobs.get(&job_id) {
            job.cancel.cancel();
            return true;
        }
    }
    false
}

#[tauri::command]
fn set_job_paused_cmd(state: State<'_, AppState>, job_id: u64, paused: bool) -> bool {
    if let Ok(jobs) = state.active_jobs.lock() {
        if let Some(job) = jobs.get(&job_id) {
            job.cancel.set_paused(paused);
            job.tracker.set_paused(paused);
            return true;
        }
    }
    false
}

/// Extract selected entries into a safe temporary directory for native drag-out to Explorer.
#[tauri::command]
async fn prepare_drag_out_cmd(
    app: AppHandle,
    archive_path: String,
    entries: Vec<String>,
    password: Option<String>,
) -> Result<Vec<String>, CommandError> {
    if entries.is_empty() {
        return Err(CommandError {
            code: "invalid_input".to_owned(),
            message: "select at least one entry to drag out".to_owned(),
        });
    }

    tokio::task::spawn_blocking(move || {
        let staging = tempfile::Builder::new()
            .prefix("rustyrar-drag-")
            .tempdir()
            .map_err(|e| CommandError {
                code: "io_error".to_owned(),
                message: e.to_string(),
            })?;

        let opts = ExtractOptions {
            archive_path: PathBuf::from(&archive_path),
            target: ExtractTarget::Custom(staging.path().to_path_buf()),
            password,
            selected_entries: entries.clone(),
            overwrite: true,
        };
        let tracker = ProgressTracker::noop("drag-extract");
        let cancel = CancelToken::new();
        extract_archive(&opts, 0, &tracker, &cancel).map_err(CommandError::from)?;

        let mut out_paths = Vec::new();
        for entry in entries {
            let trimmed = entry.trim_end_matches('/');
            let disk = staging.path().join(trimmed.replace('/', std::path::MAIN_SEPARATOR_STR));
            if disk.exists() {
                out_paths.push(disk.to_string_lossy().into_owned());
            }
        }

        if let Ok(mut dirs) = app.state::<AppState>().drag_staging_dirs.lock() {
            // Keep at most 12 recent staging buffers alive so OS paste/drop & directly opened files stay readable
            if dirs.len() >= 12 {
                dirs.remove(0);
            }
            dirs.push(staging);
        }

        Ok(out_paths)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

/// Transparently extract a single archive entry to a temp folder and open it with the OS default app.
#[tauri::command]
async fn open_entry_directly_cmd(
    app: AppHandle,
    archive_path: String,
    entry_path: String,
    password: Option<String>,
) -> Result<String, CommandError> {
    let trimmed = entry_path.trim().trim_end_matches('/').to_owned();
    if trimmed.is_empty() {
        return Err(CommandError {
            code: "invalid_input".to_owned(),
            message: "entry path is empty".to_owned(),
        });
    }

    tokio::task::spawn_blocking(move || {
        let staging = tempfile::Builder::new()
            .prefix("ictc-open-")
            .tempdir()
            .map_err(|e| CommandError {
                code: "io_error".to_owned(),
                message: e.to_string(),
            })?;

        let opts = ExtractOptions {
            archive_path: PathBuf::from(&archive_path),
            target: ExtractTarget::Custom(staging.path().to_path_buf()),
            password,
            selected_entries: vec![entry_path.clone()],
            overwrite: true,
        };
        let tracker = ProgressTracker::noop("open-entry");
        let cancel = CancelToken::new();
        extract_archive(&opts, 0, &tracker, &cancel).map_err(CommandError::from)?;

        let mut disk = staging
            .path()
            .join(trimmed.replace('/', std::path::MAIN_SEPARATOR_STR));

        // Fallback: if the extractor normalized/flattened the filename, locate the extracted file in staging
        if !disk.exists() {
            let target_name = Path::new(&trimmed)
                .file_name()
                .map(|n| n.to_string_lossy().to_ascii_lowercase());
            let mut stack = vec![staging.path().to_path_buf()];
            while let Some(dir) = stack.pop() {
                if let Ok(rd) = fs::read_dir(&dir) {
                    for ent in rd.flatten() {
                        let p = ent.path();
                        if p.is_dir() {
                            stack.push(p);
                        } else if p.is_file() {
                            if target_name.as_deref()
                                == p.file_name()
                                    .map(|n| n.to_string_lossy().to_ascii_lowercase())
                                    .as_deref()
                            {
                                disk = p;
                                break;
                            }
                        }
                    }
                }
            }
        }

        if !disk.exists() || !disk.is_file() {
            return Err(CommandError {
                code: "entry_not_found".to_owned(),
                message: format!("could not locate extracted file for '{entry_path}'"),
            });
        }

        let disk_str = disk.to_string_lossy().into_owned();

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            std::process::Command::new("powershell.exe")
                .args([
                    "-NoProfile",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    "Start-Process -LiteralPath $env:ICTC_OPEN_FILE",
                ])
                .env("ICTC_OPEN_FILE", &disk_str)
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| CommandError {
                    code: "io_error".to_owned(),
                    message: format!("failed to launch default application: {e}"),
                })?;
        }
        #[cfg(target_os = "macos")]
        {
            std::process::Command::new("open")
                .arg(&disk)
                .spawn()
                .map_err(|e| CommandError {
                    code: "io_error".to_owned(),
                    message: format!("failed to open file: {e}"),
                })?;
        }
        #[cfg(all(unix, not(target_os = "macos")))]
        {
            std::process::Command::new("xdg-open")
                .arg(&disk)
                .spawn()
                .map_err(|e| CommandError {
                    code: "io_error".to_owned(),
                    message: format!("failed to open file: {e}"),
                })?;
        }

        if let Ok(mut dirs) = app.state::<AppState>().drag_staging_dirs.lock() {
            if dirs.len() >= 12 {
                dirs.remove(0);
            }
            dirs.push(staging);
        }

        // Auto-Repack Watcher: for editable .zip archives, watch the opened temp file for saves
        if archive_path.to_ascii_lowercase().ends_with(".zip") {
            if let Ok(meta) = fs::metadata(&disk) {
                let initial_mtime = meta.modified().ok();
                let initial_len = meta.len();
                let watch_disk = disk.clone();
                let watch_archive = archive_path.clone();
                let watch_entry = entry_path.clone();
                let watch_name = disk
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_else(|| entry_path.clone());
                let app_ev = app.clone();

                std::thread::spawn(move || {
                    let mut last_mtime = initial_mtime;
                    let mut last_len = initial_len;
                    // Poll every 2s for up to 30 minutes (900 ticks)
                    for _ in 0..900 {
                        std::thread::sleep(std::time::Duration::from_secs(2));
                        let Ok(m) = fs::metadata(&watch_disk) else {
                            break;
                        };
                        let cur_mtime = m.modified().ok();
                        let cur_len = m.len();
                        if cur_mtime != last_mtime || cur_len != last_len {
                            last_mtime = cur_mtime;
                            last_len = cur_len;
                            let _ = app_ev.emit(
                                "ictc://opened-file-modified",
                                serde_json::json!({
                                    "archivePath": watch_archive,
                                    "entryPath": watch_entry,
                                    "tempPath": watch_disk.to_string_lossy().into_owned(),
                                    "fileName": watch_name,
                                }),
                            );
                        }
                    }
                });
            }
        }

        Ok(disk_str)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
fn get_quick_places_cmd() -> Vec<QuickPlace> {
    let mut places = Vec::new();
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from);
    if let Some(h) = home {
        if h.exists() {
            places.push(QuickPlace {
                id: "home".to_owned(),
                label: "Home".to_owned(),
                path: h.to_string_lossy().into_owned(),
            });
        }
        for (id, label, sub) in [
            ("desktop", "Desktop", "Desktop"),
            ("downloads", "Downloads", "Downloads"),
            ("documents", "Documents", "Documents"),
        ] {
            let p = h.join(sub);
            if p.exists() {
                places.push(QuickPlace {
                    id: id.to_owned(),
                    label: label.to_owned(),
                    path: p.to_string_lossy().into_owned(),
                });
            }
        }
    }
    places
}

#[tauri::command]
async fn list_disk_directory_cmd(path: String) -> Result<Vec<DiskItem>, CommandError> {
    tokio::task::spawn_blocking(move || {
        let dir = PathBuf::from(&path);
        let mut items = Vec::new();
        let read_dir = fs::read_dir(&dir).map_err(RustyRarError::from)?;
        for entry in read_dir.flatten() {
            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            let p = entry.path();
            let name = entry.file_name().to_string_lossy().into_owned();
            let is_dir = meta.is_dir();
            let is_archive = !is_dir && rustyrar_core::detect_by_extension(&p).is_ok();
            // Show only folders and supported archive formats in the disk browser.
            if !is_dir && !is_archive {
                continue;
            }
            let modified = meta.modified().ok().and_then(|t| {
                t.duration_since(std::time::UNIX_EPOCH)
                    .ok()
                    .and_then(|d| {
                        rustyrar_core::formats::format_unix_timestamp(d.as_secs())
                    })
            });
            items.push(DiskItem {
                path: p.to_string_lossy().into_owned(),
                name,
                is_dir,
                size: if is_dir { 0 } else { meta.len() },
                is_archive,
                modified,
            });
        }
        items.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
        Ok(items)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
fn get_context_menu_status_cmd() -> ContextMenuStatus {
    context_menu::status()
}

#[tauri::command]
fn set_context_menu_enabled_cmd(enabled: bool) -> Result<ContextMenuStatus, String> {
    context_menu::set_enabled(enabled)
}

#[tauri::command]
fn get_app_version_cmd() -> String {
    updater::current_version().to_owned()
}

#[tauri::command]
async fn check_for_update_cmd() -> Result<UpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(updater::check_for_update)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn install_update_cmd(
    app: AppHandle,
    installer_url: String,
    installer_name: String,
) -> Result<(), String> {
    let app_ev = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        updater::download_and_launch_installer(&installer_url, &installer_name, |ev| {
            let _ = app_ev.emit("ictc://update-progress", ev);
        })
    })
    .await
    .map_err(|e| e.to_string())??;

    // Exit cleanly so the silent installer can replace the binaries in-place.
    app.exit(0);
    Ok(())
}

#[tauri::command]
async fn compute_file_hashes_cmd(path: String) -> Result<FileHashes, CommandError> {
    tokio::task::spawn_blocking(move || {
        compute_file_hashes(Path::new(&path)).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn split_file_cmd(
    source: String,
    output_dir: String,
    part_size_bytes: u64,
) -> Result<SplitSummary, CommandError> {
    tokio::task::spawn_blocking(move || {
        split_file(Path::new(&source), Path::new(&output_dir), part_size_bytes)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn join_volumes_cmd(
    first_part: String,
    output_path: String,
) -> Result<JoinSummary, CommandError> {
    tokio::task::spawn_blocking(move || {
        join_volumes(Path::new(&first_part), Path::new(&output_path)).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
fn start_convert_cmd(
    app: AppHandle,
    state: State<'_, AppState>,
    options: ConvertOptions,
) -> Result<u64, CommandError> {
    let job_id = state.next_job_id.fetch_add(1, Ordering::SeqCst) + 1;
    let cancel = CancelToken::new();
    let app_ev = app.clone();
    let tracker = Arc::new(ProgressTracker::new("create", 0, 0, move |progress| {
        let _ = app_ev.emit(
            "rustyrar://progress",
            JobProgressPayload { job_id, progress },
        );
    }));
    if let Ok(mut jobs) = state.active_jobs.lock() {
        jobs.insert(
            job_id,
            ActiveJob {
                cancel: cancel.clone(),
                tracker: Arc::clone(&tracker),
            },
        );
    }

    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = convert_archive(&options, &tracker, &cancel);
        finish_job(&app_clone, job_id, result.map(|s| (Some(s), None)));
    });

    Ok(job_id)
}

#[tauri::command]
async fn batch_extract_cmd(
    options: BatchExtractOptions,
) -> Result<BatchExtractSummary, CommandError> {
    tokio::task::spawn_blocking(move || {
        let cancel = CancelToken::new();
        let tracker = ProgressTracker::noop("extract");
        batch_extract(&options, &tracker, &cancel).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn run_benchmark_cmd(threads: Option<usize>) -> Result<BenchmarkReport, CommandError> {
    tokio::task::spawn_blocking(move || {
        run_benchmark(threads.unwrap_or(0)).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn set_zip_comment_cmd(archive_path: String, comment: String) -> Result<(), CommandError> {
    tokio::task::spawn_blocking(move || {
        set_zip_comment(Path::new(&archive_path), &comment).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn add_to_zip_cmd(
    archive_path: String,
    inputs: Vec<String>,
    level: Option<CompressionLevel>,
    zip_method: Option<ZipMethod>,
    password: Option<String>,
) -> Result<u64, CommandError> {
    tokio::task::spawn_blocking(move || {
        let paths: Vec<PathBuf> = inputs.into_iter().map(PathBuf::from).collect();
        add_to_zip(
            Path::new(&archive_path),
            &paths,
            level.unwrap_or_default(),
            zip_method.unwrap_or_default(),
            password.as_deref(),
        )
        .map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn delete_from_zip_cmd(
    archive_path: String,
    entry_paths: Vec<String>,
) -> Result<u64, CommandError> {
    tokio::task::spawn_blocking(move || {
        delete_from_zip(Path::new(&archive_path), &entry_paths).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn find_in_archives_cmd(
    folder: String,
    query: String,
    recursive: bool,
) -> Result<ArchiveSearchReport, CommandError> {
    tokio::task::spawn_blocking(move || {
        find_in_archives(Path::new(&folder), &query, recursive).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn discover_password_hints_cmd(archive_path: String) -> Result<PasswordHintBundle, CommandError> {
    tokio::task::spawn_blocking(move || {
        discover_password_hints(Path::new(&archive_path)).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn try_password_candidates_cmd(
    archive_path: String,
    candidates: Vec<PasswordCandidate>,
) -> Result<PasswordTryResult, CommandError> {
    tokio::task::spawn_blocking(move || {
        try_password_candidates(Path::new(&archive_path), &candidates).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn try_personal_wordlist_cmd(
    archive_path: String,
    wordlist_path: String,
) -> Result<PasswordTryResult, CommandError> {
    tokio::task::spawn_blocking(move || {
        let candidates = read_personal_wordlist(Path::new(&wordlist_path))
            .map_err(CommandError::from)?;
        try_password_candidates(Path::new(&archive_path), &candidates).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn compare_archives_cmd(
    left_path: String,
    right_path: String,
    left_password: Option<String>,
    right_password: Option<String>,
) -> Result<ArchiveCompareReport, CommandError> {
    tokio::task::spawn_blocking(move || {
        compare_archives(
            Path::new(&left_path),
            Path::new(&right_path),
            left_password.as_deref(),
            right_password.as_deref(),
        )
        .map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn analyze_archive_cmd(
    archive_path: String,
    password: Option<String>,
) -> Result<ArchiveAnalysisReport, CommandError> {
    tokio::task::spawn_blocking(move || {
        analyze_archive(Path::new(&archive_path), password.as_deref()).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

#[tauri::command]
async fn search_content_in_archives_cmd(
    folder: String,
    query: String,
    recursive: bool,
) -> Result<ContentSearchReport, CommandError> {
    tokio::task::spawn_blocking(move || {
        search_content_in_archives(Path::new(&folder), &query, recursive).map_err(CommandError::from)
    })
    .await
    .map_err(|e| CommandError {
        code: "join_error".to_owned(),
        message: e.to_string(),
    })?
}

fn cleanup_stale_temp_dirs() {
    let tmp = std::env::temp_dir();
    let max_age = std::time::Duration::from_secs(24 * 3600);
    let Ok(rd) = fs::read_dir(&tmp) else {
        return;
    };
    for ent in rd.flatten() {
        let name = ent.file_name().to_string_lossy().into_owned();
        if !name.starts_with("ictc-open-") && !name.starts_with("rustyrar-drag-") {
            continue;
        }
        let path = ent.path();
        if !path.is_dir() {
            continue;
        }
        if let Ok(meta) = ent.metadata() {
            if let Ok(modified) = meta.modified() {
                if modified.elapsed().map(|d| d > max_age).unwrap_or(false) {
                    let _ = fs::remove_dir_all(&path);
                }
            }
        }
    }
}

#[tauri::command]
fn set_window_mode_cmd(app: AppHandle, compact: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "main window not found".to_owned())?;
    if compact {
        let _ = win.set_min_size(Some(tauri::LogicalSize::new(420.0, 290.0)));
        let _ = win.set_size(tauri::LogicalSize::new(468.0, 356.0));
    } else {
        let _ = win.set_min_size(Some(tauri::LogicalSize::new(900.0, 580.0)));
        let _ = win.set_size(tauri::LogicalSize::new(1240.0, 800.0));
    }
    let _ = win.center();
    Ok(())
}

#[tauri::command]
fn open_folder_cmd(path: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("failed to open folder: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        Err("not supported on this OS".to_owned())
    }
}

#[tauri::command]
fn is_archive_file_cmd(path: String) -> bool {
    rustyrar_core::detect_format(Path::new(&path)).is_ok()
}

#[cfg(windows)]
fn configure_webview2_fallback() {
    if std::env::var_os("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER").is_some() {
        return;
    }
    let system_dir = PathBuf::from(r"C:\Program Files (x86)\Microsoft\EdgeWebView\Application");
    if has_webview2_exe(&system_dir) {
        return;
    }
    if let Some(local_app) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        let user_wv = local_app.join("Microsoft").join("EdgeWebView").join("Application");
        if has_webview2_exe(&user_wv) {
            return;
        }
        let portable_wv = local_app.join("Programs").join("rustyrar-webview2");
        if portable_wv.join("msedgewebview2.exe").exists() {
            // SAFETY: executed once at process startup before Tauri spawns worker threads.
            unsafe {
                std::env::set_var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", &portable_wv);
            }
            return;
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let beside = dir.join("webview2");
            if beside.join("msedgewebview2.exe").exists() {
                unsafe {
                    std::env::set_var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", &beside);
                }
            }
        }
    }
}

#[cfg(windows)]
fn has_webview2_exe(app_root: &Path) -> bool {
    let Ok(entries) = fs::read_dir(app_root) else {
        return false;
    };
    entries
        .flatten()
        .any(|e| e.path().join("msedgewebview2.exe").exists())
}

#[cfg(windows)]
fn show_startup_error(msg: &str) {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn MessageBoxW(hwnd: *mut core::ffi::c_void, text: *const u16, caption: *const u16, utype: u32) -> i32;
    }

    let wide_text: Vec<u16> = OsStr::new(msg).encode_wide().chain(Some(0)).collect();
    let wide_cap: Vec<u16> = OsStr::new("ICTC Archive Startup Error")
        .encode_wide()
        .chain(Some(0))
        .collect();
    unsafe {
        MessageBoxW(
            core::ptr::null_mut(),
            wide_text.as_ptr(),
            wide_cap.as_ptr(),
            0x10,
        );
    }
}

#[cfg(windows)]
fn install_panic_hook() {
    std::panic::set_hook(Box::new(|info| {
        let bt = std::backtrace::Backtrace::force_capture();
        let report = format!("ICTC Archive panic: {info}\n\nBacktrace:\n{bt}\n");
        if let Some(local_app) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
            let log_dir = local_app.join("ICTC Archive");
            let _ = fs::create_dir_all(&log_dir);
            let _ = fs::write(log_dir.join("crash.log"), &report);
        }
        let short = format!(
            "ICTC Archive encountered an unexpected error:\n\n{info}\n\nDetails were saved to %LOCALAPPDATA%\\ICTC Archive\\crash.log"
        );
        show_startup_error(&short);
    }));
}

pub fn run(startup_archive: Option<PathBuf>) {
    run_with_action(startup_archive, None);
}

pub fn run_with_action(
    startup_archive: Option<PathBuf>,
    startup_action: Option<StartupAction>,
) {
    #[cfg(windows)]
    {
        install_panic_hook();
        configure_webview2_fallback();
    }

    let start_compact = startup_action.is_some();
    let state = AppState {
        startup_archive: Mutex::new(startup_archive),
        startup_action: Mutex::new(startup_action),
        ..Default::default()
    };

    if let Err(err) = tauri::Builder::default()
        .manage(state)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_drag::init())
        .setup(move |app| {
            std::thread::spawn(cleanup_stale_temp_dirs);
            if start_compact {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.set_min_size(Some(tauri::LogicalSize::new(420.0, 290.0)));
                    let _ = win.set_size(tauri::LogicalSize::new(468.0, 356.0));
                    let _ = win.center();
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_startup_archive,
            get_startup_action,
            list_archive_cmd,
            preview_entry_cmd,
            start_extract_cmd,
            start_create_cmd,
            start_test_cmd,
            cancel_job_cmd,
            set_job_paused_cmd,
            prepare_drag_out_cmd,
            open_entry_directly_cmd,
            get_quick_places_cmd,
            list_disk_directory_cmd,
            get_context_menu_status_cmd,
            set_context_menu_enabled_cmd,
            get_app_version_cmd,
            check_for_update_cmd,
            install_update_cmd,
            set_window_mode_cmd,
            open_folder_cmd,
            is_archive_file_cmd,
            compute_file_hashes_cmd,
            split_file_cmd,
            join_volumes_cmd,
            start_convert_cmd,
            batch_extract_cmd,
            run_benchmark_cmd,
            set_zip_comment_cmd,
            add_to_zip_cmd,
            delete_from_zip_cmd,
            find_in_archives_cmd,
            discover_password_hints_cmd,
            try_password_candidates_cmd,
            try_personal_wordlist_cmd,
            compare_archives_cmd,
            analyze_archive_cmd,
            search_content_in_archives_cmd,
        ])
        .run(tauri::generate_context!())
    {
        let msg = format!(
            "ICTC Archive could not start the desktop interface:\n\n{err}\n\nEnsure Microsoft Edge WebView2 Runtime is installed."
        );
        #[cfg(windows)]
        show_startup_error(&msg);
        #[cfg(not(windows))]
        eprintln!("{msg}");
    }
}
