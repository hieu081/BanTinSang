# PROJECT_STATE.md — Nguồn trạng thái chính thức duy nhất

> **Sản phẩm:** MechaHub – Personal Engineering Workspace
> **Phiên bản:** `2.0.0` (Stable Release)
> **Tác giả:** DoHieu | **Copyright © 2026 DoHieu**

## 1. Trạng thái tổng quan

- **Phiên bản hiện tại:** `2.0.0`
- **Trạng thái phát hành:** **READY FOR RELEASE (Phase 0–4 + Independent QA + Build & Packaging hoàn tất)**
- **Phase đang thực hiện:** Đã hoàn tất toàn bộ phạm vi yêu cầu (`Phase 0` → `Phase 4` + Independent QA + Release v2.0.0). Không mở rộng sang Phase 5.
- **Phase đã hoàn thành:** `Phase 0`, `Phase 1`, `Phase 2`, `Phase 3`, `Phase 4`, `Independent QA`, `Release Packaging`
- **Git checkpoint gần nhất trước commit cuối:** `88afb7e` (sẽ tạo commit checkpoint cuối cho Independent QA & Release v2.0.0)
- **Tài nguyên cục bộ được bảo toàn nguyên vẹn:** `Web-Development-Toolkit/`, `web-bantin-chatgpt.zip`, `.data/` — không chỉnh sửa, không xóa, không stage.

## 2. Kiến trúc hiện tại (MechaHub v2.0.0)

- **Frontend:** Vanilla HTML/CSS/JS ES Modules (0 runtime dependencies), 8 không gian làm việc (`today`, `news`, `tools`, `projects`, `repair`, `knowledge`, `notes`, `settings`), Desktop Full-Width tới `1480px` kèm Collapsible Sidebar, Mobile Bottom Navigation 5 nút (1 hàng gọn từ `320px`), Light/Dark/System theme chuẩn WCAG 2.2 AA, Command Palette `Ctrl+K` tiếng Việt có/không dấu.
- **Storage & Migration:** IndexedDB `MechaHubDB` v1 (`js/core/db.js`, `js/core/repositories.js`) với metadata chuẩn `{id, createdAt, updatedAt, deletedAt, revision, deviceId}`, fallback `MemoryDatabase`, `StorageQuotaError`, migration 8 bước idempotent từ `localStorage` (`js/core/migration.js`, kiểm thử tới `10.000` bản ghi), Backup/Restore có SHA-256 checksum + preview + Merge/Replace + rollback (`js/core/backup.js`).
- **Sync & Security:** Tombstone xóa không hồi sinh, conflict detection (`syncConflicts`), deterministic merge, clock skew guard, exponential backoff retry, E2EE v2 `AES-256-GCM` nghiêm ngặt, Session-only secrets (`js/core/secrets.js`), `POST /api/tts` + `Cache-Control: private, no-store`, strict CSP/SSRF/XSS/HEAD/rate-limit.
- **Engineering Tools Pro (100% Offline):** 25 calculator chuyên sâu chia 8 miền (`js/calculators/`) + mô phỏng tương tác 2D SVG Robot 2R/SCARA + biểu đồ hồi quy SVG + thư viện 14 linh kiện có nguồn datasheet chính thức (`docs/TECHNICAL_REFERENCES.md`).
- **Personal Engineering Workspace:** Project Workspace (9 template + task + log + BOM Manager CSV), Repair Studio (quy trình 11 bước + điểm đo + bảo hành + cảnh báo điện áp cao + kho pan bệnh 8 nhóm), Engineering Knowledge Base (75 thẻ đã xác minh / 18 nhóm + Spaced Repetition), Technical News & Podcast (dedupe URL + `gnewsTerms` động + giới hạn 2 worker nền).
- **Backend Local:** `server.py` (Python 3 + SQLite3 WAL `.data/mechahub_sync.db` + `request_queue_size = 128` + `do_HEAD` guard + sliding-window rate limiter + E2EE v2 + `POST /api/tts` + `/api/health`).
- **Backend Cloud:** `cloudflare/worker.js` (strict E2EE v2 + `expectedRevision -> 409` + per-IP rate limiter + `POST /api/tts` không public cache + `HEAD /api/* -> 405`).
- **PWA:** `manifest.json` (`MechaHub – Personal Engineering Workspace`, v2.0.0), `sw.js` (`mechahub-shell-v2.0.0`, precache theo lô 6 file, banner cập nhật an toàn không reload đột ngột).

## 3. Danh sách module chính

| Nhóm | Đường dẫn | Vai trò |
|---|---|---|
| Core & Storage | `js/core/{db,repositories,migration,sync-engine,backup,secrets,search}.js` | IndexedDB, Repositories, Migration, Sync E2EE, Backup SHA-256, Session Secrets, Global Search `Ctrl+K` |
| Calculators Pro | `js/calculators/{registry,electronics,motion,robotics,plc,motor,measurement,cnc,embedded}.js` | 25 công thức Cơ điện tử thuần offline + 2R/SCARA FK/IK + Modbus CRC-16 + STM32 Timer |
| Workspace UI | `js/modules/{dashboard,tools-pro,projects,repair-studio,knowledge}.js` | 12 Widget Dashboard, Tools Pro Studio SVG, Projects+BOM, Repair 11 bước, Knowledge Base |
| Legacy & Services | `js/{app,storage,utils,telemetry,feeds,tts,tools,notes,settings,theme-init}.js` | Boot, Telemetry, RSS/GitHub/AI, TTS đa nguồn, Legacy Lab Tools, Notes & Settings |
| Verified Data | `js/data/{sparks,pinouts,parts,repair}.js` | 75 sparks, Pinout boards/connectors, 14 linh kiện có nguồn datasheet, bảng mã lỗi E0–E8 |
| Backends & Scripts | `server.py`, `cloudflare/worker.js`, `setup-env.ps1`, `run-dev.ps1`, `test-all.ps1`, `build.ps1`, `run-production.ps1`, `deploy-cloudflare.ps1`, `.env.example` | Chạy local, test toàn diện, build phát hành, triển khai Cloud |
| Docs & Reports | `AGENTS.md`, `PROJECT_STATE.md`, `CHANGELOG.md`, `README.md`, `docs/{ARCHITECTURE,ROADMAP,KNOWN_ISSUES,SKILL_INVENTORY,TECHNICAL_REFERENCES,TEST_REPORT,SECURITY_REPORT,PERFORMANCE_REPORT}.md` | Hồ sơ kiến trúc, tài liệu chuyển giao & báo cáo QA/Security/Performance |

## 4. Kết quả kiểm thử mới nhất (2026-12-14)

- **ESLint (`npm.cmd run qa:lint`):** `0 errors, 0 warnings`
- **Prettier (`npm.cmd run qa:format`):** `PASS`
- **Vitest Unit, Regression & Stress (`npm.cmd run qa:unit`):** **`66 / 66 PASS`** (9 files, `847 ms`; stress 31.000 bản ghi `262.7 ms`, merge 10k `48 ms`, backup/restore 1k `27.7 ms`, 1.000 chu kỳ FK+IK+CRC `15.3 ms`)
- **Playwright E2E, Security, Multi-Viewport & Accessibility (`npm.cmd run qa:e2e`):** **`19 / 19 PASS`, `0 FAILED`** (1 desktop-only multi-viewport test skipped trên mobile; 0 axe violations trên cả Dark & Light, cả Desktop & Mobile; 6 độ phân giải `320×568`..`1920×1080` không tràn ngang, `#tabbar` 1 hàng `< 85px`)
- **Dependency Audit (`npm.cmd audit`):** **`0 vulnerabilities`**
- **Lighthouse Desktop:** Performance **`99`**, Accessibility **`100`**, Best Practices **`96`**, SEO **`100`**, FCP **`335 ms`**, LCP **`766 ms`**, CLS **`0.0016`**, TBT **`0 ms`**
- **Lighthouse Mobile (Slow 4G giả lập):** Performance **`86`**, Accessibility **`100`**, Best Practices **`96`**, SEO **`100`**, FCP **`1272 ms`**, LCP **`3977 ms`**, CLS **`0.0175`**, TBT **`149 ms`**
- **Build & Packaging (`.\build.ps1`):**
  - `dist/`: `43 files`, `953,464 bytes` (0 file backend/cache/log; đã chạy thử trực tiếp từ `dist/` với 0 `pageerror`)
  - `release/MechaHub-v2.0.0.zip`: `305,850 bytes` (`43 entries`, `0 leaked entries`)
  - **SHA-256:** `d01e077919e5891f738d1ff7f87e99e6c2d5aed69d31deb0542673248f8d1a3f`

## 5. Quyết định kỹ thuật quan trọng

1. Giữ **Vanilla JS ES Modules** (0 framework, 0 runtime dependencies).
2. Toàn bộ dữ liệu nghiệp vụ chuyển sang **IndexedDB (`MechaHubDB`)** kèm migration tự động idempotent từ `localStorage` và không có giới hạn cắt 500 bản ghi.
3. Máy chủ local `server.py` lưu sync bền vững trong **SQLite3 WAL** (`.data/mechahub_sync.db`) và đặt `request_queue_size = 128` để chịu tải tải song song ES Modules + SW precache trên Windows.
4. Cưỡng bức **E2EE v2 (`AES-256-GCM`)** trên cả Client, Local Server và Cloudflare Worker; `POST /api/tts` với `Cache-Control: private, no-store`.
5. Lazy-load toàn bộ 6 module workspace phụ và 4 kho dữ liệu tìm kiếm (`search.js`), giữ `<h1>` tĩnh trên Dashboard để đạt LCP `766 ms` và Lighthouse Performance `99/100`.

## 6. Lỗi đã sửa / Tồn đọng

- **Đã sửa 100% các lỗi đã xác minh:** `ISS-001` → `ISS-020` (tất cả lỗi Phase 0), `QA-BUG-01` → `QA-BUG-06` (tất cả lỗi phát hiện trong Independent QA). Không còn lỗi Critical hoặc High nào chưa xử lý.
- **Mục `UNVERIFIED` minh bạch:** Kiểm thử trên thiết bị vật lý thật (iOS Safari / Android Chrome) và triển khai Cloudflare Production thực tế (chưa deploy khi chưa có sự cho phép của chủ dự án). Chi tiết tại `docs/KNOWN_ISSUES.md` và `docs/TEST_REPORT.md`.

## 7. Các lệnh build, test và chạy WEB (Windows PowerShell)

```powershell
# Chạy chế độ phát triển cục bộ (http://127.0.0.1:5173)
.\run-dev.ps1

# Chạy toàn bộ bộ kiểm thử (ESLint, Vitest 66 tests, build dist, Playwright 19 E2E/Security/A11y)
.\test-all.ps1

# Đóng gói bản phát hành sạch dist/ + release/MechaHub-v2.0.0.zip + SHA-256
.\build.ps1

# Chạy Local Production Mode
.\run-production.ps1

# Triển khai Cloudflare (chỉ chạy khi chủ dự án cho phép và đã cấu hình wrangler/secrets)
.\deploy-cloudflare.ps1
```

## 8. Công việc tiếp theo (Khi chủ dự án yêu cầu)

1. Chủ dự án kiểm tra thực tế trên iPhone (Safari PWA) & Android (Chrome PWA) để đóng 2 mục `UNVERIFIED`.
2. Khi được cho phép triển khai Cloud, thiết lập secrets theo `.env.example` và chạy `.\deploy-cloudflare.ps1`.
3. Đề xuất tương lai (**Phase 5 — chỉ triển khai khi được yêu cầu**): Cloudflare Durable Objects cho strict multi-device sync, gói minify/HTTP2 tùy chọn cho Mobile 4G, mở rộng Knowledge Base theo từng chuyên đề có kiểm chứng, xuất báo cáo PDF/Markdown cho đồ án & phiếu sửa chữa.

## 9. Hướng dẫn tiếp tục dành cho AI Agent khác

Khi tiếp quản dự án, đọc theo đúng thứ tự:
1. `PROJECT_STATE.md`
2. `AGENTS.md`
3. `docs/ARCHITECTURE.md`
4. `docs/KNOWN_ISSUES.md`

Luôn chạy `. .\setup-env.ps1` trước khi gọi `node`/`npm.cmd`. Không đụng vào `Web-Development-Toolkit/`, `web-bantin-chatgpt.zip`, `.data/`; không triển khai Phase 5 hoặc deploy production nếu chưa có yêu cầu rõ ràng của chủ dự án.
