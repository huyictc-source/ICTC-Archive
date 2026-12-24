use rustyrar_core::{
    ArchiveEntry, ArchiveFormat, CancelToken, CompressionLevel, CreateOptions, ExtractOptions,
    ExtractTarget, PreviewContent, ProgressTracker, RustyRarError, ZipMethod, create_archive,
    extract_archive, list_archive, preview_entry, resolve_smart_extract_destination, test_archive,
};
use std::fs;
use std::io::Write;
use tempfile::TempDir;

fn seed_sample_tree(root: &std::path::Path) -> Vec<std::path::PathBuf> {
    let sub = root.join("project").join("src");
    fs::create_dir_all(&sub).unwrap();
    fs::write(sub.join("main.rs"), "fn main() {\n    println!(\"hello rustyrar\");\n}\n").unwrap();
    fs::write(
        root.join("project").join("config.json"),
        "{\"name\":\"rustyrar\",\"threads\":4}\n",
    )
    .unwrap();
    // Create a compressible ~128 KB payload
    let large = "RustyRAR multi-threaded compression benchmark line.\n".repeat(2500);
    fs::write(root.join("project").join("log.txt"), large).unwrap();
    vec![root.join("project")]
}

#[test]
fn zip_roundtrip_and_preview() {
    let tmp = TempDir::new().unwrap();
    let inputs = seed_sample_tree(tmp.path());
    let archive_path = tmp.path().join("bundle.zip");

    let tracker = ProgressTracker::noop("create");
    let cancel = CancelToken::new();
    let summary = create_archive(
        &CreateOptions {
            inputs,
            output_path: archive_path.clone(),
            format: ArchiveFormat::Zip,
            level: CompressionLevel::Normal,
            zip_method: ZipMethod::Deflate,
            password: None,
            comment: None,
            delete_sources: false,
            threads: 4,
        },
        &tracker,
        &cancel,
    )
    .unwrap();
    assert_eq!(summary.files_processed, 3);

    let listing = list_archive(&archive_path, None).unwrap();
    assert_eq!(listing.format, ArchiveFormat::Zip);
    assert_eq!(listing.entry_count, 3);

    let preview = preview_entry(&archive_path, "project/src/main.rs", None).unwrap();
    match preview {
        PreviewContent::Text { text, language, .. } => {
            assert_eq!(language, "rust");
            assert!(text.contains("hello rustyrar"));
        }
        other => panic!("expected text preview, got {other:?}"),
    }

    let out_dir = tmp.path().join("extracted");
    let ex_summary = extract_archive(
        &ExtractOptions {
            archive_path: archive_path.clone(),
            target: ExtractTarget::Custom(out_dir.clone()),
            password: None,
            selected_entries: vec![],
            overwrite: true,
        },
        4,
        &ProgressTracker::noop("extract"),
        &cancel,
    )
    .unwrap();
    assert_eq!(ex_summary.files_processed, 3);
    assert!(out_dir.join("project/src/main.rs").exists());

    let test_res = test_archive(&archive_path, None, &ProgressTracker::noop("test"), &cancel).unwrap();
    assert!(test_res.ok);
    assert_eq!(test_res.files_tested, 3);
}

#[test]
fn zip_aes256_password_protection() {
    let tmp = TempDir::new().unwrap();
    let inputs = seed_sample_tree(tmp.path());
    let archive_path = tmp.path().join("secret.zip");
    let cancel = CancelToken::new();

    create_archive(
        &CreateOptions {
            inputs,
            output_path: archive_path.clone(),
            format: ArchiveFormat::Zip,
            level: CompressionLevel::Fast,
            zip_method: ZipMethod::Deflate,
            password: Some("hunter2-aes256".to_owned()),
            comment: None,
            delete_sources: false,
            threads: 2,
        },
        &ProgressTracker::noop("create"),
        &cancel,
    )
    .unwrap();

    let out_bad = tmp.path().join("bad");
    let err = extract_archive(
        &ExtractOptions {
            archive_path: archive_path.clone(),
            target: ExtractTarget::Custom(out_bad),
            password: Some("wrong-pw".to_owned()),
            selected_entries: vec![],
            overwrite: true,
        },
        2,
        &ProgressTracker::noop("extract"),
        &cancel,
    )
    .unwrap_err();
    assert!(matches!(
        err,
        RustyRarError::InvalidPassword | RustyRarError::PasswordRequired
    ));

    let out_ok = tmp.path().join("ok");
    let ok = extract_archive(
        &ExtractOptions {
            archive_path,
            target: ExtractTarget::Custom(out_ok.clone()),
            password: Some("hunter2-aes256".to_owned()),
            selected_entries: vec![],
            overwrite: true,
        },
        2,
        &ProgressTracker::noop("extract"),
        &cancel,
    )
    .unwrap();
    assert_eq!(ok.files_processed, 3);
    assert!(out_ok.join("project/config.json").exists());
}

#[test]
fn sevenz_encrypted_and_targz_and_zst_roundtrips() {
    let tmp = TempDir::new().unwrap();
    let inputs = seed_sample_tree(tmp.path());
    let cancel = CancelToken::new();

    // 7z with AES-256
    let sz_path = tmp.path().join("pack.7z");
    create_archive(
        &CreateOptions {
            inputs: inputs.clone(),
            output_path: sz_path.clone(),
            format: ArchiveFormat::SevenZ,
            level: CompressionLevel::Normal,
            zip_method: ZipMethod::Deflate,
            password: Some("7z-secret".to_owned()),
            comment: None,
            delete_sources: false,
            threads: 0,
        },
        &ProgressTracker::noop("create"),
        &cancel,
    )
    .unwrap();

    let sz_out = tmp.path().join("sz_out");
    extract_archive(
        &ExtractOptions {
            archive_path: sz_path,
            target: ExtractTarget::Custom(sz_out.clone()),
            password: Some("7z-secret".to_owned()),
            selected_entries: vec![],
            overwrite: true,
        },
        0,
        &ProgressTracker::noop("extract"),
        &cancel,
    )
    .unwrap();
    assert!(sz_out.join("project/src/main.rs").exists());

    // .tar.gz
    let tgz_path = tmp.path().join("pack.tar.gz");
    create_archive(
        &CreateOptions {
            inputs,
            output_path: tgz_path.clone(),
            format: ArchiveFormat::TarGz,
            level: CompressionLevel::Maximum,
            zip_method: ZipMethod::Deflate,
            password: None,
            comment: None,
            delete_sources: false,
            threads: 0,
        },
        &ProgressTracker::noop("create"),
        &cancel,
    )
    .unwrap();
    let tgz_out = tmp.path().join("tgz_out");
    extract_archive(
        &ExtractOptions {
            archive_path: tgz_path,
            target: ExtractTarget::Custom(tgz_out.clone()),
            password: None,
            selected_entries: vec![],
            overwrite: true,
        },
        0,
        &ProgressTracker::noop("extract"),
        &cancel,
    )
    .unwrap();
    assert!(tgz_out.join("project/log.txt").exists());

    // Single-file .zst
    let single_src = tmp.path().join("single.txt");
    fs::write(&single_src, "zstd frame content".repeat(200)).unwrap();
    let zst_path = tmp.path().join("single.txt.zst");
    create_archive(
        &CreateOptions {
            inputs: vec![single_src],
            output_path: zst_path.clone(),
            format: ArchiveFormat::Zst,
            level: CompressionLevel::Fast,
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
    let zst_out = tmp.path().join("zst_out");
    extract_archive(
        &ExtractOptions {
            archive_path: zst_path,
            target: ExtractTarget::Custom(zst_out.clone()),
            password: None,
            selected_entries: vec![],
            overwrite: true,
        },
        2,
        &ProgressTracker::noop("extract"),
        &cancel,
    )
    .unwrap();
    assert!(zst_out.join("single.txt").exists());
}

#[test]
fn blocks_zip_slip_malicious_archive() {
    let tmp = TempDir::new().unwrap();
    let evil_zip = tmp.path().join("evil.zip");
    {
        let file = fs::File::create(&evil_zip).unwrap();
        let mut zw = zip::ZipWriter::new(file);
        zw.start_file("../escaped.txt", zip::write::SimpleFileOptions::default())
            .unwrap();
        zw.write_all(b"pwned").unwrap();
        zw.finish().unwrap();
    }

    let dest = tmp.path().join("sandbox");
    let cancel = CancelToken::new();
    let res = extract_archive(
        &ExtractOptions {
            archive_path: evil_zip,
            target: ExtractTarget::Custom(dest),
            password: None,
            selected_entries: vec![],
            overwrite: true,
        },
        2,
        &ProgressTracker::noop("extract"),
        &cancel,
    );

    assert!(matches!(res, Err(RustyRarError::UnsafePath { .. })));
    assert!(!tmp.path().join("escaped.txt").exists());
}

#[test]
fn cooperative_cancel_aborts_cleanly() {
    let tmp = TempDir::new().unwrap();
    let inputs = seed_sample_tree(tmp.path());
    let archive_path = tmp.path().join("cancel.zip");
    let cancel = CancelToken::new();
    cancel.cancel();

    let res = create_archive(
        &CreateOptions {
            inputs,
            output_path: archive_path,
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
    );
    assert!(matches!(res, Err(RustyRarError::Cancelled)));
}

#[test]
fn pause_resume_and_eta_snapshot_work() {
    let cancel = CancelToken::new();
    let tracker = ProgressTracker::new("extract", 2, 1024 * 1024 * 10, |_| {});
    tracker.inc_bytes(1024 * 1024 * 2);
    let snap_active = tracker.snapshot();
    assert!(!snap_active.paused);

    cancel.pause();
    tracker.set_paused(true);
    assert!(cancel.is_paused());
    assert!(tracker.snapshot().paused);

    let c2 = cancel.clone();
    let h = std::thread::spawn(move || c2.wait_if_paused());
    std::thread::sleep(std::time::Duration::from_millis(60));
    cancel.resume();
    tracker.set_paused(false);
    assert!(h.join().unwrap().is_ok());
    assert!(!tracker.snapshot().paused);
}

#[test]
fn zip_zstd_and_ultra_deflate_compatibility() {
    let tmp = TempDir::new().unwrap();
    let inputs = seed_sample_tree(tmp.path());
    let cancel = CancelToken::new();

    // Deflate + Ultra must remain Deflated (universal Windows Explorer compatibility)
    let deflate_path = tmp.path().join("ultra-deflate.zip");
    create_archive(
        &CreateOptions {
            inputs: inputs.clone(),
            output_path: deflate_path.clone(),
            format: ArchiveFormat::Zip,
            level: CompressionLevel::Ultra,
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
    let deflate_listing = list_archive(&deflate_path, None).unwrap();
    assert!(
        deflate_listing
            .entries
            .iter()
            .filter(|e| !e.is_dir)
            .all(|e| e.method.as_deref() == Some("Deflated"))
    );

    // Zstd + AES-256 roundtrip
    let zstd_path = tmp.path().join("ultra-zstd.zip");
    create_archive(
        &CreateOptions {
            inputs,
            output_path: zstd_path.clone(),
            format: ArchiveFormat::Zip,
            level: CompressionLevel::Ultra,
            zip_method: ZipMethod::Zstd,
            password: Some("ictc-zstd-pw".to_owned()),
            comment: None,
            delete_sources: false,
            threads: 2,
        },
        &ProgressTracker::noop("create"),
        &cancel,
    )
    .unwrap();
    let zstd_out = tmp.path().join("zstd_out");
    let ex = extract_archive(
        &ExtractOptions {
            archive_path: zstd_path,
            target: ExtractTarget::Custom(zstd_out.clone()),
            password: Some("ictc-zstd-pw".to_owned()),
            selected_entries: vec![],
            overwrite: true,
        },
        2,
        &ProgressTracker::noop("extract"),
        &cancel,
    )
    .unwrap();
    assert_eq!(ex.files_processed, 3);
    assert!(zstd_out.join("project/log.txt").exists());
}

#[test]
fn sevenz_ultra_roundtrip() {
    let tmp = TempDir::new().unwrap();
    let inputs = seed_sample_tree(tmp.path());
    let cancel = CancelToken::new();
    let sz_path = tmp.path().join("ultra.7z");

    create_archive(
        &CreateOptions {
            inputs,
            output_path: sz_path.clone(),
            format: ArchiveFormat::SevenZ,
            level: CompressionLevel::Ultra,
            zip_method: ZipMethod::Deflate,
            password: None,
            comment: None,
            delete_sources: false,
            threads: 0,
        },
        &ProgressTracker::noop("create"),
        &cancel,
    )
    .unwrap();

    let out = tmp.path().join("sz_ultra_out");
    extract_archive(
        &ExtractOptions {
            archive_path: sz_path,
            target: ExtractTarget::Custom(out.clone()),
            password: None,
            selected_entries: vec![],
            overwrite: true,
        },
        0,
        &ProgressTracker::noop("extract"),
        &cancel,
    )
    .unwrap();
    assert!(out.join("project/src/main.rs").exists());
}

#[test]
fn smart_extract_resolution_handles_all_root_shapes() {
    let archive = std::path::Path::new("/work/release.zip");
    let mk = |path: &str, is_dir: bool| ArchiveEntry {
        path: path.to_owned(),
        name: path.rsplit('/').next().unwrap_or(path).to_owned(),
        parent: String::new(),
        is_dir,
        size: 10,
        compressed_size: Some(5),
        ratio: Some(50.0),
        modified: None,
        encrypted: false,
        method: None,
        crc32: None,
    };

    // Single root folder -> Here (/work)
    let single_folder = vec![mk("release/a.txt", false), mk("release/sub/b.txt", false)];
    assert_eq!(
        resolve_smart_extract_destination(archive, &single_folder),
        std::path::PathBuf::from("/work")
    );

    // Single loose file -> ToFolder (/work/release)
    let single_file = vec![mk("notes.txt", false)];
    assert_eq!(
        resolve_smart_extract_destination(archive, &single_file),
        std::path::PathBuf::from("/work/release")
    );

    // Root folder + stray root file -> ToFolder (/work/release)
    let mixed = vec![mk("release/a.txt", false), mk("README.txt", false)];
    assert_eq!(
        resolve_smart_extract_destination(archive, &mixed),
        std::path::PathBuf::from("/work/release")
    );

    // Empty archive -> ToFolder (/work/release)
    assert_eq!(
        resolve_smart_extract_destination(archive, &[]),
        std::path::PathBuf::from("/work/release")
    );
}

#[test]
fn pro_tools_hash_split_join_convert_batch_and_benchmark() {
    use rustyrar_core::{
        BatchExtractOptions, ConvertOptions, batch_extract, compute_file_hashes, convert_archive,
        join_volumes, run_benchmark, split_file,
    };

    let tmp = TempDir::new().unwrap();
    let cancel = CancelToken::new();

    // 1. Hash calculation
    let sample_file = tmp.path().join("hello.bin");
    let data = b"ICTC Archive Pro test payload".repeat(8000); // ~232 KB
    fs::write(&sample_file, &data).unwrap();
    let hashes = compute_file_hashes(&sample_file).unwrap();
    assert_eq!(hashes.size, data.len() as u64);
    assert_eq!(hashes.crc32.len(), 8);
    assert_eq!(hashes.md5.len(), 32);
    assert_eq!(hashes.sha1.len(), 40);
    assert_eq!(hashes.sha256.len(), 64);

    // 2. Split & Join roundtrip
    let split_dir = tmp.path().join("split");
    let split_res = split_file(&sample_file, &split_dir, 80 * 1024).unwrap();
    assert!(split_res.parts.len() >= 3);
    let joined_path = tmp.path().join("joined.bin");
    let join_res = join_volumes(&split_res.parts[0], &joined_path).unwrap();
    assert_eq!(join_res.parts_merged, split_res.parts.len());
    assert_eq!(
        compute_file_hashes(&joined_path).unwrap().sha256,
        hashes.sha256
    );

    // 3. Convert Archive (ZIP Deflate -> 7z Ultra)
    let inputs = seed_sample_tree(tmp.path());
    let src_zip = tmp.path().join("src.zip");
    create_archive(
        &CreateOptions {
            inputs: inputs.clone(),
            output_path: src_zip.clone(),
            format: ArchiveFormat::Zip,
            level: CompressionLevel::Fast,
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

    let conv_7z = tmp.path().join("converted.7z");
    convert_archive(
        &ConvertOptions {
            source_archive: src_zip.clone(),
            output_path: conv_7z.clone(),
            target_format: ArchiveFormat::SevenZ,
            level: CompressionLevel::Normal,
            zip_method: ZipMethod::Deflate,
            source_password: None,
            target_password: None,
            threads: 2,
        },
        &ProgressTracker::noop("create"),
        &cancel,
    )
    .unwrap();
    assert!(conv_7z.exists());
    assert_eq!(list_archive(&conv_7z, None).unwrap().entry_count, 3);

    // 4. Batch Extract
    let batch_out = tmp.path().join("batch_out");
    let batch_res = batch_extract(
        &BatchExtractOptions {
            archives: vec![src_zip, conv_7z],
            target: ExtractTarget::Custom(batch_out.clone()),
            password: None,
            overwrite: true,
            threads: 2,
        },
        &ProgressTracker::noop("extract"),
        &cancel,
    )
    .unwrap();
    assert_eq!(batch_res.succeeded, 2);
    assert!(batch_res.failed.is_empty());

    // 5. Compression Benchmark
    let report = run_benchmark(2).unwrap();
    assert_eq!(report.rows.len(), 3);
    assert!(report.rows.iter().all(|r| r.compress_mb_s > 0.0 && r.decompress_mb_s > 0.0));
}

#[test]
fn v1_2_winrar_features_comment_direct_zip_edit_find_and_delete_sources() {
    use rustyrar_core::{add_to_zip, delete_from_zip, find_in_archives, set_zip_comment};

    let tmp = TempDir::new().unwrap();
    let cancel = CancelToken::new();
    let inputs = seed_sample_tree(tmp.path());
    let zip_path = tmp.path().join("editable.zip");

    // Create ZIP with comment + delete_sources=true on a disposable copy
    let disposable = tmp.path().join("disposable.txt");
    fs::write(&disposable, "delete me after archive").unwrap();
    let mut all_inputs = inputs;
    all_inputs.push(disposable.clone());

    create_archive(
        &CreateOptions {
            inputs: all_inputs,
            output_path: zip_path.clone(),
            format: ArchiveFormat::Zip,
            level: CompressionLevel::Normal,
            zip_method: ZipMethod::Deflate,
            password: None,
            comment: Some("ICTC Archive v1.2 release bundle".to_owned()),
            delete_sources: true,
            threads: 2,
        },
        &ProgressTracker::noop("create"),
        &cancel,
    )
    .unwrap();
    assert!(!disposable.exists(), "source file should be deleted after successful archive");

    let l1 = list_archive(&zip_path, None).unwrap();
    assert_eq!(l1.comment.as_deref(), Some("ICTC Archive v1.2 release bundle"));
    assert_eq!(l1.entry_count, 4);

    // Update comment without recompressing
    set_zip_comment(&zip_path, "Updated ICTC comment").unwrap();
    assert_eq!(
        list_archive(&zip_path, None).unwrap().comment.as_deref(),
        Some("Updated ICTC comment")
    );

    // Direct add to ZIP
    let extra = tmp.path().join("extra.md");
    fs::write(&extra, "# Extra file").unwrap();
    let added = add_to_zip(&zip_path, &[extra], CompressionLevel::Normal, ZipMethod::Deflate, None).unwrap();
    assert_eq!(added, 1);
    let l2 = list_archive(&zip_path, None).unwrap();
    assert_eq!(l2.entry_count, 5);
    assert_eq!(l2.comment.as_deref(), Some("Updated ICTC comment"));

    // Direct delete from ZIP
    let removed = delete_from_zip(&zip_path, &["disposable.txt".to_owned()]).unwrap();
    assert_eq!(removed, 1);
    assert_eq!(list_archive(&zip_path, None).unwrap().entry_count, 4);

    // Parallel Find in Archives with wildcard
    let search = find_in_archives(tmp.path(), "*.rs", true).unwrap();
    assert!(search.archives_scanned >= 1);
    assert!(search.hits.iter().any(|h| h.entry_name == "main.rs"));
}

#[test]
fn v1_3_smart_password_assistant_hints_and_auto_try() {
    use rustyrar_core::{
        discover_password_hints, try_password_candidates, verify_archive_password,
    };

    let tmp = TempDir::new().unwrap();
    let cancel = CancelToken::new();
    let inputs = seed_sample_tree(tmp.path());

    // Archive with password hinted in filename + ZIP comment + companion pass.txt
    let zip_path = tmp.path().join("BaoCao_pass_ictc2026.zip");
    create_archive(
        &CreateOptions {
            inputs,
            output_path: zip_path.clone(),
            format: ArchiveFormat::Zip,
            level: CompressionLevel::Fast,
            zip_method: ZipMethod::Deflate,
            password: Some("ictc2026".to_owned()),
            comment: Some("Pass giải nén: ictc2026\nThương hiệu ICTC".to_owned()),
            delete_sources: false,
            threads: 2,
        },
        &ProgressTracker::noop("create"),
        &cancel,
    )
    .unwrap();

    fs::write(tmp.path().join("pass.txt"), "Password: ictc2026\n").unwrap();

    let bundle = discover_password_hints(&zip_path).unwrap();
    assert!(bundle.archive_comment.as_deref().unwrap_or("").contains("ictc2026"));
    assert_eq!(bundle.companion_files.len(), 1);
    assert!(bundle.candidates.iter().any(|c| c.value == "ictc2026"));

    assert!(!verify_archive_password(&zip_path, "wrong-pw").unwrap());
    assert!(verify_archive_password(&zip_path, "ictc2026").unwrap());

    let res = try_password_candidates(&zip_path, &bundle.candidates).unwrap();
    assert!(res.found);
    assert_eq!(res.password.as_deref(), Some("ictc2026"));
}

#[test]
fn v1_4_audit_regressions_delete_sources_and_unicode_hints() {
    use rustyrar_core::discover_password_hints;

    let tmp = TempDir::new().unwrap();
    let cancel = CancelToken::new();

    // 1. delete_sources must NOT delete a directory that contains the output archive itself
    let folder = tmp.path().join("my_folder");
    fs::create_dir_all(&folder).unwrap();
    fs::write(folder.join("doc.txt"), "keep archive safe").unwrap();
    let archive_inside = folder.join("inside.zip");

    create_archive(
        &CreateOptions {
            inputs: vec![folder.clone()],
            output_path: archive_inside.clone(),
            format: ArchiveFormat::Zip,
            level: CompressionLevel::Fast,
            zip_method: ZipMethod::Deflate,
            password: None,
            comment: None,
            delete_sources: true,
            threads: 2,
        },
        &ProgressTracker::noop("create"),
        &cancel,
    )
    .unwrap();
    assert!(archive_inside.exists(), "output archive inside source dir must survive");

    // 2. Unicode case-length-changing characters (e.g. Turkish İ) must never panic hint extraction
    let unicode_zip = tmp.path().join("İstanbul_pass_safe99.zip");
    fs::write(&unicode_zip, b"not a zip").unwrap();
    let hints = discover_password_hints(&unicode_zip).unwrap();
    assert!(hints.candidates.iter().any(|c| c.value == "safe99"));

    // 3. Windows reserved device names with trailing space before dot must be rejected
    assert!(rustyrar_core::sanitize_extract_path(tmp.path(), "CON .txt").is_err());
}
