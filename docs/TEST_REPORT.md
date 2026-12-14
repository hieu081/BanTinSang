# Báo cáo Kiểm thử Độc lập (Independent QA Test Report) — MechaHub v2.0.0

- **Product:** MechaHub – Personal Engineering Workspace
- **Version:** 2.0.0
- **Author:** DoHieu (`© 2026 DoHieu`)
- **Ngày hoàn tất kiểm thử:** 2026-12-14
- **Môi trường kiểm thử:**
  - OS: Windows (PowerShell 5.1)
  - Node.js: Portable `v26.13.1` / npm `11.20.0`
  - Unit & Stress Runner: Vitest `5.1.2`
  - Browser E2E & Accessibility: Playwright `1.65.1` (Chromium Headless `159.0.8154.6`, `@axe-core/playwright`)
  - Local Backend: `server.py` (Python 3 + SQLite3 WAL + `edge_tts=True`) tại `127.0.0.1:8765`
  - Built Artifact Verification: `dist/` phục vụ độc lập qua `python -m http.server 8766 --directory dist` và đóng gói `release/MechaHub-v2.0.0.zip`

---

## 1. Tổng hợp kết quả (Test Summary)

| Hạng mục | Total | PASS | FAIL | BLOCKED | UNVERIFIED | NOT APPLICABLE |
|---|---:|---:|---:|---:|---:|---:|
| Static Analysis (ESLint + Prettier) | 2 | 2 | 0 | 0 | 0 | 0 |
| Unit & Regression Tests (Phase 0–4) | 65 | 65 | 0 | 0 | 0 | 0 |
| Stress & Dataset Scale Tests (31.000 bản ghi) | 1 | 1 | 0 | 0 | 0 | 0 |
| E2E Functional, Offline & Multi-Viewport (Playwright) | 11 | 11 | 0 | 0 | 0 | 1* |
| Security E2E Verification (Desktop + Mobile) | 8 | 8 | 0 | 0 | 0 | 0 |
| Accessibility WCAG 2.2 AA (`axe-core`, Dark + Light) | 4 | 4 | 0 | 0 | 0 | 0 |
| Build, Packaging & Built-Artifact Smoke (`dist/` + ZIP) | 4 | 4 | 0 | 0 | 0 | 0 |
| Lighthouse Performance / A11y / SEO / BP Audits | 2 | 2 | 0 | 0 | 0 | 0 |
| Physical Device & Cloud Production Deploy | 3 | 0 | 0 | 0 | 3 | 0 |
| **TỔNG CỘNG** | **100** | **97** | **0** | **0** | **3** | **1\*** |

> \* Ghi chú: Trong Playwright có 1 test (`Multi-viewport responsive check 320px..1920px`) chỉ chạy trên project `desktop` và cố ý `test.skip()` trên project `mobile` vì bản thân test đã quét cả 6 độ phân giải di động, tablet và desktop; do đó được phân loại `NOT APPLICABLE` ở cột Mobile (19 passed, 1 skipped, 0 failed).

---

## 2. Danh sách Test Case chi tiết

| Test ID | Module | Test Case | Expected Result | Actual Result | Status | Evidence | Severity | Root Cause / Retest |
|---|---|---|---|---|---|---|---|---|
| QA-STATIC-01 | Lint | `npm run qa:lint` (`eslint js sw.js`) | 0 errors, 0 warnings | 0 errors, 0 warnings | **PASS** | `.\test-all.ps1` | High | — |
| QA-STATIC-02 | Format | `npm run qa:format` (`prettier --check`) | Toàn bộ file khớp chuẩn | `All matched files use Prettier code style!` | **PASS** | `.\test-all.ps1` | Low | — |
| QA-UNIT-01 | Storage / IndexedDB | CRUD + metadata chuẩn + `StorageQuotaError` + `MemoryDatabase` | Không mất bản ghi, ném lỗi quota rõ ràng | 7/7 pass trong `phase1-storage-sync.test.mjs` | **PASS** | `tests/unit/phase1-storage-sync.test.mjs` | Critical | — |
| QA-UNIT-02 | Migration | Migration `localStorage` → IndexedDB với 0, 1, 500, 501, 1.000, 10.000 bản ghi & idempotent | Giữ nguyên số lượng, ID, `updatedAt`, chạy lại không nhân bản | 10.000 bản ghi migrate 457 ms, idempotent PASS | **PASS** | `tests/unit/phase1-storage-sync.test.mjs` | Critical | Sửa `ISS-003`, `ISS-004` |
| QA-UNIT-03 | Sync Engine | Tombstone xóa, conflict detection, deterministic merge, clock skew, E2EE v2 validation, backoff | Dữ liệu xóa không hồi sinh; xung đột ghi vào `syncConflicts`; plaintext bị từ chối | 11/11 sync/backup/secrets tests PASS | **PASS** | `tests/unit/phase1-storage-sync.test.mjs` | Critical | Sửa `ISS-001`, `ISS-002`, `ISS-005` |
| QA-UNIT-04 | Backup & Restore | Export toàn bộ & theo module (không lộ secret), SHA-256 checksum, preview, Merge/Replace + rollback | >500 bản ghi đầy đủ, checksum sai bị chặn, lỗi restore tự rollback | PASS | **PASS** | `tests/unit/phase1-storage-sync.test.mjs` | Critical | Sửa `ISS-003`, `ISS-004`, `ISS-008` |
| QA-UNIT-05 | Security Unit | `esc()`, `safeHttpUrl()`, `isStrictEncryptedPayload()`, AES-256-GCM tamper & wrong key | Chặn XSS/javascript:/data:, phát hiện sửa ciphertext & sai khóa | 7/7 tests PASS | **PASS** | `tests/unit/security.test.mjs` | Critical | — |
| QA-UNIT-06 | Legacy Lab Tools | Pin cell nguyên dương, sụt áp bất khả thi (`vDrop >= vSrc`), NaN/Infinity | Từ chối `3.5` cell, cảnh báo `severity: 'impossible'` khi sụt áp vượt nguồn | 7/7 tests PASS | **PASS** | `tests/unit/tools.test.mjs` | High | Sửa `ISS-011`, `ISS-012` |
| QA-UNIT-07 | Telemetry & TTS Utils | Độ ẩm/điểm sương, TTS voice whitelist, `mergeSyncPayloads` giữ key cục bộ | Đúng logic và không làm mất cấu hình cục bộ | 12/12 tests PASS | **PASS** | `tests/unit/telemetry-tts-utils.test.mjs` | Medium | Retest PASS sau sửa `mergeSyncPayloads` |
| QA-UNIT-08 | Data Integrity | Kiểm tra 75 thẻ kiến thức, bảng linh kiện, pinout, mã lỗi | Đủ trường bắt buộc, không trùng ID | 3/3 tests PASS | **PASS** | `tests/unit/data-integrity.test.mjs` | Medium | — |
| QA-UNIT-09 | UX & Search | `normalizeVi()` tiếng Việt có/không dấu, xếp hạng độ liên quan & lịch sử, widget dashboard | Khớp chính xác không dấu/có dấu | 3/3 tests PASS | **PASS** | `tests/unit/phase2-ux-search.test.mjs` | Medium | — |
| QA-UNIT-10 | Engineering Tools Pro | Vector kiểm chuẩn độc lập: Electronics, Servo/ZMotion UNIT-DPOS, SCARA FK↔IK 2 nhánh + kỳ dị + ngoài tầm, PLC NAMUR NE43 + Modbus CRC-16 (`0xCDC5`), IEEE-754 (`0x42280000`), Motor/VFD, Sample `s` vs Pop `σ` + OLS $R^2$, CNC, STM32 Timer APB×2 | Sai số trong ngưỡng dung sai kỹ thuật, đúng vector tham chiếu | 10/10 suites PASS | **PASS** | `tests/unit/phase3-calculators.test.mjs` | High | Tham chiếu `docs/TECHNICAL_REFERENCES.md` |
| QA-UNIT-11 | Phase 4 Workspace | 9 template dự án, tính tổng tiền BOM chính xác, CSV import/export, 11 bước sửa chữa, phân loại 75 sparks / 18 nhóm, `canonicalizeFeedUrl` + RSS dedupe | Không tạo dữ liệu mẫu lẫn dữ liệu thật, strip UTM/fbclid chính xác | 5/5 tests PASS | **PASS** | `tests/unit/phase4-workspace.test.mjs` | High | Sửa `ISS-020` & regex UTM |
| QA-STRESS-01 | Stress 31.000 bản ghi | 10.000 notes + 10.000 BOM + 1.000 projects + 10.000 repairs + merge 10k + backup/restore 1k + 1.000 vòng FK/IK/CRC | Không hỏng dữ liệu, không tràn RAM | 31k ghi `262.7 ms`, merge 10k `48.0 ms`, backup/restore 1k `27.7 ms`, 1k calc `15.3 ms` (`0.0153 ms/vòng`) | **PASS** | `tests/unit/qa-stress.test.mjs` | High | — |
| QA-E2E-01 | Full Functional (Desktop + Mobile) | SCARA FK↔IK + lưu lịch sử, Modbus CRC-16 (`C5 CD`), tạo Project SCARA + BOM (`240.000 ₫`), Repair Studio 11 bước + điểm đo (`312 VDC`), Knowledge Base lọc tiếng Việt + đánh dấu đã học, Offline mode | Toàn bộ luồng hoàn tất, 0 `pageerror` | PASS trên cả Desktop (`1366×768`) và Mobile (`390×844`) | **PASS** | `tests/e2e/qa-independent.spec.mjs` | Critical | Xem lỗi đã phát hiện & sửa mục 3 |
| QA-E2E-02 | Multi-Viewport (320..1920px) | Kiểm tra `320×568`, `360×800`, `390×844`, `768×1024`, `1366×768`, `1920×1080` không cuộn ngang & bottom nav 1 hàng (`< 85px`) | `scrollWidth <= innerWidth`, `#tabbar` cao `< 85px` | PASS cả 6 độ phân giải; `DCL 132 ms`, `Load 134 ms` | **PASS** | `tests/e2e/qa-independent.spec.mjs`, `reports/screenshots/viewport-*.png` | High | Sửa `.tabbar` 5 cột (`QA-BUG-04`) |
| QA-E2E-03 | Smoke & E2EE Sync (Desktop + Mobile) | Dashboard, Sidebar collapse, Command Palette `Ctrl+K`, lazy-load toàn bộ 8 view, 2-way E2EE sync API | 0 lỗi runtime, Desktop > 720px | PASS cả Desktop và Mobile | **PASS** | `tests/e2e/smoke.spec.mjs` | High | — |
| QA-SEC-01 | Security E2E (Desktop + Mobile) | CSP/Security headers, chặn `.git`/internal files qua `GET` & `HEAD`, chống SSRF, chặn query-string token, CSRF `text/plain`, TTS validation, DOM XSS, không lộ `syncCode` khi export, SW whitelist | Mọi vector tấn công bị chặn đúng mã trạng thái (`400/403/404/405/415`) | 8/8 tests PASS (4 Desktop + 4 Mobile) | **PASS** | `tests/e2e/security.spec.mjs` | Critical | — |
| QA-A11Y-01 | Accessibility (`axe-core`) | Quét WCAG 2.2 AA trên Dashboard, News, Tools Pro, Projects, Repair, Knowledge, Notes, Settings ở cả **Dark Mode** và **Light Mode** | 0 violations | 0 violations (Lighthouse A11y = `100/100` Desktop & Mobile) | **PASS** | `tests/e2e/smoke.spec.mjs`, `tests/e2e/qa-independent.spec.mjs` | High | Sửa 3 lỗi A11y (`QA-BUG-01..03`) |
| QA-BUILD-01 | Build & Release ZIP | `.\build.ps1` → `dist/` sạch + `release/MechaHub-v2.0.0.zip` + SHA-256 + kiểm tra 0 file nhạy cảm lọt vào ZIP + chạy thử trực tiếp `dist/` | 43 files sạch, 0 file backend/cache/log, 0 `pageerror` trên `dist/` | PASS (`DIST_COUNT=43`, `ZIP_ENTRIES=43`, `LEAKED_ENTRIES=0`, SCARA SVG hiển thị từ `dist/`) | **PASS** | `release/MechaHub-v2.0.0.zip.sha256` | High | Sửa `build.ps1` tránh lỗi `Write-Progress` headless |
| QA-PERF-01 | Lighthouse Audits | Lighthouse Desktop & Mobile (`--headless=new`) | Desktop Perf ≥ 95, A11y ≥ 95, LCP ≤ 2.5s, CLS ≤ 0.1 | Desktop: Perf **99**, A11y **100**, SEO **100**, BP **96**, LCP **766 ms**, CLS **0.0016**, TBT **0 ms**. Mobile (Slow 4G): Perf **86**, A11y **100**, CLS **0.0175**, TBT **149 ms** | **PASS** | `reports/lighthouse-desktop.json`, `reports/lighthouse-mobile.json` | High | Tối ưu lazy-load `search.js` + hero `<h1>` scale |
| QA-UNV-01 | Real Physical iOS Safari | Cài đặt PWA "Add to Home Screen", notch safe-area, bàn phím ảo trên iPhone thật | Hoạt động ổn định | Chưa có thiết bị iPhone vật lý trong môi trường kiểm thử | **UNVERIFIED** | Đã mô phỏng viewport `320×568` & `390×844` trên Chromium | Medium | Cần người dùng kiểm tra trên thiết bị thật |
| QA-UNV-02 | Real Physical Android Chrome | Cài đặt PWA, offline, Web Speech / Edge TTS trên Android thật | Hoạt động ổn định | Chưa có thiết bị Android vật lý trong môi trường kiểm thử | **UNVERIFIED** | Đã mô phỏng viewport `360×800` trên Chromium | Medium | Cần người dùng kiểm tra trên thiết bị thật |
| QA-UNV-03 | Live Cloudflare Production Deploy | Triển khai `cloudflare/worker.js` + Pages + KV/DO lên hạ tầng Cloudflare thật | Hoạt động với HTTPS & quota thật | Không tự deploy production khi chưa được chủ dự án cho phép | **UNVERIFIED** | Đã kiểm tra mã nguồn, rate-limit & E2EE validation của Worker | Medium | Chỉ deploy khi chủ dự án chạy `.\deploy-cloudflare.ps1` |

---

## 3. Lỗi phát hiện trong Independent QA & Kết quả Retest

Tất cả 6 lỗi phát hiện trong giai đoạn QA độc lập đã được xác định nguyên nhân gốc, viết regression test (hoặc bổ sung assertion), sửa và retest **PASS 100%**:

1. **`QA-BUG-01` (High — Local Server TCP Backlog Overflow):** `server.py` dùng `ThreadingHTTPServer` mặc định `request_queue_size = 5`. Khi Service Worker precache 38 tài nguyên đồng thời với lazy `import('./tools.js')`, Windows từ chối TCP SYN (`net::ERR_CONNECTION_REFUSED`).
   - **Fix:** Đặt `request_queue_size = 128`, `allow_reuse_address = True` trong `server.py`; precache theo lô 6 tài nguyên trong `sw.js`; giới hạn 2 worker nền trong `js/feeds.js`.
   - **Retest:** PASS (`19/19 E2E`).
2. **`QA-BUG-02` (High — WCAG Contrast trên `.btn.success` ở Light Mode):** Nút `.btn.success` ở Light Mode có độ tương phản `3.44:1` (`#03140e` trên `#047857`, dưới ngưỡng `4.5:1`).
   - **Fix:** Thêm `[data-theme='light'] .btn.success { color: #ffffff; }` (đạt `5.48:1`).
   - **Retest:** PASS (0 axe violations Light + Dark).
3. **`QA-BUG-03` (Medium — Keyboard Scrollable Region & Hidden Toast Contrast):** Danh sách bài học trong `js/modules/knowledge.js` thiếu `tabindex="0"` (`scrollable-region-focusable`); `.toast` khi ẩn thiếu `visibility: hidden` khiến axe bắt tương phản lúc fade-out.
   - **Fix:** Bổ sung `tabindex="0" role="region" aria-label="..."` trong `knowledge.js` và `visibility: hidden/visible` trong `css/styles.css`.
   - **Retest:** PASS.
4. **`QA-BUG-04` (High — Mobile Bottom Navigation 2 dòng ở 320px):** Phát hiện qua kiểm tra ảnh chụp thực tế `viewport-mobile-320.png`: `.tabbar` còn giữ `repeat(4, 1fr)` từ v1 khi có 5 nút khiến nút "Thêm" rớt xuống dòng 2.
   - **Fix:** Đổi `.tabbar` thành `grid-template-columns: repeat(5, minmax(0, 1fr))` và thêm regression test kiểm tra chiều cao `#tabbar < 85px` trên mọi viewport `< 960px`.
   - **Retest:** PASS (đã xác minh trực quan ảnh chụp mới `viewport-mobile-320.png`).
5. **`QA-BUG-05` (Medium — Mobile Grid Overflow trong `.workspace-cols`):** Bảng rộng trong `1fr` kéo dãn grid vượt 390px khiến nút bị đẩy ngoài viewport.
   - **Fix:** Đổi `1fr` thành `minmax(0, 1fr)` và đặt `min-width: 0` cho phần tử con.
   - **Retest:** PASS.
6. **`QA-BUG-06` (Medium — `build.ps1` lỗi `Write-Progress` ở PowerShell headless):** `Compress-Archive` gọi `Write-Progress` gây lỗi Win32 `0x5` trong console không tương tác.
   - **Fix:** Dùng `[System.IO.Compression.ZipFile]::CreateFromDirectory` kết hợp `$ProgressPreference = "SilentlyContinue"`.
   - **Retest:** PASS (`release/MechaHub-v2.0.0.zip` tạo thành công với SHA-256).

---

## 4. Bằng chứng ảnh chụp giao diện (Visual QA Screenshots)

Đã chụp và kiểm tra trực quan tại `reports/screenshots/`:
- `desktop-dashboard-dark.png` & `desktop-dashboard-light.png`
- `desktop-tools-pro-dark.png`
- `desktop-projects-dark.png`
- `desktop-repair-dark.png`
- `desktop-knowledge-dark.png`
- `viewport-mobile-320.png` (320×568 — đã xác nhận thanh điều hướng 1 hàng sắc nét)
- `viewport-tablet-768.png` (768×1024)
- `viewport-desktop-1920.png` (1920×1080)
