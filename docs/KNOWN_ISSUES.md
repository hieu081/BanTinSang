# Known Issues & Audit Findings — MechaHub v2.0.0

- **Ngày lập baseline:** 2026-12-14
- **Nguồn xác minh:** Kiểm tra trực tiếp mã nguồn hiện tại (commit `f0727df`), chạy unit test (29/29 PASS), kiểm thử live trên `server.py:8765`, và E2E baseline.

## 1. Bảng xác minh 13 vấn đề từ Audit trước (Phase 0.2)

Tất cả 13/13 vấn đề đã được kiểm chứng trực tiếp trên mã nguồn thực tế:

| ID | Mức độ | Vấn đề | Trạng thái xác minh | Bằng chứng thực tế trong mã nguồn / runtime | Phase xử lý |
|---|---|---|---|---|---|
| `ISS-001` | **Critical** | Dữ liệu đã xóa xuất hiện lại sau đồng bộ | **CONFIRMED** | `js/storage.js:476-492` (`mergeById`): chỉ hợp nhất danh sách `local` và `remote` theo `id`, hoàn toàn không có trường tombstone `deletedAt`. Xóa trên máy A rồi sync gộp sẽ bị máy B hồi sinh bản ghi. | Phase 1 |
| `ISS-002` | **Critical** | Bản ghi cập nhật bị ghi đè bởi phiên bản cũ | **CONFIRMED** | `js/notes.js` không cập nhật `updatedAt`/`revision` khi chỉnh sửa/đổi trạng thái; `js/storage.js:305-383` (`sanitizeArrayItem`) loại bỏ `updatedAt`; `mergeById` so sánh `curTs >= prevTs` dựa trên `ts` tạo ban đầu nên thứ tự mảng ghi đè thay đổi mới. | Phase 1 |
| `ISS-003` | **High** | Import tự giới hạn còn 500 bản ghi | **CONFIRMED** | `js/storage.js:461`: `rawVal.slice(0, 500)` cắt bỏ âm thầm toàn bộ bản ghi từ thứ 501 trở đi khi import hoặc sync. | Phase 1 |
| `ISS-004` | **High** | Import làm mất `updatedAt` và metadata | **CONFIRMED** | `js/storage.js:305-383`: `sanitizeArrayItem` chỉ giữ các trường cố định, xóa mất `updatedAt`, `createdAt`, `deletedAt`, `revision`, `deviceId`. | Phase 1 |
| `ISS-005` | **Critical** | Worker và `server.py` chấp nhận payload sync không mã hóa | **CONFIRMED** | `cloudflare/worker.js:731-735` và `server.py:680-683` chỉ kiểm tra `typeof payload === 'object'`, chấp nhận plaintext bất kỳ thay vì cưỡng bức phong bì E2EE v2 (`v: 2`, `alg: 'AES-256-GCM'`, `iv`, `ct` base64 hợp lệ). | Phase 1 |
| `ISS-006` | **Critical** | HTTP `HEAD` không được kiểm soát tương đương `GET` trên `server.py` | **CONFIRMED (Live)** | `server.py:423` kế thừa `SimpleHTTPRequestHandler` nhưng không ghi đè `do_HEAD`. Kiểm thử live: `HEAD /server.py` trả **`HTTP 200`, `Content-Length: 30179`** trong khi `GET /server.py` trả `404`! Cho phép dò sự tồn tại và kích thước `.git/*`, `server.py`, `reports/*`. | Phase 1 |
| `ISS-007` | **High** | API thiếu rate limiting | **CONFIRMED** | Cả `server.py` và `cloudflare/worker.js` chưa có cơ chế rate limiting (token bucket / sliding window) cho `/api/sync`, `/api/rss`, `/api/article`, `/api/tts`, `/api/tts-fpt`. | Phase 1 |
| `ISS-008` | **High** | API Key và `syncCode` lưu trong `localStorage` không có chế độ session-only | **CONFIRMED** | `js/storage.js:141-151`, `js/settings.js`: `geminiKey`, `groqKey`, `azureSpeechKey`, `fptKey`, `syncCode` lưu vĩnh viễn trong `localStorage` dưới `mmh:settings`, chưa có tùy chọn lưu chỉ trong `sessionStorage` / RAM phiên làm việc. | Phase 1 |
| `ISS-009` | **High** | TTS truyền nội dung qua URL query string và lưu cache công khai | **CONFIRMED** | `js/tts.js:361` gửi nội dung đọc qua `GET /api/tts?voice=...&text=...`; `cloudflare/worker.js:843-893` cache bằng `Cache-Control: public, max-age=3600` trên Cloudflare Edge Cache theo query string. Nội dung riêng tư (ghi chú/podcast cá nhân) có thể lộ qua URL log & cache công khai. | Phase 1 |
| `ISS-010` | **High** | Dữ liệu sync của Python Server mất sau khi khởi động lại | **CONFIRMED** | `server.py:96`: `SYNC_STORE = OrderedDict()` chỉ lưu trong RAM, mất toàn bộ sau khi restart server. | Phase 1 |
| `ISS-011` | **Medium** | Công cụ tính pin chấp nhận số cell thập phân | **CONFIRMED** | `js/tools.js:291` (`calcBattery`) và `js/tools.js:471` (`calcBatteryPack`) không kiểm tra `Number.isInteger(cells)` / `Number.isInteger(s)` / `Number.isInteger(p)`, cho phép ví dụ `s = 3.5, p = 1.7`. | Phase 1 |
| `ISS-012` | **Medium** | Công cụ tính sụt áp không cảnh báo trường hợp phi thực tế | **CONFIRMED** | `js/tools.js:457-467` (`calcVoltageDrop`): kẹp `vLoad = Math.max(0, vSrc - vDrop)` nhưng không trả về cảnh báo khi `vDrop >= vSrc` (bất khả thi vật lý theo mô hình tải dòng không đổi), sụt áp > 5% / > 10%, hoặc mật độ dòng quá ngưỡng gây nóng cháy dây. | Phase 1 |
| `ISS-013` | **Medium** | Desktop bị giới hạn chiều rộng nội dung 720px | **CONFIRMED** | `css/styles.css:302`: `max-width: 720px` trên `main` và `css/styles.css:1998`: `max-width: 704px`. Giao diện Desktop lãng phí không gian màn hình, không có Sidebar/Workspace layout. | Phase 2 |

## 2. Các vấn đề bổ sung phát hiện trong Phase 0.1

| ID | Mức độ | Mô tả | Vị trí | Phase xử lý |
|---|---|---|---|---|
| `ISS-014` | **High** | Toàn bộ dữ liệu nghiệp vụ (Lab Log, Repairs, Pan Wiki, Bookmarks) lưu trong `localStorage` (giới hạn ~5MB, đồng bộ chặn luồng chính, không có index/transaction) | `js/storage.js`, `js/notes.js` | Phase 1 |
| `ISS-015` | **Medium** | Các tệp nguyên khối lớn khó bảo trì: `js/tools.js` (98 KB, 2139 dòng), `js/feeds.js` (55 KB, 1577 dòng), `js/tts.js` (31 KB, 948 dòng), `css/styles.css` (44 KB, 2353 dòng) | `js/`, `css/` | Phase 1–4 |
| `ISS-016` | **Medium** | Hardcode tên cá nhân ("Hiếu") trong lời chào và prompt AI, không trung lập cho người dùng chung | `js/app.js:48,53,58,62,211` | Phase 2 |
| `ISS-017` | **Medium** | Chưa kiểm tra `Number.isFinite` đầy đủ ở một số công thức và thiếu kiểm tra giới hạn vật lý/giả thiết áp dụng trong Lab Tools | `js/tools.js` | Phase 1 & 3 |
| `ISS-018` | **Medium** | Service Worker gọi `self.skipWaiting()` ngay trong `install`, có thể gây lệch phiên bản JS/CSS với trang đang mở hoặc làm gián đoạn phiên nhập liệu nếu không điều phối update banner | `sw.js:34`, `js/app.js:414` | Phase 2 |
| `ISS-019` | **Low** | Label `aria-label` ở `openSparkSearch()` ghi cứng "55 thẻ" trong khi thực tế có 75 thẻ | `js/app.js:124` | Phase 2 / 4 |
| `ISS-020` | **Low** | `buildSources()` trong `js/feeds.js:86` bỏ qua `s.gnewsTerms` của người dùng và hardcode `q=robot+AI+chip` dù đã có helper `gnewsUrl(terms)` ở dòng 70 | `js/feeds.js:86` | Phase 4 |
| `ISS-021` | **Low** | Cloudflare KV có tính chất eventual consistency (~60s) và không có atomic compare-and-swap revision cho multi-device ghi đồng thời | `cloudflare/worker.js` | Phase 1 (đánh giá & bổ sung revision check / tài liệu Durable Objects) |

## 3. Lỗi đã khắc phục

*(Sẽ cập nhật liên tục sau mỗi Phase.)*
