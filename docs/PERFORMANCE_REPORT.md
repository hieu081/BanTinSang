# Báo cáo Hiệu năng (Performance Report) — MechaHub v2.0.0

- **Product:** MechaHub – Personal Engineering Workspace
- **Version:** 2.0.0
- **Author:** DoHieu (`© 2026 DoHieu`)
- **Ngày đo:** 2026-12-14

---

## 1. Môi trường & Phương pháp đo (Benchmark Methodology)

- **Hệ điều hành:** Windows (PowerShell 5.1)
- **Runtime:** Node.js Portable `v26.13.1`, Vitest `5.1.2`
- **Trình duyệt kiểm chuẩn:** Chromium Headless `159.0.8154.6` (Playwright `1.65.1` + Lighthouse CLI)
- **Máy chủ đo:** `server.py` tại `http://127.0.0.1:8765` (cold cache cho mỗi lần chạy Lighthouse và Playwright context mới)
- **Cấu hình mạng Lighthouse:**
  - Desktop preset: mô phỏng đường truyền broadband (40 ms RTT, 10 Mbps, 1× CPU) trên viewport `1350×940`.
  - Mobile preset: mô phỏng Slow 4G (150 ms RTT, 1.6 Mbps, 4× CPU slowdown) trên viewport `412×823`.
- **Cấu hình Playwright Navigation Timing:** Cold load trên `1366×768` qua loopback cục bộ.

---

## 2. So sánh Baseline (Phase 0 / v1) vs Release (v2.0.0)

| Chỉ số | Baseline (Phase 0 / v1) | MechaHub v2.0.0 (Sau tối ưu) | Mục tiêu | Đánh giá |
|---|---:|---:|---:|---|
| **Lighthouse Performance (Desktop)** | UNVERIFIED (chưa đo ở v1) | **99 / 100** | ≥ 95 | **ĐẠT (vượt mục tiêu +4 điểm)** |
| **Lighthouse Accessibility (Desktop)** | UNVERIFIED | **100 / 100** | ≥ 95 | **ĐẠT TUYỆT ĐỐI** |
| **Lighthouse Best Practices (Desktop)** | UNVERIFIED | **96 / 100** | — | Tốt |
| **Lighthouse SEO (Desktop)** | UNVERIFIED | **100 / 100** | — | Đạt tuyệt đối |
| **Desktop FCP** | UNVERIFIED | **335 ms** | — | Rất nhanh |
| **Desktop LCP** | UNVERIFIED | **766 ms** | ≤ 2.500 ms | **ĐẠT (nhanh hơn 3,2× mục tiêu)** |
| **Desktop CLS** | UNVERIFIED | **0.0016** | ≤ 0.1 | **ĐẠT (thấp hơn 62× ngưỡng)** |
| **Desktop TBT (proxy cho INP lab)** | UNVERIFIED | **0 ms** | ≤ 200 ms | **ĐẠT (0 ms nghẽn main thread)** |
| **Lighthouse Performance (Mobile Slow 4G)** | UNVERIFIED | **86 / 100** | ≥ 95 (mục tiêu tổng) | Tốt trên 4G giả lập (xem phân tích mục 4) |
| **Lighthouse Accessibility (Mobile)** | UNVERIFIED | **100 / 100** | ≥ 95 | **ĐẠT TUYỆT ĐỐI** |
| **Mobile CLS / TBT** | UNVERIFIED | **0.0175 / 149 ms** | ≤ 0.1 / ≤ 200 ms | **ĐẠT** |
| **Playwright `DOMContentLoaded` (`1366×768`)** | UNVERIFIED | **132 ms** | ≤ 2.500 ms | **ĐẠT** |
| **Playwright `loadEventEnd` (`1366×768`)** | UNVERIFIED | **134 ms** | — | Rất nhanh |
| **Số request khởi động Dashboard** | — | **19 requests** | Tối giản | Lazy-load 6 module lớn + 4 kho dữ liệu search |
| **JS Heap tiêu thụ sau khởi động** | — | **15.35 – 18.41 MB** | Ổn định | Rất nhẹ |
| **Dung lượng bản build `dist/`** | 552.248 bytes (22 files) | **953.464 bytes (43 files)** | — | Tăng do bổ sung 8 domain Pro Calculators, 3 Workspace modules, IndexedDB/Sync; vẫn < 1 MB uncompressed |
| **Dung lượng nén `MechaHub-v2.0.0.zip`** | — | **305.850 bytes (~299 KB)** | — | Nhẹ, tải tức thì |
| **Runtime JS Errors** | 0 | **0** | 0 | **ĐẠT** |

---

## 3. Stress Test & Độ trễ Tính toán (31.000 bản ghi)

Đo thực tế bằng `tests/unit/qa-stress.test.mjs` (Vitest):

| Kịch bản tải lớn | Số lượng dữ liệu | Thời gian thực thi | Ghi chú |
|---|---|---:|---|
| Ghi hàng loạt vào Repository Layer | **31.000 bản ghi** (10k notes + 10k BOM + 1k projects + 10k repairs) | **262.7 ms** | 0 bản ghi mất/lỗi |
| Đồng bộ & hợp nhất (deterministic merge) | **10.000 bản ghi** xung đột/cập nhật | **48.0 ms** | Xử lý tombstone chính xác |
| Sao lưu & Khôi phục kèm SHA-256 checksum | **1.000 bản ghi** đầy đủ | **27.7 ms** | Toàn vẹn 100% |
| Vòng lặp công thức kỹ thuật (SCARA FK + IK + Modbus CRC-16) | **1.000 chu kỳ** liên tiếp | **15.3 ms** (**0.0153 ms / chu kỳ**) | Phản hồi gần như tức thời (< 1 ms) |

---

## 4. Các kỹ thuật tối ưu đã áp dụng & Phân tích thực tế

1. **Lazy Loading & Dynamic `import()` theo Route:**
   - Khi mở Dashboard, trình duyệt KHÔNG tải `tools.js`, `tools-pro.js`, 8 module `calculators/*.js`, `projects.js`, `repair-studio.js`, `knowledge.js`, `notes.js`, `settings.js`.
   - Đặc biệt trong `js/core/search.js`, 4 kho dữ liệu tĩnh (`sparks.js`, `parts.js`, `pinouts.js`, `repair.js` ~160 KB) đã được chuyển sang `import()` lười khi người dùng mở `Ctrl+K`, giúp giảm `DOMContentLoaded` từ **657 ms → 132 ms**.
2. **Tối ưu LCP (Cải thiện Desktop Perf từ `92` → `99`):**
   - Phát hiện thông qua `PerformanceObserver` rằng tiêu đề `<h1>` trên Dashboard bị ghi đè bởi JS và bị phần tử tải bất đồng bộ (`#hum-body` / `#today-news`) có diện tích lớn hơn chiếm LCP ở mốc `1.78s`.
   - Khắc phục bằng việc giữ tiêu đề `<h1>` tĩnh có phân cấp kích thước responsive (`clamp(22px, 2.2vw, 30px)`), trì hoãn `feeds.refresh()` và chuyển `tts.warmUp()` sang on-hover/focus nút Phát. Kết quả: Desktop LCP giảm từ **1.784 ms → 766 ms**, điểm Performance tăng từ **92 → 99**.
3. **Kiểm soát Concurrency & TCP Backlog:**
   - Giới hạn tải RSS nền tối đa **2 worker đồng thời** trong `js/feeds.js`.
   - Precache Service Worker theo từng lô **6 tài nguyên** trong `sw.js`.
   - Nâng `request_queue_size = 128` trong `server.py` để loại bỏ hoàn toàn hiện tượng từ chối kết nối khi tải nhiều ES modules đồng thời trên Windows.
4. **Phân tích Mobile Lighthouse (`86 / 100`, LCP `3.98 s` trên Slow 4G giả lập):**
   - Nguyên nhân minh bạch: dự án tuân thủ kiến trúc Vanilla ES Modules không dùng bundler/minifier (35 file `.js` rời ~820 KB uncompressed, `css/styles.css` chưa minify) và phục vụ qua `server.py` cục bộ không nén `gzip`/`brotli`. Trên mạng Slow 4G giả lập (150 ms RTT), chuỗi HTTP/1.1 không nén cộng thêm độ trễ tải CSS + ES modules.
   - Khi triển khai qua Cloudflare Pages (tự động HTTP/2 + Brotli nén xuống ~290 KB), thời gian tải thực tế trên di động giảm đáng kể. Việc đo trên thiết bị di động thật qua Cloudflare Pages hiện ở trạng thái **`UNVERIFIED`**.
   - **INP thực tế (Field CrUX):** Chưa có dữ liệu người dùng thực tế (`UNVERIFIED`); chỉ số lab thay thế là **TBT = 0 ms (Desktop)** và **149 ms (Mobile)** — đều đạt ngưỡng `< 200 ms`.
