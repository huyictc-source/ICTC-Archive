# Thiết kế sản phẩm: ICTC Archive

**Ngày:** 2026-12-23  
**Trạng thái:** Chờ phê duyệt  
**Thương hiệu:** ICTC (`ICTC Archive`)  
**Kho mã nguồn dự kiến:** `https://github.com/huyictc-source/ICTC-Archive`  
**Giấy phép:** MIT (kế thừa và ghi nhận nguồn mở từ [RustyRAR](https://github.com/Sujalx77/Rustyrar) — Sujalx7)

---

## 1. Mục tiêu & Lý do (Intent & Why)

Xây dựng **ICTC Archive** — phần mềm quản lý, nén và giải nén tập tin **miễn phí 100%, không quảng cáo, không thu thập dữ liệu** mang thương hiệu **ICTC**, phát triển từ nền tảng mã nguồn mở Rust + Tauri v2 của RustyRAR.

Sản phẩm hướng đến trải nghiệm hiện đại, phẳng (Flat Design), đẹp mắt, dễ dùng cho người dùng Việt Nam và quốc tế (song ngữ Việt / Anh), đồng thời nâng cấp thực chất về **tốc độ giải nén** và **hiệu quả nén**, kèm cơ chế **tự động cập nhật phiên bản mới** qua GitHub Releases và quy trình đóng gói hoàn chỉnh.

---

## 2. Phạm vi: Goals, Non-Goals & Anti-Goals

### Goals (Mục tiêu bắt buộc)
1. **Nhận diện thương hiệu ICTC hoàn chỉnh:** Tên sản phẩm `ICTC Archive`, logo/icon phẳng mới, bảng màu ICTC Cobalt Blue (`#2563EB`) chuẩn `ui-ux-pro-max`, tài liệu `docs/brand-guidelines.md` và `design-system/ictc-archive/`.
2. **Giao diện hiện đại, phẳng, song ngữ Việt / Anh:** Mặc định Tiếng Việt, chuyển đổi linh hoạt Việt/Anh trong Cài đặt; 3 chế độ giao diện (Sáng / Tối / Xám dịu); bố cục App Shell rõ ràng kèm dải thống kê nhanh (KPI/Status strip) cho tỉ lệ nén và dung lượng.
3. **Nâng cấp tốc độ giải nén & hiệu quả nén trong lõi Rust:**
   - Sửa lỗi bỏ qua mức nén LZMA2 trong định dạng `.7z` và áp dụng đúng cấu hình preset.
   - Bổ sung mức nén **Siêu cao (`Ultra`)** cho 7z, Zstd và ZIP.
   - Hỗ trợ tùy chọn thuật toán **ZIP-Zstd** (bên cạnh Deflate chuẩn) để đạt tỉ lệ nén cao hơn và tốc độ giải nén nhanh hơn.
   - Tối ưu giải nén ZIP đa luồng bằng lịch trình **Longest-Processing-Time-First (LPT)** kết hợp `rayon::map_init` thay cho `par_chunks(16)` cố định để tận dụng tối đa CPU.
   - Bổ sung chế độ **Giải nén thông minh (`Smart Extract`)**: tự động tránh tạo thư mục lồng đôi (`abc/abc/`) và tránh làm bừa bãi thư mục đích khi file nén có nhiều mục rời.
4. **Cơ chế tự động cập nhật (Auto-Update):** Tự kiểm tra bản phát hành mới nhất từ `huyictc-source/ICTC-Archive` trên GitHub Releases, hiển thị thông báo trên thanh tiêu đề và cập nhật 1-nhấp trên Windows (tải bộ cài NSIS, kiểm tra tính toàn vẹn SHA-256 nếu có, cài đè ngầm và khởi động lại).
5. **Đóng gói, CI/CD & GitHub chuyên nghiệp:**
   - Tạo kho lưu trữ GitHub `huyictc-source/ICTC-Archive`.
   - Thiết lập GitHub Actions tự động kiểm thử (CI) và tự động biên dịch/đóng gói bản cài đặt Windows (`ICTC-Archive-vX.Y.Z-windows-x64-setup.exe`), bản Portable (`.zip`), bản CLI và `SHA256SUMS.txt` khi đẩy tag `v*`.
   - Bộ cài NSIS và menu chuột phải Windows Explorer (HKCU, không cần quyền Admin) mang tên **ICTC Archive**.
   - File `README.md` đầy đủ, chuyên nghiệp, có bảng tải về, tính năng, hướng dẫn CLI, kiến trúc và ghi nhận giấy phép MIT.

### Non-Goals (Ngoài phạm vi v1.0)
- Không xây dựng trình tạo file `.rar` (định dạng RAR độc quyền; tiếp tục hỗ trợ giải nén `.rar` và tạo `.7z` / `.zip` / `.tar.zst` / `.tar.gz`).
- Không xây dựng backend cloud, tài khoản đăng nhập hay thu phí bản quyền.
- Không duy trì lại website marketing tĩnh trong thư mục `website/` (chỉ tập trung vào ứng dụng Desktop, CLI, bộ cài và GitHub).

### Anti-Goals (Tuyệt đối tránh)
- Không quảng cáo, pop-up nhắc mua bản quyền, hay telemetry ẩn.
- Không lạm dụng đổ bóng dày, gradient màu mè hay hiệu ứng nặng làm chậm thao tác desktop.
- Không xóa bỏ bản quyền MIT gốc của dự án nguồn mở RustyRAR.

---

## 3. Ràng buộc kỹ thuật (Constraints)

- **Môi trường phát triển hiện tại:** Máy Windows có sẵn Node.js v26, Python 3.12 và GitHub CLI (`gh` đã đăng nhập `huyictc-source`), nhưng **chưa cài Rust (`cargo`/`rustc`) và NSIS (`makensis`)**.
  - Kiểm thử frontend (`tsc`, `vite build`) chạy trực tiếp tại local.
  - Kiểm thử lõi Rust (`cargo test`), biên dịch binary Windows (`.exe`) và đóng gói NSIS installer sẽ chạy sạch trên **GitHub Actions (`windows-latest`)** để đảm bảo bản phát hành chính thức có thể tái tạo (reproducible).
- **Khả năng tương thích:** Giữ nguyên cấu trúc workspace Rust (`crates/rustyrar-core`, `crates/rustyrar-cli`, `desktop/src-tauri`) hoặc đổi tên binary đầu ra thành `ictc-archive.exe` và `ictc-archive-cli.exe` để tránh phá vỡ cấu trúc import không cần thiết.

---

## 4. Các phương án đã cân nhắc (Approaches)

| Phương án | Mô tả | Đánh đổi |
|---|---|---|
| **Phương án A (Đã chọn)** | Nâng cấp toàn diện lõi nén/giải nén + UI Flat Design ICTC (`ui-ux-pro-max`) + Song ngữ VI/EN + Auto-Update + GitHub Actions build/release tự động trên `huyictc-source/ICTC-Archive`. | Đạt đủ cả hiệu năng, thẩm mỹ phẳng, tự cập nhật và phát hành chuyên nghiệp; bản `.exe` được build sạch trên GitHub Actions mà không cần cài nặng máy local. |
| **Phương án B** | Chỉ Rebrand UI + nối Auto-Update, giữ nguyên thuật toán lõi. | Nhanh nhưng không cải thiện được hiệu quả nén 7z/ZIP-Zstd và tốc độ giải nén song song. |
| **Phương án C** | Như Phương án A + cài Rustup & NSIS ngay trên máy local để build tại chỗ. | Tốn thêm thời gian cài toolchain và 2–3 GB ổ cứng; có thể nâng cấp sang C sau bất cứ lúc nào nếu cần debug local. |

---

## 5. Chi tiết thiết kế đã chốt

### 5.1. Thương hiệu & Định danh
- **Tên hiển thị:** `ICTC Archive`
- **Phiên bản phát hành đầu tiên:** `1.0.0`
- **Identifier (Tauri):** `vn.ictc.archive`
- **Binary Windows:** `ictc-archive.exe` (Desktop GUI) và `ictc-archive-cli.exe` (CLI)
- **Installer:** `ICTC-Archive-v1.0.0-windows-x64-setup.exe`
- **Portable:** `ICTC-Archive-v1.0.0-windows-x64.zip`
- **Registry Context Menu (HKCU):** `ICTCArchive.Open`, `ICTCArchive.ExtractHere`, `ICTCArchive.ExtractSmart`, `ICTCArchive.ExtractFolder`, `ICTCArchive.Compress`

### 5.2. Hệ thống giao diện phẳng (`ui-ux-pro-max` — Flat Design)
- **Phong cách:** Flat Design 2D hiện đại — không drop-shadow nặng, không gradient trang trí, viền hairline `1px`, chuyển trạng thái mượt `150–200ms`, tôn trọng `prefers-reduced-motion`.
- **Bảng màu thương hiệu ICTC:**
  - **Primary (ICTC Cobalt Blue):** `#2563EB` (Light) / `#60A5FA` (Dark & Soft Slate)
  - **On Primary:** `#FFFFFF` (Light) / `#0B1120` (Dark)
  - **Archive Accent (Folder/Archive Amber):** `#D97706` (Light) / `#F59E0B` (Dark)
  - **Surfaces:**
    - Light: Frame `#F8FAFC`, Paper `#FFFFFF`, Overlay `#FFFFFF`, Border `#E2E8F0`, Ink `#0F172A`, Muted `#475569`
    - Dark: Frame `#0B0F19`, Paper `#111827`, Overlay `#1E293B`, Border `rgba(148,163,184,0.16)`, Ink `#F1F5F9`, Muted `#94A3B8`
    - Soft Slate: Frame `#1A1F2C`, Paper `#232938`, Overlay `#2D3548`, Border `rgba(226,232,240,0.14)`, Ink `#F1F5F9`, Muted `#A1ACC0`
  - **Semantic Status:** Verified/Success `#16A34A` / `#4ADE80`, Warning/Encrypted `#D97706` / `#FBBF24`, Danger `#DC2626` / `#F87171`.
- **Typography:** `'Segoe UI Variable Text', 'Inter', system-ui, sans-serif` và `'Cascadia Mono', Consolas, monospace`, bắt buộc `tabular-nums` cho dung lượng, tỉ lệ nén, tốc độ (MB/s), ETA.
- **Bố cục App Shell nâng cấp:**
  - **TitleBar:** Logo phẳng ICTC Archive + tên tệp hiện tại + badge cập nhật (nếu có bản mới) + nút chuyển nhanh ngôn ngữ / cài đặt + nút điều khiển cửa sổ.
  - **Toolbar:** Các nút hành động phẳng rõ nghĩa: **Giải nén thông minh** (primary CTA), **Giải nén tới…** (mở hộp thoại chọn Smart / Tại đây / Vào thư mục / Tùy chỉnh), **Tạo tệp nén**, **Kiểm tra toàn vẹn**, **Xem trước**; giữ *Giải nén tại đây* và *Giải nén vào thư mục* trong menu chuột phải để thanh công cụ gọn gàng.
  - **KPI / Status Strip (khi mở archive):** Hiển thị gọn gàng 4 chỉ số: Định dạng & Mã hóa, Số tệp/thư mục, Dung lượng gốc → Sau nén, và **Tỉ lệ tiết kiệm (%)** dạng thanh tiến trình phẳng.
  - **Sidebar + ArchiveTable + PreviewPane + OperationCenter:** Đồng bộ hoàn toàn token phẳng ICTC, hỗ trợ 100% nhãn Tiếng Việt và English.

### 5.3. Nâng cấp lõi nén & giải nén
- **Mức nén (`CompressionLevel`):** `Store`, `Fast`, `Normal`, `Maximum`, và **`Ultra`**:
  - `Store`: 0 (không nén).
  - `Fast`: Deflate/Gzip `1`, 7z LZMA2 preset `1`, Zstd `3`.
  - `Normal`: Deflate/Gzip `6`, 7z LZMA2 preset `5`, Zstd `7`.
  - `Maximum`: Deflate/Gzip `7`, 7z LZMA2 preset `7`, Zstd `16`.
  - `Ultra`: Deflate/Gzip `9`, 7z LZMA2 preset `9` (tối đa tỉ lệ nén), Zstd `19` (ZIP-Zstd / `.tar.zst` / `.zst`, đảm bảo nén rất sâu mà không gây tràn RAM khi chạy đa luồng `zstdmt`).
- **7z (`sevenz_fmt.rs`):** Sửa lỗi bỏ qua preset; cấu hình đúng `Lzma2Options` theo từng mức nén (`Fast`, `Normal`, `Maximum`, `Ultra`).
- **ZIP (`zip_fmt.rs`):**
  - Thêm tùy chọn phương thức nén `ZipMethod` (`Deflate` mặc định để tương thích 100% với Windows Explorer, hoặc `Zstd` cho nén sâu & giải nén siêu nhanh). Tuyệt đối **không tự động chuyển** `Deflate` sang `Zstd` khi người dùng chọn `Ultra` để bảo toàn tính tương thích.
  - Giải nén đa luồng tối ưu bằng cách sắp xếp entry theo dung lượng giảm dần (LPT) và dùng `par_iter().map_init(...)` để mỗi luồng worker giữ một `ZipArchive` riêng và tự lấy việc động (work-stealing), loại bỏ hiện tượng nghẽn cổ chai ở `par_chunks(16)`.
- **Smart Extract (`ExtractTarget::Smart`):**
  - Kiểm tra danh sách entry: nếu tất cả nằm gọn trong đúng 1 thư mục gốc duy nhất → giải nén trực tiếp (`Here`); ngược lại → giải nén vào thư mục con theo tên file nén (`ToFolder`).
  - Trong CLI (`ictc-archive-cli.exe`), giữ mặc định `extract <archive>` là `ToFolder` để tương thích script cũ, đồng thời bổ sung cờ `--smart`.

### 5.4. Auto-Update & Phát hành GitHub
- Tạo kho lưu trữ **Public** tại `https://github.com/huyictc-source/ICTC-Archive` (bắt buộc Public để người dùng tải miễn phí và `updater.rs` kiểm tra bản mới qua `api.github.com` không cần token).
- `updater.rs` trỏ tới `https://api.github.com/repos/huyictc-source/ICTC-Archive/releases/latest` với prefix cho phép `https://github.com/huyictc-source/ICTC-Archive/`.
- Hỗ trợ xác thực mã băm SHA-256 của file bộ cài tải về nếu release có đính kèm `SHA256SUMS.txt`.
- Bản cài đặt Windows v1.0.0 phát hành dạng **unsigned** (không cần chứng chỉ ký số thương mại, kèm `SHA256SUMS.txt` công khai — có thể bổ sung Authenticode signing sau nếu ICTC có chứng chỉ).
- Workflow `.github/workflows/ci.yml` (chạy mỗi push/PR) và `.github/workflows/release.yml` (chạy khi push tag `v*` hoặc chạy thủ công) để tự động biên dịch Windows x64, đóng gói NSIS installer + Portable zip + CLI + SHA256SUMS và tạo GitHub Release. Quy trình triển khai sẽ đẩy tag `v1.0.0` để phát hành bản đầu tiên ngay sau khi CI xanh.

---

## 6. Phần để lại cho bước triển khai (Left to the Builder)

- Tổ chức chi tiết module i18n (`desktop/src/lib/i18n.ts`) và các khóa dịch cho toàn bộ hộp thoại/thông báo lỗi.
- Xác minh chính xác API preset LZMA2 trong `sevenz-rust = "0.6.1"` khi triển khai `sevenz_fmt.rs`.
- Sinh lại đầy đủ các kích thước icon (`32x32.png`, `128x128.png`, `icon.ico`, `desktop/public/icon.png`) từ SVG logo phẳng mới của ICTC Archive bằng script Python/Pillow.
- Tinh chỉnh chi tiết khoảng cách, responsive và kiểm tra tương phản WCAG AA theo checklist của `ui-ux-pro-max`.
