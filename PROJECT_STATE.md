# PROJECT_STATE.md — Nguồn trạng thái chính thức duy nhất

> **Sản phẩm:** MechaHub – Personal Engineering Workspace
> **Tác giả:** DoHieu | **Copyright © 2026 DoHieu**

## 1. Trạng thái tổng quan

- **Phiên bản hiện tại:** `2.0.0-rc.1` (đang kiểm thử QA độc lập trước khi phát hành `2.0.0`)
- **Phase đang thực hiện:** `Independent QA & Verification`
- **Phase đã hoàn thành:** `Phase 0`, `Phase 1`, `Phase 2`, `Phase 3`, `Phase 4`
- **Git commit gần nhất:** `f0727df` (`feat(tts): multi-provider fast human TTS, remove preview & verbose clutter (v27)`)
- **Trạng thái Git working tree được bảo toàn:** `.gitignore` có thay đổi chưa commit của người dùng (bỏ qua `/Web-Development-Toolkit/`, `/Web-Development-Toolkit.zip`, `/toolkit-sandbox/`); tệp `web-bantin-chatgpt.zip` untracked — giữ nguyên, không xóa và không stage.

## 2. Kiến trúc hiện tại (Baseline trước Phase 1)

- **Frontend:** Vanilla HTML/CSS/JS ES Modules (`index.html`, `css/styles.css`, `js/*.js`, `js/data/*.js`), 4 tab (`today`, `news`, `tools`, `notes`), giới hạn `max-width: 720px`.
- **Storage:** Toàn bộ lưu trong `localStorage` (`mmh:*`), không có IndexedDB, không có tombstone, import cắt còn 500 mục và làm mất `updatedAt`.
- **Backend Local:** `server.py` (Python 3.10 `ThreadingHTTPServer`, lưu sync trong RAM `OrderedDict`, thiếu `do_HEAD` guard, thiếu rate limiting).
- **Backend Cloud:** `cloudflare/worker.js` (Cloudflare Worker + KV `SYNC_KV`, chấp nhận sync payload không kiểm tra cấu trúc E2EE, `/api/tts` dùng GET query + Edge public cache, thiếu rate limiting).
- **PWA:** `manifest.json`, `sw.js` (`mmh-shell-v27`, gọi `skipWaiting()` tự động).

## 3. Danh sách module hiện có

| Module | File | Kích thước | Ghi chú |
|---|---|---:|---|
| Core Boot | `js/app.js` | 15.4 KB | Điều phối 4 tab, clock, spark, SW |
| Storage & Sync | `js/storage.js` | 24.4 KB | `localStorage`, E2EE sync (thiếu tombstone/IDB) |
| Utils | `js/utils.js` | 6.0 KB | DOM, `esc`, `safeHttpUrl`, `stripHTML` |
| Telemetry | `js/telemetry.js` | 17.5 KB | Open-Meteo, AQI, cảnh báo ẩm, tỷ giá |
| News & AI | `js/feeds.js` | 55.2 KB | RSS proxy, GitHub API, Radar, Groq/Gemini |
| TTS | `js/tts.js` | 30.7 KB | Azure, FPT, Gemini, Edge Neural, Web Speech |
| Lab Tools | `js/tools.js` | 98.4 KB | Nguyên khối lớn — cần tách `js/calculators/` |
| Notes & Repair | `js/notes.js` | 29.3 KB | Lab Log, BOM đơn giản, Repairs, Pan Wiki, Bookmarks |
| Settings | `js/settings.js` | 27.7 KB | Cấu hình, keys, theme, backup/sync |
| Data | `js/data/{sparks,pinouts,parts,repair}.js` | 147.0 KB | 75 sparks, 4 boards + connectors, parts, E0–E8 |
| Styles | `css/styles.css` | 44.3 KB | Dark/Light, `max-width: 720px` |
| Local Server | `server.py` | 30.2 KB | Static whitelist, RSS/Article/TTS/Sync |
| Cloud Worker | `cloudflare/worker.js` | 38.2 KB | CORS, SSRF guard, Edge TTS, KV Sync |

## 4. Baseline đo được (Phase 0.3)

- **Unit Tests (`npm.cmd run qa:unit`):** `29/29 PASS` (4 files, 1.17s)
- **ESLint (`npm.cmd run qa:lint`):** `0 errors, 0 warnings`
- **Prettier (`npm.cmd run qa:format`):** `PASS` (tất cả file hợp chuẩn)
- **Build (`npm.cmd run build:dist`):** `PASS` — 7 mục tĩnh PWA
- **Dung lượng Source (html/css/js/py/worker):** `1,326,109 bytes` (50 files)
- **Dung lượng Build (`dist/`):** `552,248 bytes` (22 files)
- **Tổng JavaScript (`js/`):** `452,232 bytes` (14 files)
- **E2E Playwright (`npm.cmd run qa:e2e`):** `16/16 PASS` (35.0s, desktop + mobile, axe-core 0 violations)
- **Lighthouse / LCP / CLS / INP / CPU / RAM:** `UNVERIFIED` (sẽ đo chính thức sau khi hoàn thành tối ưu & trong giai đoạn QA)
- **Live Security Check (`HEAD /server.py`):** Tái hiện thành công lỗi `ISS-006` (`HTTP 200`, `Content-Length: 30179`)

## 5. Quyết định kỹ thuật quan trọng

1. Giữ **Vanilla JS ES Modules** (không chuyển framework) để đảm bảo nhẹ, 0 runtime dependencies, dễ bảo trì.
2. Nâng cấp storage sang **IndexedDB (`MechaHubDB`)** với Repository Layer + Migration tự động idempotent từ `localStorage`.
3. Nâng cấp `server.py` sử dụng **SQLite3** (file `data/mechahub_sync.db`, git-ignored) để dữ liệu đồng bộ bền vững qua restart.
4. Giữ Cloudflare KV tương thích Free Tier kèm kiểm tra E2EE v2 nghiêm ngặt + optimistic `expectedRevision` (`409 Conflict`), đồng thời tài liệu hóa lộ trình Durable Objects cho nhu cầu strict transactional multi-device.
5. Chuyển `/api/tts` ưu tiên `POST` JSON body + `Cache-Control: private, no-store` để không rò rỉ văn bản qua URL và Edge public cache.

## 6. Lỗi đã sửa / chưa sửa

- **Đã sửa (Phase 1 & 2):** `ISS-001` → `ISS-014`, `ISS-016`, `ISS-018`, `ISS-019` (17 lỗi đã khắc phục kèm regression & E2E tests).
- **Còn lại (Phase 3–4):** `ISS-015` (tách file nguyên khối), `ISS-017` (mở rộng công thức Phase 3), `ISS-020` (`gnewsTerms`), `ISS-021` (tài liệu Durable Objects). Xem `docs/KNOWN_ISSUES.md`.

## 7. File đã thay đổi trong phiên

- Phase 0: `AGENTS.md`, `PROJECT_STATE.md`, `docs/SKILL_INVENTORY.md`, `docs/KNOWN_ISSUES.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`.
- Phase 1: `js/core/{db,repositories,migration,sync-engine,backup,secrets}.js`, `js/{storage,notes,settings,tts,tools,app}.js`, `server.py`, `cloudflare/worker.js`, `eslint.config.mjs`, `tests/unit/phase1-storage-sync.test.mjs`, `tests/unit/security.test.mjs`, `tests/e2e/{smoke,security}.spec.mjs`.
- Phase 2: `index.html`, `css/styles.css`, `manifest.json`, `sw.js`, `js/utils.js`, `js/core/search.js`, `js/modules/dashboard.js`, `js/app.js`, `tests/unit/phase2-ux-search.test.mjs`, `tests/e2e/smoke.spec.mjs`.
- Phase 3: `js/calculators/{registry,electronics,motion,robotics,plc,motor,measurement,cnc,embedded}.js`, `js/modules/tools-pro.js`, `js/data/parts.js`, `js/tools.js`, `js/app.js`, `docs/TECHNICAL_REFERENCES.md`, `tests/unit/phase3-calculators.test.mjs`.
- Phase 4: `js/modules/{projects,repair-studio,knowledge}.js`, `js/feeds.js`, `js/core/sync-engine.js`, `sw.js`, `tests/unit/phase4-workspace.test.mjs`.

## 8. Lệnh build, test và chạy WEB

```powershell
. .\setup-env.ps1
npm.cmd run qa:unit
npm.cmd run qa:lint
npm.cmd run qa:format
npm.cmd run build:dist
python server.py
```

## 9. Công việc tiếp theo

1. Ghi nhận kết quả cuối cùng của vòng E2E baseline.
2. Bắt đầu **Phase 1 — Stability, Database & Security**:
   - Đọc skill `code-security` và `workers-best-practices`.
   - Triển khai IndexedDB, Repositories, Migration (test tới 10.000 bản ghi), Sync Engine (tombstones + conflicts + backoff), Backup/Restore (checksum + preview + rollback), Secrets (session-only mode).
   - Cứng hóa `server.py` (SQLite, `do_HEAD`, rate limit, E2EE validation, `POST /api/tts`) và `cloudflare/worker.js` (E2EE validation, `expectedRevision`, rate limit, `POST /api/tts`).
   - Sửa các công thức kỹ thuật hiện có (`calcBattery`, `calcBatteryPack`, `calcVoltageDrop`, guard NaN/Infinity).
   - Viết và chạy toàn bộ unit + regression + security tests cho Phase 1.

## 10. Hướng dẫn tiếp tục cho AI Agent khác

Đọc `PROJECT_STATE.md` → `docs/KNOWN_ISSUES.md` → `docs/ROADMAP.md`. Luôn chạy `. .\setup-env.ps1` trước khi gọi `node`/`npm.cmd`. Khi chạy E2E trên Windows, khởi chạy `server.py` với `PORT=8765` trong cùng phiên hoặc tiến trình nền ngoài sandbox.
