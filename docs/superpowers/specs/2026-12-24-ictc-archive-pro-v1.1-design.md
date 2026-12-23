# Thiết kế nâng cấp: ICTC Archive Pro v1.1.0 & Trình cập nhật trực quan

**Ngày:** 2026-12-24  
**Trạng thái:** Chờ phê duyệt  
**Phiên bản mục tiêu:** `v1.1.0` (tương thích nâng cấp 1-nhấp từ `v1.0.0`)  
**Mô hình:** **ICTC Archive Pro — Miễn phí 100%, không quảng cáo, mã nguồn mở MIT**

---

## 1. Mục tiêu (Intent & Goals)

Nâng cấp **ICTC Archive** từ `v1.0.0` lên **ICTC Archive Pro (`v1.1.0`)** hoàn toàn miễn phí với hai trụ cột chính:

1. **Bộ công cụ Pro tích hợp sẵn (Pro Tools):**
   - **Chuyển đổi định dạng (`Convert Archive`):** Chuyển trực tiếp giữa các định dạng (ví dụ `.rar` → `.7z` Ultra hoặc `.zip` Zstd) kèm tùy chọn mức nén và mã hóa AES-256.
   - **Chia nhỏ & Ghép tệp (`Split / Join Multi-Volume`):** Chia tệp nén hoặc tệp lớn thành các phần `.001`, `.002`,… theo preset (10 MB, 25 MB, 100 MB, 700 MB, 4 GB hoặc tùy chỉnh) và tự động ghép lại nguyên vẹn.
   - **Giải nén hàng loạt (`Batch Extract`):** Chọn nhiều tệp nén cùng lúc (`.zip`, `.rar`, `.7z`,…) và giải nén nối tiếp với chế độ `Smart Extract` / `ToFolder` / `Here` / `Custom`.
   - **Tính mã băm & Kiểm tra toàn vẹn (`Hash & Checksum`):** Tính đồng thời **CRC32, MD5, SHA-1, SHA-256** trong 1 lần đọc stream duy nhất + so khớp trực tiếp với chuỗi hash người dùng dán vào.
   - **Đo hiệu năng hệ thống (`Compression Benchmark`):** Đo tốc độ nén (MB/s), tốc độ giải nén (MB/s) và tỉ lệ nén (%) ngay trên CPU của máy cho **ZIP (Deflate)**, **ZIP (Zstd)** và **7z (LZMA2)**.

2. **Trình cập nhật phiên bản mới trực quan (In-App Updater Pro):**
   - **Hộp thoại cập nhật chuyên nghiệp (`UpdateDialog`):** Tự động bật khi phát hiện phiên bản mới hơn (trừ khi người dùng chọn *Bỏ qua phiên bản này*), hiển thị phiên bản hiện tại → mới, dung lượng bộ cài, ghi chú thay đổi (Changelog), và 3 nút: **Cập nhật ngay**, **Nhắc tôi sau**, **Bỏ qua bản này**.
   - **Tiến trình tải trực tiếp (`ictc://update-progress`):** Thay vì tải im lặng không phản hồi, backend stream quá trình tải từ GitHub Releases và gửi sự kiện tiến trình (% hoàn thành, dung lượng đã tải / tổng, tốc độ MB/s) và trạng thái từng bước (*Đang tải bộ cài…* → *Đang xác thực SHA-256…* → *Đang cài đặt & khởi động lại…*).
   - **Tùy chọn trong Cài đặt:** Bật/tắt tự động kiểm tra cập nhật khi khởi động (`autoCheckUpdates`, mặc định bật) + nút kiểm tra thủ công hiển thị kết quả rõ ràng.
   - **Phát hành `v1.1.0` trên GitHub Releases** để kiểm chứng trực tiếp luồng tự động cập nhật từ `v1.0.0` → `v1.1.0`.

---

## 2. Phương án kỹ thuật (Approach)

- **Kiến trúc chọn:** Mở rộng trực tiếp `crates/rustyrar-core` với module `pro.rs` (thuần Rust, bổ sung 3 crate RustCrypto nhẹ không phụ thuộc C: `md-5`, `sha1`, `sha2`), expose các lệnh Tauri mới trong `desktop/src-tauri/src/lib.rs`, nâng cấp `desktop/src-tauri/src/updater.rs` hỗ trợ stream progress, và bổ sung menu **Công cụ Pro (`Pro Tools`)** + **`UpdateDialog`** trên giao diện phẳng song ngữ Việt/Anh (`ui-ux-pro-max`).
- **Lý do các hướng khác không phù hợp:** Gọi tool ngoài (như `7z.exe` rời) làm phình dung lượng và phá vỡ tính đơn khối; dùng `tauri-plugin-updater` đòi hỏi hạ tầng chữ ký Minisign riêng và phá vỡ khả năng tự cập nhật từ bản `v1.0.0` đã phát hành. Giữ định dạng asset GitHub Releases (`ICTC-Archive-v1.1.0-windows-x64-setup.exe` + `SHA256SUMS.txt`) đảm bảo **`v1.0.0` nâng cấp trơn tru lên `v1.1.0`**.

---

## 3. Chi tiết giao diện & Song ngữ

- **Nhãn thương hiệu:** `ICTC Archive` kèm huy hiệu phẳng **`PRO · FREE`** màu ICTC Cobalt Blue (`#2563EB`) trên thanh tiêu đề.
- **Thanh công cụ:** Bổ sung nút dropdown/menu phẳng **Công cụ Pro** gồm 5 chức năng: *Chuyển đổi định dạng*, *Chia nhỏ / Ghép tệp*, *Giải nén hàng loạt*, *Tính mã Hash*, *Benchmark CPU*.
- **Song ngữ:** 100% nhãn mới cho cả 5 công cụ Pro và hộp thoại Cập nhật hỗ trợ đầy đủ **Tiếng Việt** (mặc định) và **English**.
