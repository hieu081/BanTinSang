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

## 3. Lỗi đã khắc phục (Phase 1)

| ID | Trạng thái | Cách khắc phục & Bằng chứng |
|---|---|---|
| `ISS-001` | **FIXED (Phase 1)** | Thêm Tombstone `deletedAt` + `revision` + `deviceId` trong `js/core/repositories.js` và `js/core/sync-engine.js` (`mergeRecordLists`). Regression test xác nhận dữ liệu đã xóa không hồi sinh sau sync. |
| `ISS-002` | **FIXED (Phase 1)** | Mọi cập nhật trong `js/notes.js` và `BaseRepository.update()` tăng `revision` và `updatedAt`; `mergeRecordLists()` hợp nhất xác định theo revision/updatedAt + phát hiện xung đột ghi vào `syncConflicts`. |
| `ISS-003` | **FIXED (Phase 1)** | Gỡ bỏ giới hạn `.slice(0, 500)` trong `js/storage.js` và `js/core/backup.js`. Regression test kiểm chứng import 620 bản ghi và migration 10.000 bản ghi không mất bản ghi nào. |
| `ISS-004` | **FIXED (Phase 1)** | `sanitizeArrayItem()` và `validateModuleItem()` bảo toàn đầy đủ `createdAt`, `updatedAt`, `deletedAt`, `revision`, `deviceId`. |
| `ISS-005` | **FIXED (Phase 1)** | Cả `server.py` (`_validate_e2ee_envelope`) và `cloudflare/worker.js` (`validateEncryptedEnvelope`) từ chối payload plaintext với HTTP `400`, bắt buộc E2EE v2 AES-256-GCM (IV 12B, CT ≥ 16B). |
| `ISS-006` | **FIXED (Phase 1)** | `server.py` ghi đè `do_HEAD()` dùng đúng `_validate_static_file()` và `/api/*` guard như `do_GET()`. Kiểm thử live & E2E: `HEAD /server.py` và `HEAD /.git/HEAD` trả `404`. |
| `ISS-007` | **FIXED (Phase 1)** | Bổ sung sliding-window rate limiter trên cả `server.py` (`_check_rate_limit`) và `cloudflare/worker.js` (`checkWorkerRateLimit`), trả `429` kèm `Retry-After`. |
| `ISS-008` | **FIXED (Phase 1)** | Tạo `js/core/secrets.js` hỗ trợ chế độ Session-only (`sessionStorage` + RAM, tự xóa khỏi `localStorage`) và nút xóa sạch khóa trong Cài đặt. |
| `ISS-009` | **FIXED (Phase 1)** | Chuyển `js/tts.js`, `server.py`, `cloudflare/worker.js` sang `POST /api/tts` (JSON body) và `Cache-Control: private, no-store`; gỡ bỏ Edge public cache khỏi `/api/tts`. |
| `ISS-010` | **FIXED (Phase 1)** | Chuyển lưu trữ sync của `server.py` sang SQLite3 (`.data/mechahub_sync.db`, WAL mode, optimistic `expectedRevision` -> `409`). Kiểm thử thực tế qua restart tiến trình thành công. |
| `ISS-011` | **FIXED (Phase 1)** | `calcBattery` và `calcBatteryPack` cưỡng bức `Number.isInteger()` (số cell nguyên dương) và kiểm tra `Number.isFinite`. |
| `ISS-012` | **FIXED (Phase 1)** | `calcVoltageDrop` phát hiện `vDrop >= vSrc` (`severity: 'impossible'`), sụt áp > 5%/10%, mật độ dòng > 6/10 A/mm² kèm giả thiết IEC 60228. |
| `ISS-013` | **FIXED (Phase 2)** | Gỡ bỏ giới hạn `max-width: 720px` trên Desktop; triển khai bố cục Engineering Workspace (Topbar + Collapsible Sidebar + Full-width Responsive Grid tới 1480px) và Bottom Nav mobile gọn từ 320px. |
| `ISS-014` | **FIXED (Phase 1)** | Xây dựng `js/core/db.js` (IndexedDB `MechaHubDB` v1), `js/core/repositories.js`, `js/core/migration.js` (migration 8 bước idempotent kiểm thử tới 10.000 bản ghi), `js/core/backup.js` (SHA-256 checksum, preview, rollback). |
| `ISS-016` | **FIXED (Phase 2)** | Loại bỏ tên cá nhân hardcode trong lời chào và AI prompt (`js/app.js`). |
| `ISS-018` | **FIXED (Phase 2)** | Nâng cấp `sw.js` (`mechahub-shell-v2.0.0`) và `js/app.js`: không gọi `skipWaiting()` tự động khi cập nhật và không reload trên `clients.claim()` lần đầu; chỉ tải lại khi người dùng bấm banner cập nhật an toàn. |
| `ISS-019` | **FIXED (Phase 2)** | Sửa `aria-label` tìm kiếm Spark dùng động `${SPARKS.length}` thẻ. |
| `ISS-020` | **FIXED (Phase 4)** | `buildSources()` trong `js/feeds.js` sử dụng `gnewsUrl(s.gnewsTerms)` động theo cấu hình người dùng, đồng thời bổ sung `canonicalizeFeedUrl()` và `dedupeFeedItems()` khử trùng URL theo tham số UTM/fbclid và tiêu đề trùng lặp. |
| `ISS-015` | **FIXED (Phase 1–4)** | Tách toàn bộ logic nghiệp vụ mới ra các module độc lập: `js/core/` (7 file), `js/calculators/` (9 file thuần offline), `js/modules/` (5 file workspace); chỉ nạp lười theo route. |
| `ISS-017` | **FIXED (Phase 1 & 3)** | Bổ sung kiểm tra `Number.isFinite`, miền xác định, đơn vị, điều kiện áp dụng, nguồn tham chiếu (`docs/TECHNICAL_REFERENCES.md`) và bộ kiểm chuẩn độc lập cho toàn bộ 25 calculator Pro + các calculator kế thừa. |
| `ISS-021` | **DOCUMENTED & MITIGATED (Phase 1–4)** | Bổ sung kiểm soát `expectedRevision -> 409 Conflict` trong `cloudflare/worker.js` và ghi rõ lộ trình nâng cấp sang Cloudflare Durable Objects trong `docs/ARCHITECTURE.md` nếu cần strict atomic multi-device ở chế độ công khai. |

## 4. Lỗi phát hiện & khắc phục trong Independent QA (2026-12-14)

| ID | Mức độ | Mô tả | Cách khắc phục & Retest |
|---|---|---|---|
| `QA-BUG-01` | High | `server.py` TCP backlog mặc định `5` gây `net::ERR_CONNECTION_REFUSED` khi SW precache 38 file song song với lazy module import trên Windows | Đặt `request_queue_size = 128` trong `server.py`, precache lô 6 file trong `sw.js`, giới hạn 2 worker nền trong `js/feeds.js` → **PASS** |
| `QA-BUG-02` | High | Độ tương phản `.btn.success` ở Light Mode chỉ đạt `3.44:1` (`< 4.5:1` WCAG AA) | Đặt `[data-theme='light'] .btn.success { color: #ffffff; }` (`5.48:1`) → **PASS (0 axe violations)** |
| `QA-BUG-03` | Medium | Vùng cuộn Knowledge Base thiếu `tabindex="0"`; `.toast` ẩn thiếu `visibility: hidden` | Thêm `tabindex="0" role="region"` trong `js/modules/knowledge.js` và `visibility: hidden/visible` trong `css/styles.css` → **PASS** |
| `QA-BUG-04` | High | Thanh điều hướng dưới cùng `.tabbar` ở Mobile 320px vẫn đặt `repeat(4, 1fr)` làm nút "Thêm" rớt xuống dòng 2 | Chuyển thành `repeat(5, minmax(0, 1fr))` + regression test `#tabbar` cao `< 85px` → **PASS** |
| `QA-BUG-05` | Medium | `.workspace-cols` dùng `1fr` cho phép bảng rộng đẩy nút vượt viewport di động | Đổi thành `minmax(0, 1fr)` + `min-width: 0` → **PASS** |
| `QA-BUG-06` | Medium | `build.ps1` dùng `Compress-Archive` gặp lỗi `Write-Progress` Win32 `0x5` trong PowerShell headless | Chuyển sang `[System.IO.Compression.ZipFile]::CreateFromDirectory` → **PASS** |

## 5. Vấn đề tồn đọng / Hạng mục UNVERIFIED (Không phải lỗi Critical/High)

- **Chưa kiểm thử trên thiết bị vật lý thật (iOS Safari / Android Chrome):** `UNVERIFIED` (đã kiểm thử giả lập đầy đủ 320×568, 360×800, 390×844, 768×1024 trên Chromium).
- **Chưa triển khai và kiểm thử trực tiếp trên Cloudflare Production:** `UNVERIFIED` (tuân thủ nguyên tắc không deploy production khi chưa được chủ dự án cho phép).
- **Mobile Lighthouse trên mạng Slow 4G giả lập đạt `86/100`:** Do kiến trúc Vanilla ES Modules không bundler/minifier và `server.py` cục bộ không bật nén gzip/brotli; Desktop Lighthouse đạt **`99/100`**, Accessibility **`100/100`** cả hai nền tảng.

