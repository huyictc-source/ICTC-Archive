<p align="center">
  <img src=".github/assets/logo.png" width="108" alt="ICTC Archive Logo">
</p>

<h1 align="center">ICTC Archive</h1>

<p align="center">
  <b>Phần mềm nén &amp; giải nén miễn phí 100%, tốc độ cao, giao diện phẳng hiện đại mang thương hiệu ICTC.</b><br>
  Viết bằng Rust + Tauri v2 · Song ngữ Tiếng Việt / English · Không quảng cáo · Không thu thập dữ liệu.
</p>

<p align="center">
  <a href="https://github.com/huyictc-source/ICTC-Archive/releases/latest">
    <img src="https://img.shields.io/github/v/release/huyictc-source/ICTC-Archive?label=phi%C3%AAn%20b%E1%BA%A3n&color=2563EB" alt="Latest release">
  </a>
  <a href="https://github.com/huyictc-source/ICTC-Archive/releases">
    <img src="https://img.shields.io/github/downloads/huyictc-source/ICTC-Archive/total?label=l%C6%B0%E1%BB%A3t%20t%E1%BA%A3i&color=2563EB" alt="Total downloads">
  </a>
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-2563EB" alt="Windows 10 and 11">
  <img src="https://img.shields.io/badge/Rust-Tauri%20v2-2563EB" alt="Built with Rust and Tauri v2">
  <img src="https://img.shields.io/badge/Gi%C3%A1-Mi%E1%BB%85n%20ph%C3%AD%20100%25-16A34A" alt="100% Free">
  <img src="https://img.shields.io/badge/License-MIT-0F172A" alt="MIT license">
</p>

---

## Tải xuống miễn phí (Windows x64)

| Gói phát hành | Liên kết tải trực tiếp (Bản mới nhất) |
| --- | --- |
| **Bộ cài đặt Windows (Khuyên dùng)** | [ICTC-Archive-v2.0.2-windows-x64-setup.exe](https://github.com/huyictc-source/ICTC-Archive/releases/latest/download/ICTC-Archive-v2.0.2-windows-x64-setup.exe) |
| **Bản Portable (Không cần cài đặt)** | [ICTC-Archive-v2.0.2-windows-x64.zip](https://github.com/huyictc-source/ICTC-Archive/releases/latest/download/ICTC-Archive-v2.0.2-windows-x64.zip) |
| **Ứng dụng Desktop (`.exe`)** | [ictc-archive.exe](https://github.com/huyictc-source/ICTC-Archive/releases/latest/download/ictc-archive.exe) |
| **Công cụ dòng lệnh CLI (`.exe`)** | [ictc-archive-cli.exe](https://github.com/huyictc-source/ICTC-Archive/releases/latest/download/ictc-archive-cli.exe) |

[Tất cả phiên bản](https://github.com/huyictc-source/ICTC-Archive/releases) · [Mã kiểm tra SHA-256](https://github.com/huyictc-source/ICTC-Archive/releases/latest/download/SHA256SUMS.txt)

> [!TIP]
> Bộ cài đặt chạy ở phạm vi người dùng (HKCU), **không yêu cầu quyền Administrator (UAC)**, tự động thêm lối tắt Start Menu, tích hợp menu chuột phải Windows Explorer và hỗ trợ **tự động cập nhật 1-nhấp kèm kiểm tra SHA-256**.

---

## Điểm nổi bật của ICTC Archive

<table align="center">
  <tr>
    <td align="center" width="25%"><h3>Miễn phí 100%</h3>Không quảng cáo, không pop-up mua bản quyền, mã nguồn mở MIT</td>
    <td align="center" width="25%"><h3>Giải nén đa luồng</h3>Lập lịch LPT + Rayon work-stealing &amp; bộ đệm 1 MB tối ưu CPU</td>
    <td align="center" width="25%"><h3>Nén siêu sâu</h3>Hỗ trợ mức <b>Ultra</b>, 7z LZMA2 preset &amp; thuật toán <b>ZIP-Zstd</b></td>
    <td align="center" width="25%"><h3>Flat UI &amp; Song ngữ</h3>Giao diện phẳng ICTC Blue, 3 theme &amp; chuyển nhanh Việt / Anh</td>
  </tr>
</table>

### Tính năng chính
- **Giao diện phẳng hiện đại (Flat Design):** Thiết kế theo chuẩn hệ thống màu **ICTC Cobalt Blue (`#2563EB`)**, 3 chế độ hiển thị (**Sáng**, **Tối**, **Xám dịu**), dải thống kê KPI trực quan hiển thị dung lượng gốc, dung lượng sau nén và tỉ lệ tiết kiệm (%).
- **Song ngữ Tiếng Việt / English:** Mặc định Tiếng Việt dễ dùng, chuyển nhanh giữa `VI` và `EN` ngay trên thanh tiêu đề hoặc trong Cài đặt.
- **Giải nén thông minh (Smart Extract):** Tự động phân tích cấu trúc tệp nén — giải nén trực tiếp nếu có duy nhất 1 thư mục gốc (tránh lồng thư mục đôi `abc/abc/`), hoặc tự tạo thư mục con nếu bên trong gồm nhiều tệp rời.
- **Công cụ Pro tích hợp (v1.5.0):** So sánh 2 tệp nén (Archive Diff theo dung lượng & CRC32), Phân tích dung lượng & phát hiện tệp trùng lặp gây lãng phí, Quét an toàn trước khi giải nén (cảnh báo Zip-Bomb, giả mạo đuôi kép, tệp thực thi), Bộ tạo mật khẩu mạnh + đo độ mạnh trực tiếp khi nén, Chuyển đổi định dạng, Chia/Ghép volume, Giải nén hàng loạt, Tìm kiếm đa luồng trong tệp nén, Tính mã băm CRC32/MD5/SHA-1/SHA-256 và Benchmark CPU.
- **Hiệu năng nén & giải nén vượt trội:**
  - Nâng cấp 5 mức nén: `Store`, `Fast`, `Normal`, `Maximum`, và **`Ultra`**.
  - Áp dụng đúng preset **LZMA2** cho `.7z` theo từng mức nén.
  - Bổ sung tùy chọn **ZIP-Zstd** (nén nhỏ hơn và giải nén nhanh vượt trội) bên cạnh **Deflate** chuẩn tương thích 100% Windows Explorer.
  - Giải nén `.zip` đa luồng theo thứ tự **LPT (Longest-Processing-Time-First)** với work-stealing động tránh nghẽn luồng trên tệp lớn.
- **Xem trước nhanh (Quick Look):** Xem trực tiếp văn bản, mã nguồn, hình ảnh hoặc hex dump ngay trong tệp nén trước khi giải nén.
- **Bảo mật chuẩn công nghiệp:** Mã hóa **AES-256** cho `.zip` và `.7z`; tự động chặn tấn công **Zip-Slip** (`..`, đường dẫn UNC, ký tự NUL, tên thiết bị Windows, symlink thoát thư mục).
- **Tích hợp Windows Explorer & Hộp tiến trình độc lập:** Nhấp chuột phải vào tệp nén để chọn **Smart Extract**, **Extract Here**, **Extract to Folder** hoặc **Compress with ICTC Archive** với hộp tiến trình gọn nhẹ hiển thị tốc độ (MB/s), ETA, Tạm dừng/Tiếp tục và Chạy nền.
- **Bộ 6 Công cụ Pro miễn phí 100% (`Công cụ Pro`):**
  - **Tìm xuyên kho lưu trữ (Find in Archives):** Quét song song đa luồng (Rayon) mọi tệp nén trong thư mục theo tên/wildcard (`*.pdf`, `config*`) kèm nút **Sao chép kết quả** và nhấp mở ngay.
  - **Chuyển đổi định dạng (Convert Archive):** Chuyển `.rar` / `.zip` / `.tar.gz` sang `.7z` Ultra hoặc `.zip` Zstd kèm mã hóa AES-256.
  - **Chia nhỏ & Ghép tệp (Split / Join):** Chia tệp lớn thành `.001`, `.002`… (10 MB, 25 MB, 100 MB, 700 MB, 4 GB) và tự động ghép lại nguyên vẹn.
  - **Giải nén hàng loạt (Batch Extract):** Giải nén nhiều tệp nén nối tiếp trong một lượt.
  - **Kiểm tra mã băm (Hash & Checksum):** Tính đồng thời **CRC32, MD5, SHA-1, SHA-256** trong 1 lượt đọc và đối chiếu trực tiếp.
  - **Benchmark CPU:** Đo tốc độ nén/giải nén (MB/s) & tỉ lệ tiết kiệm thực tế trên máy của bạn.
- **Trợ lý Mật khẩu Thông minh (`Smart Password Assistant`):** Tự động soi tên tệp nén, ghi chú ZIP Comment và tệp văn bản đính kèm kế bên (`pass.txt`, `readme.txt`…), xem trực tiếp nội dung tệp đính kèm ngay trong hộp thoại mật khẩu, gợi ý 1-nhấp, **Dò thử tự động** từ gợi ý + **Kho mật khẩu cá nhân** + tệp danh sách `.txt` cá nhân, kèm nút Hiện/Ẩn mật khẩu, Dán nhanh và cảnh báo Caps Lock.
- **Popup Cài đặt 2 cột chuẩn ICTC Pro:** Bố cục thanh điều hướng dọc 5 mục (*Giao diện* với thẻ xem trước 4 theme trực quan, *Tích hợp Windows*, *Kho mật khẩu cá nhân*, *Cập nhật*, *Giới thiệu ICTC*).
- **Chỉnh sửa `.zip` trực tiếp & Ghi chú (ZIP Comment):** Thêm tệp mới, xóa tệp thừa trong `.zip` bằng `raw_copy_file` (không nén lại tệp cũ), đọc & sửa ZIP Comment trực tiếp, hỗ trợ **Hồ sơ nén 1-nhấp (Profiles)**, **Xóa tệp nguồn sau khi nén**, **Mở thư mục sau khi giải nén**, **Giao diện theo Windows (`System`)** và **Menu chuột phải Cascade Submenu (`ICTC Archive ▸`)**.
- **Trình cập nhật phiên bản mới trực quan (In-App Updater Pro):** Tự kiểm tra GitHub Releases khi khởi động, hiển thị hộp thoại Changelog chi tiết, **thanh tiến trình tải trực tiếp (% + MB/s)**, xác thực **SHA-256** và tự động cài đè + mở lại ứng dụng trong 1 nhấp chuột (có nút *Nhắc tôi sau* và *Bỏ qua bản này*).

---

## Định dạng hỗ trợ

| Định dạng | Xem & Xem trước | Giải nén | Tạo tệp nén | Mã hóa AES-256 |
| --- | :---: | :---: | :---: | :---: |
| `.zip` (Deflate / Zstd) | Có | Có | Có | Tạo & Giải nén |
| `.7z` (LZMA2) | Có | Có | Có | Tạo & Giải nén |
| `.rar` | Có | Có | Chỉ giải nén* | Giải nén |
| `.tar` | Có | Có | Có | — |
| `.tar.gz` / `.tgz` | Có | Có | Có | — |
| `.tar.zst` / `.tzst` | Có | Có | Có | — |
| `.gz` | Có | Có | Có | — |
| `.zst` | Có | Có | Có | — |

<sub>*Định dạng tạo `.rar` là định dạng độc quyền; hãy dùng `.7z` (LZMA2 Ultra) hoặc `.zip` (Zstd/Deflate) để tạo tệp nén mới miễn phí với tỉ lệ nén cao hơn.</sub>

---

## Sử dụng dòng lệnh (CLI)

Công cụ `ictc-archive-cli.exe` dùng chung lõi Rust với bản Desktop, phù hợp cho script và tự động hóa:

```powershell
# Xem danh sách tệp bên trong kho lưu trữ
ictc-archive-cli.exe list backup.zip

# Nén thư mục với mức Ultra và thuật toán ZIP-Zstd + mã hóa AES-256
ictc-archive-cli.exe create backup.zip .\project --level ultra --zip-method zstd --password "secret"

# Nén 7z mức Ultra (LZMA2 preset 9)
ictc-archive-cli.exe create archive.7z .\data --level ultra

# Giải nén thông minh (Smart Extract)
ictc-archive-cli.exe extract bundle.zip --smart

# Giải nén tại đây / vào thư mục
ictc-archive-cli.exe extract bundle.rar --here
ictc-archive-cli.exe extract bundle.7z --to-folder

# Kiểm tra tính toàn vẹn tệp nén
ictc-archive-cli.exe test backup.zip
```

---

## Kiến trúc mã nguồn

```text
crates/rustyrar-core      Lõi nén, giải nén đa luồng, mã hóa AES-256 & bảo vệ Zip-Slip (Rust)
crates/rustyrar-cli       Công cụ dòng lệnh ictc-archive-cli.exe
desktop/                  Ứng dụng Desktop Windows (Tauri v2 + React 19 + TypeScript + Tailwind v4)
design-system/            Hệ thống Flat Design Tokens thương hiệu ICTC Archive
docs/                     Tài liệu thương hiệu, thiết kế kiến trúc và kế hoạch triển khai
scripts/                  Bộ cài NSIS (installer.nsi), menu chuột phải HKCU và script sinh icon
.github/workflows/        CI kiểm thử tự động & Release tự động đóng gói Windows x64
```

---

## Tự biên dịch từ mã nguồn (Windows)

Yêu cầu: Windows 10/11, Rust (stable), Node.js 20+, và tùy chọn NSIS 3.x để đóng gói bộ cài.

```powershell
# 1. Build giao diện React/Vite
cd desktop
npm ci
npm run build
cd ..

# 2. Chạy toàn bộ unit test & roundtrip test
cargo test --workspace

# 3. Biên dịch bản phát hành (Desktop + CLI)
cargo build --release -p rustyrar-cli -p rustyrar-desktop

# 4. Đóng gói bộ cài Windows (tùy chọn, cần NSIS)
makensis scripts\installer.nsi
```

---

## Quyền riêng tư & An toàn

ICTC Archive hoạt động **100% ngoại tuyến**, không tài khoản, không quảng cáo, không theo dõi người dùng. Ứng dụng chỉ kết nối internet khi kiểm tra phiên bản mới tại `github.com/huyictc-source/ICTC-Archive/releases/latest` (và tải bộ cài chính thức kèm kiểm tra SHA-256 khi bạn nhấn **Cập nhật ngay**).

---

## Bản quyền & Ghi nhận (License & Credits)

- **Thương hiệu & Phát triển:** [ICTC](https://github.com/huyictc-source/ICTC-Archive)
- **Giấy phép:** MIT License — Miễn phí hoàn toàn cho mục đích cá nhân và doanh nghiệp.
- **Ghi nhận nguồn mở:** Dự án được phát triển và nâng cấp từ nền tảng mã nguồn mở [RustyRAR](https://github.com/Sujalx77/Rustyrar) của tác giả Sujalx7 (giấy phép MIT), sử dụng các thư viện Rust (`zip`, `sevenz-rust`, `zstd`, `flate2`, `tar`, `unrar`, `rayon`), Tauri v2, React, Tailwind CSS và Radix UI.
