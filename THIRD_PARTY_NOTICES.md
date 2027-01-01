# Third-Party Notices & Open-Source Attributions

**ICTC Archive** is released under the **MIT License** (see [LICENSE](./LICENSE)).  
This project incorporates and builds upon open-source software components listed below. We gratefully acknowledge their authors and contributors.

---

## 1. Upstream Project Attribution

- **RustyRAR** (`https://github.com/Sujalx77/Rustyrar`)  
  Copyright (c) 2025 Sujalx7  
  License: **MIT**

---

## 2. Rust Core & Desktop Backend Dependencies (`Cargo.toml`)

| Crate | License | Purpose |
| :--- | :--- | :--- |
| `tauri`, `tauri-build`, `tauri-plugin-dialog` | MIT OR Apache-2.0 | Native desktop shell, WebView2 runtime, OS file dialogs |
| `tauri-plugin-drag` (`@crabnebula/tauri-plugin-drag`) | MIT OR Apache-2.0 | Native drag-and-drop extraction to OS shell |
| `zip` | MIT | ZIP archive reading, writing, Deflate/Zstd/LZMA/Bzip2/AES support |
| `flate2` (`zlib-rs`) | MIT OR Apache-2.0 | Gzip / Deflate compression (pure-Rust `zlib-rs` backend) |
| `tar` | MIT OR Apache-2.0 | TAR archive reading and writing |
| `sevenz-rust` | Apache-2.0 | 7z archive reading and writing (LZMA2, AES-256, Bzip2) |
| `zstd`, `zstd-safe`, `zstd-sys` | MIT / BSD-3-Clause | Zstandard compression (`libzstd` BSD-3-Clause) |
| `xz2` | MIT OR Apache-2.0 | `.tar.xz` / `.xz` LZMA2 stream compression & extraction |
| `ureq` | MIT OR Apache-2.0 | Pure-Rust HTTPS client (`rustls`) for fail-closed auto-updater |
| `bzip2`, `bzip2-sys` | MIT OR Apache-2.0 / bzip2-1.0.6 | Bzip2 compression |
| `rayon` | MIT OR Apache-2.0 | Work-stealing data parallelism |
| `tokio` | MIT | Async runtime for Tauri backend tasks |
| `serde`, `serde_json` | MIT OR Apache-2.0 | Serialization / deserialization |
| `thiserror` | MIT OR Apache-2.0 | Structured error types |
| `walkdir` | Unlicense OR MIT | Recursive directory traversal |
| `clap` | MIT OR Apache-2.0 | CLI argument parsing (`ictc-archive-cli`) |
| `chrono` | MIT OR Apache-2.0 | Date/time formatting |
| `base64` | MIT OR Apache-2.0 | Image preview encoding |
| `crc32fast` | MIT OR Apache-2.0 | SIMD-accelerated CRC32 |
| `md-5`, `sha1`, `sha2` (RustCrypto) | MIT OR Apache-2.0 | Cryptographic hash verification |
| `tempfile` | MIT OR Apache-2.0 | Atomic temporary files and staging |
| `winreg` | MIT | Windows HKCU Explorer context menu registration |
| `unrar` / `unrar_sys` | **RARLAB UnRAR Freeware License** (see notice below) | `.rar` / `.rar5` extraction |

### RARLAB UnRAR License Notice
The `unrar` / `unrar_sys` Rust crates link against Alexander Roshal's **UnRAR** source code, distributed under the **UnRAR Freeware License**:
- Free to use and distribute in both free and commercial software for **extracting** RAR archives.
- **Restriction:** The UnRAR source code **may not be used to re-create the RAR compression algorithm**, which is proprietary.

---

## 3. Frontend Runtime Dependencies (`desktop/package.json`)

| Package | License | Purpose |
| :--- | :--- | :--- |
| `react`, `react-dom` | MIT | UI rendering library |
| `@tauri-apps/api`, `@tauri-apps/plugin-dialog` | MIT OR Apache-2.0 | Tauri frontend IPC & dialog bindings |
| `@crabnebula/tauri-plugin-drag` | MIT OR Apache-2.0 | Native file drag-out bridge |
| `@radix-ui/react-*` (context-menu, dialog, dropdown-menu, progress, select, separator, switch, tooltip) | MIT | Accessible headless UI primitives |
| `lucide-react` | ISC | Local inline SVG icon library (zero external hotlinks) |
| `@tanstack/react-virtual` | MIT | High-performance virtualized scrolling for 50,000+ archive rows |
| `clsx`, `tailwind-merge`, `class-variance-authority` | MIT / Apache-2.0 | Utility class composition |

> Note: `gsap` and `@gsap/react` (proprietary "Standard No-Charge License") have been **removed** and replaced with native CSS `@keyframes` transitions.

---

## 4. Build-Time & Packaging Tooling (Not Bundled at Runtime)

| Tool / Package | License | Notes |
| :--- | :--- | :--- |
| `vite`, `typescript`, `vitest`, `tailwindcss`, `@tailwindcss/vite` | MIT / Apache-2.0 | Frontend build & test toolchain |
| `lightningcss` (transitive via Tailwind CSS v4) | MPL-2.0 | Build-time CSS minifier/transformer only (not linked or shipped in runtime binary) |
| `caniuse-lite` (transitive via browserslist) | CC-BY-4.0 | Build-time browser compatibility data only |
| **NSIS (Nullsoft Scriptable Install System)** | zlib/libpng | Windows `.exe` installer packaging (`scripts/installer.nsi`) |

---

## 5. Static Assets & Typography

- **Fonts:** 100% native OS system fonts (`Segoe UI Variable Text`, `Segoe UI`, `Cascadia Mono`, `Consolas`, `system-ui`). Zero external font CDN requests.
- **Icons:** Inline SVGs from `lucide-react` (ISC) and original ICTC Archive brand mark (`desktop/public/ictc-logo.svg`).
- **External Network Calls:** Only optional GitHub Releases update check (`api.github.com/repos/huyictc-source/ICTC-Archive/releases/latest`), protected by local 6-hour TTL cache, 30-second manual throttle, bounded retry, and 15 requests/day circuit breaker. Zero paid APIs, zero telemetry, zero embedded secrets.
