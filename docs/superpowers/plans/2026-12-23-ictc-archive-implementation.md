# ICTC Archive Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build, brand, package, and publish **ICTC Archive v1.0.0** — a 100% free, modern flat-UI, bilingual (Vietnamese/English) Windows archive manager with upgraded Rust compression/extraction performance, GitHub auto-updater, NSIS installer, and automated GitHub Releases on `huyictc-source/ICTC-Archive`.

**Architecture:** Retains the Rust workspace (`crates/rustyrar-core`, `crates/rustyrar-cli`, `desktop/src-tauri`) with renamed output binaries (`ictc-archive.exe`, `ictc-archive-cli.exe`) to avoid disruptive internal crate renames while completely rebranding all user-facing surfaces, icons, NSIS installer, HKCU Explorer context menu, and GitHub updater. The React 19 + Tailwind v4 frontend receives a Flat Design token overhaul (`ui-ux-pro-max`, ICTC Cobalt Blue `#2563EB`), bilingual i18n (`vi` default / `en`), and a KPI archive summary strip. Local verification covers TypeScript/Vite builds and icon generation; GitHub Actions (`windows-latest`) runs `cargo test --workspace`, compiles Windows binaries + NSIS installer, and publishes `v1.0.0`.

**Tech Stack:** Rust (Edition 2024, `zip`, `sevenz-rust`, `zstd`, `flate2`, `tar`, `unrar`, `rayon`, `clap`), Tauri v2, React 19, TypeScript 5.8, Tailwind CSS v4, Radix UI, Lucide Icons, NSIS 3.x, GitHub Actions, GitHub CLI (`gh`).

**Spec:** [2026-12-23-ictc-archive-design.md](file:///d:/Du_an/ICTC_RAR/docs/superpowers/specs/2026-12-23-ictc-archive-design.md)

## Global Constraints

- Brand name: `ICTC Archive`, version: `1.0.0`, Tauri identifier: `vn.ictc.archive`, repository: `https://github.com/huyictc-source/ICTC-Archive` (Public).
- Binaries: `ictc-archive.exe` (Desktop GUI) and `ictc-archive-cli.exe` (CLI); Installer: `ICTC-Archive-v1.0.0-windows-x64-setup.exe`; Portable: `ICTC-Archive-v1.0.0-windows-x64.zip`.
- UI Style: Flat Design (`ui-ux-pro-max`), ICTC Cobalt Blue `#2563EB` (Light) / `#60A5FA` (Dark/Soft Slate), zero heavy drop shadows or decorative gradients, WCAG AA >= 4.5:1 contrast, mandatory `tabular-nums` for sizes/ratios/speeds/ETA, `prefers-reduced-motion` respected.
- Languages: Bilingual Vietnamese (`vi`, default) and English (`en`), persisted in `localStorage` (`ictc.archive.lang`).
- Compatibility: `ZipMethod::Deflate` remains the default ZIP method; selecting `CompressionLevel::Ultra` MUST NEVER silently switch `Deflate` to `Zstd`. CLI `extract` without flags keeps `ToFolder` default; `--smart` opts into `ExtractTarget::Smart`.
- License: MIT, preserving upstream attribution to RustyRAR (`Sujalx77/Rustyrar`).
- Local environment: Node.js + Python + `gh` are available locally; Rust (`cargo`) and NSIS (`makensis`) run in GitHub Actions (`windows-latest`).

## Review Focus

1. **Smart Extract on edge-case archives:** Empty archives, archives with a single top-level file (not a folder), or archives with a single root folder plus an extra stray root file (e.g. `foo/a.txt` + `README.txt`) must resolve to `ToFolder` — only when *all* entries share one top-level directory segment (e.g. `foo/...`) should Smart Extract resolve to `Here`.
2. **ZIP-Zstd backward compatibility & roundtrip:** Creating a `.zip` with `ZipMethod::Deflate` + `CompressionLevel::Ultra` must keep `CompressionMethod::Deflated`, while `ZipMethod::Zstd` must compress with `CompressionMethod::Zstd` and extract cleanly via `extract_zip` (including with AES-256 password).
3. **7z LZMA2 preset safety:** `sevenz_fmt::create_7z` must apply real `Lzma2Options::from_level(level.sevenz_level())` without panicking for all 5 levels (`Store`, `Fast`, `Normal`, `Maximum`, `Ultra`) and roundtrip cleanly.
4. **Updater SHA-256 verification fallback & security:** `updater.rs` must refuse any download URL outside `https://github.com/huyictc-source/ICTC-Archive/`, verify SHA-256 when `SHA256SUMS.txt` is present in release assets (aborting on mismatch), and still succeed gracefully if `SHA256SUMS.txt` is absent.
5. **Bilingual i18n completeness & RTL/overflow safety:** Switching between `vi` and `en` must update all visible toolbar/dialog/sidebar/status labels without missing keys, clipped buttons, or broken layout at `minWidth: 900px`.

---

### Task 1: Core Compression & Extraction Engine Upgrades (`rustyrar-core` & `rustyrar-cli`)

**Files:**
- Modify: `crates/rustyrar-core/src/model.rs`
- Modify: `crates/rustyrar-core/src/lib.rs`
- Modify: `crates/rustyrar-core/src/ops.rs`
- Modify: `crates/rustyrar-core/src/formats/zip_fmt.rs`
- Modify: `crates/rustyrar-core/src/formats/sevenz_fmt.rs`
- Modify: `crates/rustyrar-core/tests/archive_roundtrip.rs`
- Modify: `crates/rustyrar-cli/src/main.rs`

**Interfaces:**
- Produces in `rustyrar_core`:
  - `CompressionLevel::{Store, Fast, Normal, Maximum, Ultra}` with `gzip_level() -> u32` (`0,1,6,7,9`), `zip_level() -> i64` (`0,1,6,7,9`), `zstd_level() -> i32` (`1,3,7,16,19`), `sevenz_level() -> u32` (`0,1,5,7,9`).
  - `ZipMethod::{Deflate, Zstd}` (default `Deflate`, `#[serde(rename_all = "snake_case")]`), added as `#[serde(default)] pub zip_method: ZipMethod` on `CreateOptions`.
  - `ExtractTarget::{Here, ToFolder, Smart, Custom(PathBuf)}`.
  - `pub fn resolve_smart_extract_destination(archive_path: &Path, entries: &[ArchiveEntry]) -> PathBuf`.

- [ ] **Step 1: Add `Ultra`, `ZipMethod`, and `ExtractTarget::Smart` to `crates/rustyrar-core/src/model.rs` and re-export `ZipMethod` in `lib.rs`**
  - Update `CompressionLevel` enum and its four level-mapping methods to exact spec values (`Maximum` -> 7/7/16/7, `Ultra` -> 9/9/19/9).
  - Add `ZipMethod` (`Deflate` default, `Zstd`) and `#[serde(default)] pub zip_method: ZipMethod` to `CreateOptions`.
  - Add `ExtractTarget::Smart`.

- [ ] **Step 2: Implement `resolve_smart_extract_destination` in `crates/rustyrar-core/src/ops.rs`**
  - Inspect normalized entry paths: collect distinct first path segments; if there is exactly 1 distinct first segment AND at least one entry has a `/` or `is_dir == true` (so a single top-level file without a folder still extracts into a subfolder), return `parent` (`Here`), else return `parent.join(archive_folder_stem(archive_path))` (`ToFolder`).
  - In `extract_archive`, when `opts.target == ExtractTarget::Smart`, call `list_archive` (using `pw`) to resolve the destination before dispatching to format extractors. Pass `opts.zip_method` to `zip_fmt::create_zip`.

- [ ] **Step 3: Upgrade `crates/rustyrar-core/src/formats/sevenz_fmt.rs` to apply real LZMA2 presets**
  - Replace the ignored `let _preset = level.sevenz_level(); SevenZMethodConfiguration::new(SevenZMethod::LZMA2)` with `SevenZMethodConfiguration::new(SevenZMethod::LZMA2).with_options(sevenz_rust::MethodOptions::LZMA2(sevenz_rust::lzma::LZMA2Options::with_preset(level.sevenz_level())))` (verify exact `sevenz-rust 0.6.1` API signature against docs/crate).

- [ ] **Step 4: Upgrade `crates/rustyrar-core/src/formats/zip_fmt.rs` for `ZipMethod::Zstd` and LPT work-stealing extraction**
  - Add `zip_method: ZipMethod` parameter to `create_zip`. Use `CompressionMethod::Zstd` with `level.zstd_level() as i64` when `ZipMethod::Zstd` (and `level != Store`), and `CompressionMethod::Deflated` with `level.zip_level()` when `ZipMethod::Deflate`.
  - In `extract_zip`, collect `(usize, u64)` `(index, uncompressed_size)` pairs, sort descending by size (LPT scheduling), and extract via `file_indices.par_iter().try_for_each_init(|| init_local_archive_and_buf, |state, &(idx, _)| ...)` so each Rayon thread opens `ZipArchive` once and steals work dynamically.

- [ ] **Step 5: Update `crates/rustyrar-cli/src/main.rs` for `--smart`, `--zip-method`, and `--level ultra`**
  - Add `Ultra` to CLI level enum, `--zip-method <deflate|zstd>` (default `deflate`) on `create`, and `--smart` flag on `extract` (keeping `ToFolder` default when no target flag is passed).

- [ ] **Step 6: Add unit & roundtrip tests in `crates/rustyrar-core/tests/archive_roundtrip.rs`**
  - `test_zip_zstd_and_ultra_deflate_compatibility`: verify `ZipMethod::Deflate` + `Ultra` keeps `Deflated`, and `ZipMethod::Zstd` + AES-256 roundtrips cleanly.
  - `test_sevenz_ultra_roundtrip`: verify `CompressionLevel::Ultra` creates and extracts `.7z`.
  - `test_smart_extract_resolution`: pin all 4 Review Focus cases (single root folder -> `Here`, single top-level file -> `ToFolder`, root folder + stray file -> `ToFolder`, empty -> `ToFolder`).

- [ ] **Step 7: Commit Task 1**
  - `git add crates/ && git commit -m "feat(core): add Ultra compression, ZIP-Zstd, 7z LZMA2 presets, LPT extraction, and Smart Extract"`

---

### Task 2: ICTC Brand Identity, Flat Design System (`ui-ux-pro-max`) & App Icons

**Files:**
- Create: `design-system/ictc-archive/MASTER.md` (via `ui-ux-pro-max --persist`)
- Create: `design-system/ictc-archive/tokens.css`
- Create: `design-system/ictc-archive/tokens.json`
- Modify: `docs/brand-guidelines.md`
- Create: `desktop/public/ictc-logo.svg`
- Create: `scripts/generate-icons.py`
- Modify: `desktop/public/icon.png`, `desktop/src-tauri/icons/32x32.png`, `desktop/src-tauri/icons/128x128.png`, `desktop/src-tauri/icons/icon.ico`
- Modify: `desktop/src/styles/globals.css`, `desktop/index.html`

**Interfaces:**
- Produces CSS custom properties in `design-system/ictc-archive/tokens.css` (preserving `--rr-*` aliases or migrating cleanly so every Tailwind/component token resolves to ICTC Flat Design values: `#2563EB` Light / `#60A5FA` Dark, `#D97706` Amber accent, flat hairline borders, zero heavy shadows).

- [ ] **Step 1: Persist `ui-ux-pro-max` design system for `ICTC Archive`**
  - Run: `python "C:\Users\nguye\.gemini\config\plugins\ui-ux-pro-max\skills\ui-ux-pro-max\scripts\search.py" "desktop file archive utility modern flat clean" --design-system --persist --tokens css --density 7 -p "ICTC Archive" --output-dir "d:\Du_an\ICTC_RAR"`
  - Merge the generated palette with the 3-theme Flat Design token architecture (`light`, `dark`, `gray` Soft Slate) in `design-system/ictc-archive/tokens.css`, replacing heavy drop shadows with flat `1px` crisp borders.

- [ ] **Step 2: Update `docs/brand-guidelines.md` for ICTC Archive**
  - Document ICTC Cobalt Blue (`#2563EB` / `#60A5FA`), Amber Archive Accent (`#D97706` / `#F59E0B`), Slate Neutral surfaces, Flat Design rules, typography (`tabular-nums`), and Vietnamese/English voice guidelines.

- [ ] **Step 3: Design Flat SVG Logo & Generate Windows/Tauri Icons**
  - Create `desktop/public/ictc-logo.svg` (clean flat geometric archive-folder + zipper-bar monogram in `#2563EB` and `#FFFFFF` with crisp `#F59E0B` latch accent).
  - Run `scripts/generate-icons.py` (Python + Pillow, fallback pure-Python PNG/ICO generator if Pillow is missing) to produce crisp `32x32.png`, `128x128.png`, `desktop/public/icon.png` (256x256), and multi-size `icon.ico` (16/32/48/64/128/256).

- [ ] **Step 4: Wire `globals.css` and `desktop/index.html` to ICTC tokens**
  - Point `desktop/src/styles/globals.css` to `../../../design-system/ictc-archive/tokens.css`.
  - Update `desktop/index.html` title to `ICTC Archive` and favicon to `/icon.png`.

- [ ] **Step 5: Commit Task 2**
  - `git add design-system/ docs/brand-guidelines.md desktop/public/ desktop/src-tauri/icons/ desktop/src/styles/globals.css desktop/index.html scripts/generate-icons.py && git commit -m "feat(brand): establish ICTC Archive flat design system and brand icons"`

---

### Task 3: Bilingual i18n (`Tiếng Việt / English`) & Flat UI Component Upgrade

**Files:**
- Create: `desktop/src/lib/i18n.ts`
- Create: `desktop/src/components/ArchiveStatsStrip.tsx`
- Modify: `desktop/src/types/archive.ts`
- Modify: `desktop/src/lib/tauri.ts`
- Modify: `desktop/src/components/TitleBar.tsx`
- Modify: `desktop/src/components/Toolbar.tsx`
- Modify: `desktop/src/components/Sidebar.tsx`
- Modify: `desktop/src/components/ArchiveTable.tsx`
- Modify: `desktop/src/components/PreviewPane.tsx`
- Modify: `desktop/src/components/OperationCenter.tsx`
- Modify: `desktop/src/components/Dialogs.tsx`
- Modify: `desktop/src/App.tsx`

**Interfaces:**
- Consumes: Task 1 Rust types (`CompressionLevel` incl. `"ultra"`, `ZipMethod`: `"deflate" | "zstd"`, `ExtractTarget` incl. `{ mode: "smart" }`) and Task 2 ICTC tokens.
- Produces: `Language = "vi" | "en"`, `I18nProvider`, `useI18n() -> { lang, setLang, t }` in `desktop/src/lib/i18n.ts`.

- [ ] **Step 1: Create `desktop/src/lib/i18n.ts` with complete `vi` (default) & `en` dictionaries**
  - Cover all TitleBar, Toolbar, Sidebar, ArchiveTable, ArchiveStatsStrip, PreviewPane, OperationCenter, Dialogs, Settings, Update notifications, and error messages. Persist in `localStorage` under `"ictc.archive.lang"`.

- [ ] **Step 2: Update `desktop/src/types/archive.ts` and `desktop/src/lib/tauri.ts`**
  - Add `"ultra"` to `CompressionLevel`, `ZipMethod = "deflate" | "zstd"`, `zipMethod?: ZipMethod` to `CreateOptions`, `{ mode: "smart" }` to `ExtractTarget`, and `extractSmart` to `StartupAction`.
  - Keep Tauri event channel names aligned with `desktop/src-tauri/src/lib.rs`.

- [ ] **Step 3: Create `desktop/src/components/ArchiveStatsStrip.tsx`**
  - Flat KPI strip displayed when an archive is open: Format & Encryption badge, Entry/Folder count, Uncompressed → Compressed size (`tabular-nums`), and Savings % with a flat horizontal progress bar.

- [ ] **Step 4: Upgrade UI components to ICTC Flat Design + Bilingual i18n**
  - `TitleBar.tsx`: Display ICTC SVG logo + `ICTC Archive`, flat update badge, quick VI/EN language pill toggle, Settings button, window controls.
  - `Toolbar.tsx`: Primary flat CTA **Giải nén thông minh** (`Smart Extract`) + **Giải nén tới…** (`Extract to…`), **Tạo tệp nén** (`New archive`), **Kiểm tra** (`Test`), **Xem trước** (`Preview`); clean 1px flat borders, `cursor-pointer`, visible keyboard focus rings.
  - `Dialogs.tsx`: Add `Ultra` compression option, `ZIP Method` selector (`Deflate — Tương thích chuẩn` vs `Zstd — Nén sâu & siêu nhanh`, shown only when format is `zip`), `Smart Extract` option in `ExtractDialog` (default), Language selector (`Tiếng Việt` / `English`) and ICTC Archive About/Free/MIT info in `SettingsDialog`.
  - `Sidebar.tsx`, `ArchiveTable.tsx`, `PreviewPane.tsx`, `OperationCenter.tsx`, `App.tsx`: Wire `useI18n()`, flat styling, `ArchiveStatsStrip`, and `Smart Extract` action + startup handler.

- [ ] **Step 5: Verify TypeScript & Vite production build locally**
  - Run: `cd desktop; npm install; npm run build`
  - Expected: `tsc` exits 0 with zero type errors and `vite build` succeeds cleanly.

- [ ] **Step 6: Commit Task 3**
  - `git add desktop/ && git commit -m "feat(ui): upgrade to ICTC Archive flat UI with bilingual VI/EN and KPI strip"`

---

### Task 4: Tauri Backend Rebrand, Auto-Updater & Windows Packaging

**Files:**
- Modify: `Cargo.toml`
- Modify: `crates/rustyrar-cli/Cargo.toml`
- Modify: `desktop/src-tauri/Cargo.toml`
- Modify: `desktop/src-tauri/tauri.conf.json`
- Modify: `desktop/package.json`
- Modify: `desktop/src-tauri/src/updater.rs`
- Modify: `desktop/src-tauri/src/context_menu.rs`
- Modify: `desktop/src-tauri/src/lib.rs`
- Modify: `scripts/installer.nsi`
- Modify: `scripts/install-context-menu.ps1`
- Modify: `scripts/uninstall-context-menu.ps1`

**Interfaces:**
- Consumes: Task 1 `ExtractTarget::Smart`, Task 2 icons, Task 3 `StartupAction::ExtractSmart`.
- Produces: Windows binaries `ictc-archive.exe` & `ictc-archive-cli.exe`, NSIS script producing `ICTC-Archive-v${APP_VERSION}-windows-x64-setup.exe`, and `updater.rs` pointing to `huyictc-source/ICTC-Archive`.

- [ ] **Step 1: Update workspace & package metadata to `ICTC Archive v1.0.0`**
  - `Cargo.toml`: `version = "1.0.0"`, `authors = ["ICTC"]`, `repository = "https://github.com/huyictc-source/ICTC-Archive"`.
  - `crates/rustyrar-cli/Cargo.toml`: `[[bin]] name = "ictc-archive-cli"`.
  - `desktop/src-tauri/Cargo.toml`: add `[[bin]] name = "ictc-archive" path = "src/main.rs"`.
  - `desktop/src-tauri/tauri.conf.json`: `productName: "ICTC Archive"`, `version: "1.0.0"`, `identifier: "vn.ictc.archive"`, `window.title: "ICTC Archive"`, `publisher: "ICTC"`.
  - `desktop/package.json`: `name: "ictc-archive-desktop"`, `version: "1.0.0"`, `author: "ICTC"`.

- [ ] **Step 2: Upgrade `desktop/src-tauri/src/updater.rs`**
  - Update `REPO_API_LATEST` to `https://api.github.com/repos/huyictc-source/ICTC-Archive/releases/latest` and `ALLOWED_DOWNLOAD_PREFIX` to `https://github.com/huyictc-source/ICTC-Archive/`.
  - Capture optional `SHA256SUMS.txt` asset URL from the release JSON into `UpdateInfo` (or look up during download) and verify `Get-FileHash -Algorithm SHA256` in PowerShell before executing the downloaded installer when `SHA256SUMS.txt` is present; abort with clear error on mismatch.
  - Add unit tests for `is_newer` and SHA-256 line parsing.

- [ ] **Step 3: Update `context_menu.rs`, `lib.rs`, and `scripts/*` for `ICTC Archive`**
  - Rename HKCU registry keys to `ICTCArchive.Open`, `ICTCArchive.ExtractSmart`, `ICTCArchive.ExtractHere`, `ICTCArchive.ExtractFolder`, `ICTCArchive.Compress`, and `Applications\ictc-archive.exe`.
  - Add `extract-smart` CLI launch argument handling in `lib.rs` -> `StartupAction::ExtractSmart { archive_path }`.
  - Update `scripts/installer.nsi`, `scripts/install-context-menu.ps1`, and `scripts/uninstall-context-menu.ps1` to install `ictc-archive.exe` + `ictc-archive-cli.exe` into `$LOCALAPPDATA\Programs\ICTC Archive`, output `ICTC-Archive-v${APP_VERSION}-windows-x64-setup.exe`, and clean up on uninstall.

- [ ] **Step 4: Commit Task 4**
  - `git add Cargo.toml crates/ desktop/ scripts/ && git commit -m "feat(packaging): rebrand binaries, NSIS installer, context menu, and GitHub auto-updater to ICTC Archive"`

---

### Task 5: GitHub Actions CI/CD, Professional `README.md`, GitHub Repo & `v1.0.0` Release

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/release.yml`
- Modify: `README.md`

- [ ] **Step 1: Create `.github/workflows/ci.yml`**
  - Runs on `push` (`main`) and `pull_request` on `windows-latest`:
    1. Setup Node.js 22 + Rust stable (`dtolnay/rust-toolchain@stable`) + cargo cache.
    2. `cd desktop && npm ci && npm run build`.
    3. `cargo test --workspace`.

- [ ] **Step 2: Create `.github/workflows/release.yml`**
  - Runs on `push` tags `v*` and `workflow_dispatch` on `windows-latest` with `permissions: contents: write`:
    1. Build frontend (`cd desktop && npm ci && npm run build`).
    2. Run `cargo test --workspace`.
    3. Build release binaries (`cargo build --release -p rustyrar-cli -p rustyrar-desktop`).
    4. Install/use NSIS (`choco install nsis -y` or preinstalled `makensis`) to compile `scripts\installer.nsi` with `/DAPP_VERSION=$VER /DOUT_FILE=..\dist-release\ICTC-Archive-v$VER-windows-x64-setup.exe`.
    5. Create portable bundle `dist-release\ICTC-Archive-v$VER-windows-x64.zip` containing `ictc-archive.exe`, `ictc-archive-cli.exe`, `README.md`, and `scripts\*.ps1`.
    6. Copy standalone `ictc-archive.exe` & `ictc-archive-cli.exe`, generate `SHA256SUMS.txt`, and publish GitHub Release via `softprops/action-gh-release@v2` with auto-generated release notes.

- [ ] **Step 3: Write professional `README.md` for ICTC Archive**
  - Include centered ICTC logo, badges (Release, Downloads, Windows 10/11, Rust + Tauri v2, Free & Open Source MIT), direct download table pointing to `huyictc-source/ICTC-Archive/releases/latest`, feature highlights (Flat UI, Bilingual VI/EN, Ultra & ZIP-Zstd compression, LPT multi-threaded extraction, Smart Extract, AES-256, Zip-Slip protection, Auto-Update, 100% Free), supported format matrix, CLI usage (`ictc-archive-cli.exe`), workspace architecture, build instructions, privacy guarantee, and MIT License + RustyRAR upstream acknowledgement.

- [ ] **Step 4: Commit, create GitHub repo `huyictc-source/ICTC-Archive`, push `main` & `v1.0.0`, and verify CI + Release**
  - Commit workflow & README changes.
  - Run `gh repo create huyictc-source/ICTC-Archive --public --description "ICTC Archive — Free, fast, modern flat-UI archive manager for Windows (ZIP, 7Z, RAR, TAR, ZSTD)"` and set `origin` remote to `https://github.com/huyictc-source/ICTC-Archive.git`.
  - Push `main` and watch CI run (`gh run list` / `gh run watch`) to confirm `cargo test --workspace` and `npm run build` pass on Windows.
  - If CI passes, tag `v1.0.0` (`git tag -a v1.0.0 -m "ICTC Archive v1.0.0"`) and push tag `v1.0.0` to trigger the automated Release build; monitor until the GitHub Release assets (`ICTC-Archive-v1.0.0-windows-x64-setup.exe`, portable `.zip`, `SHA256SUMS.txt`) are live!
