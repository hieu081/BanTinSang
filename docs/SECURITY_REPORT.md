# Báo cáo Bảo mật (Security Report) — MechaHub v2.0.0

- **Product:** MechaHub – Personal Engineering Workspace
- **Version:** 2.0.0
- **Author:** DoHieu (`© 2026 DoHieu`)
- **Ngày đánh giá:** 2026-12-14
- **Phạm vi kiểm thử:** Mã nguồn frontend (`index.html`, `js/`, `sw.js`), máy chủ cục bộ (`server.py`), Cloudflare Worker (`cloudflare/worker.js`), cấu hình headers (`_headers`), dependency (`npm audit`), và kiểm thử hộp đen E2E trên localhost (`tests/e2e/security.spec.mjs`). Không tấn công dịch vụ bên thứ ba ngoài phạm vi dự án.

---

## 1. Tóm tắt tình trạng lỗ hổng

| Mức độ | Phát hiện ở Phase 0 | Đã xử lý & Xác minh | Còn tồn tại |
|---|---:|---:|---:|
| **Critical** | 3 | 3 | **0** |
| **High** | 6 | 6 | **0** |
| **Medium** | 5 | 5 | **0** |
| **Low** | 2 | 2 | **0** |
| **Dependency Vulnerabilities (`npm audit`)** | 0 | — | **0** |

---

## 2. Chi tiết các lỗ hổng đã xác minh và khắc phục

| ID | Mức độ | Mô tả lỗ hổng (Phase 0 Audit) | Biện pháp khắc phục (v2.0.0) | Bằng chứng xác minh |
|---|---|---|---|---|
| **ISS-005** | Critical | `cloudflare/worker.js` và `server.py` chấp nhận payload sync chưa mã hóa (plaintext fallback), cho phép hạ cấp bảo mật hoặc ghi dữ liệu lộ. | Khóa chặt chuẩn **E2EE v2** (`v === 2`, `alg === 'AES-256-GCM'`, kiểm tra định dạng Base64 `iv` 12 byte & `ct`, giới hạn dung lượng 512 KB) trên cả client, `server.py` và `cloudflare/worker.js`. Payload không hợp lệ trả `400`. | `tests/unit/security.test.mjs`, `tests/unit/phase1-storage-sync.test.mjs`, `tests/e2e/security.spec.mjs` |
| **ISS-006** | Critical | `server.py` không ghi đè `do_HEAD()`, cho phép `HEAD /server.py`, `HEAD /.git/HEAD`, `HEAD /reports/...` trả `200` (bypass danh sách trắng của `do_GET()`). | Triển khai `do_HEAD()` kiểm soát danh sách trắng tệp tĩnh nghiêm ngặt tương đương `do_GET()`, trả `404` cho mọi đường dẫn nội bộ và `405` cho `/api/*`. | `tests/e2e/security.spec.mjs` kiểm tra cả `GET` lẫn `HEAD` trên 11 đường dẫn nhạy cảm → đều trả `404` |
| **ISS-008** | High | API Key (Gemini/Groq/Azure/FPT) lưu cố định trong `localStorage` và không có chế độ cách ly theo phiên. | Xây dựng `js/core/secrets.js` hỗ trợ **Session-only mode** (`sessionStorage`, tự xóa khi đóng tab), tách biệt hoàn toàn với cấu hình thường; loại bỏ mọi secret khỏi bản Export/Backup và Cloud Sync snapshot. | `tests/unit/phase1-storage-sync.test.mjs`, `tests/e2e/security.spec.mjs` |
| **ISS-009** | High | TTS truyền nội dung văn bản qua URL query string (`GET /api/tts?text=...`) và `cloudflare/worker.js` lưu vào Cloudflare Edge Cache công khai. | Chuyển sang `POST /api/tts` gửi JSON body; loại bỏ Edge Cache công khai trong Worker; gắn `Cache-Control: private, no-store`; giới hạn độ dài văn bản & whitelist giọng đọc. | `js/tts.js`, `server.py`, `cloudflare/worker.js`, `tests/e2e/security.spec.mjs` |
| **ISS-007** | High | Thiếu rate limiting trên cả `server.py` và `cloudflare/worker.js`, dễ bị lạm dụng proxy RSS/TTS/Sync. | Triển khai sliding-window rate limiter phân nhóm (`sync`, `tts`, `proxy`, `default`) trả `429 Too Many Requests` kèm header `Retry-After` trên cả Python Server và Cloudflare Worker. | `server.py`, `cloudflare/worker.js` |
| **SEC-SSRF** | High | Nguy cơ SSRF qua `/api/rss` và `/api/article` (địa chỉ loopback, private IP, IPv6 mapped, redirect nội bộ). | Chỉ cho phép `http`/`https` cổng 80/443, phân giải DNS & kiểm tra IP công cộng ở **mỗi bước redirect**, giới hạn tối đa 3 hop, timeout 12s, giới hạn kích thước response, ép `Content-Type: application/xml` và sandbox CSP `default-src 'none'`. | `tests/e2e/security.spec.mjs` chặn `127.0.0.1`, `169.254.169.254`, `file://`, `localhost` → `400` |
| **SEC-XSS** | High | Nguy cơ DOM XSS từ dữ liệu RSS, ghi chú, tên dự án, mã lỗi, URL `javascript:`. | Mọi văn bản render qua `esc()`, mọi liên kết qua `safeHttpUrl()` (chỉ `http:`/`https:`), không thực thi HTML từ RSS, không sử dụng `eval()`/`new Function()`. | `tests/unit/security.test.mjs`, `tests/e2e/security.spec.mjs` |
| **SEC-CSP** | Medium | Cần phòng vệ chiều sâu với CSP, CSRF, rò rỉ phiên bản máy chủ. | Khóa CSP chặt (`default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, ẩn `Server` header; chặn CSRF `text/plain` (`415`), bắt buộc `X-Sync-Token` qua header (không nhận query string), không coi CORS là cơ chế xác thực. | `_headers`, `index.html`, `server.py`, `tests/e2e/security.spec.mjs` |
| **SEC-CRYPTO** | High | Cần đảm bảo mã hóa E2EE dùng chuẩn công nghiệp, chống tái sử dụng nonce và phát hiện giả mạo. | Sử dụng Web Crypto API `AES-256-GCM` với khóa dẫn xuất `PBKDF2-SHA256` (150.000 vòng) và `iv` ngẫu nhiên 96-bit mới cho mỗi lần mã hóa (`crypto.getRandomValues`). Đã test sửa đổi ciphertext và giải mã sai khóa đều bị từ chối. | `js/core/sync-engine.js`, `tests/unit/security.test.mjs` |
| **SEC-AI** | Medium | Không tự động gửi dữ liệu người dùng cho AI khi chưa có hành động rõ ràng. | AI chỉ chạy khi người dùng chủ động bấm nút ("AI Tóm tắt", "Podcast AI", "Soi linh kiện Camera AI") và đã tự cung cấp khóa API. Công cụ tính toán cốt lõi & Workspace chạy 100% offline không gọi AI. | `js/app.js`, `js/feeds.js`, `js/tools.js`, `js/modules/repair-studio.js` |

---

## 3. Phân biệt chế độ triển khai (Personal Local vs Public Cloud)

1. **Personal Local Mode (`server.py`):**
   - Bind mặc định `127.0.0.1` (chỉ máy cục bộ).
   - Cơ sở dữ liệu đồng bộ lưu cục bộ tại `.data/mechahub_sync.db` (đã thêm vào `.gitignore`, không đưa vào `dist/` hay release ZIP).
2. **Public Cloud Mode (`cloudflare/worker.js` + Cloudflare Pages):**
   - Tách biến môi trường & secret qua `wrangler secret put` (không hardcode trong repo, có `.env.example`).
   - Hỗ trợ `ALLOWED_ORIGINS` để khóa nguồn truy cập, rate limiting theo IP, kiểm soát revision (`409 Conflict`).
   - **Lưu ý kiến trúc nhất quán:** Cloudflare KV có tính nhất quán cuối cùng (eventual consistency); đã kiểm tra revision tại Worker, và tài liệu kiến trúc (`docs/ARCHITECTURE.md`) đã ghi rõ khuyến nghị nâng cấp sang Cloudflare Durable Objects nếu triển khai đa thiết bị ghi đồng thời cường độ cao ở môi trường công khai.

---

## 4. Kết quả quét Dependency (`npm audit`)

- Lệnh kiểm tra: `npm.cmd audit`
- Kết quả: **0 vulnerabilities** (`found 0 vulnerabilities`).
- Lưu ý: Sản phẩm frontend chạy 100% Vanilla JS ES Modules (0 runtime npm dependency ở phía trình duyệt); toàn bộ gói npm chỉ phục vụ dev/test (`vitest`, `playwright`, `eslint`, `prettier`, `lighthouse`).

---

## 5. Giới hạn kiểm thử bảo mật

- Đã kiểm thử tự động hộp đen & hộp trắng trên môi trường cục bộ (`127.0.0.1:8765`).
- Chưa thực hiện kiểm thử xâm nhập trực tiếp trên hạ tầng Cloudflare Production (`UNVERIFIED` do nguyên tắc không deploy production nếu chưa có sự cho phép của chủ dự án).
- Khuyến nghị khi triển khai Cloud công khai: cấu hình WAF / Cloudflare Rate Limiting bổ sung ở tầng Edge và đặt `ALLOWED_ORIGINS` đúng tên miền triển khai.
