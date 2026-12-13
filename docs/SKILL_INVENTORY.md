# Skill Inventory & Capability Matrix — MechaHub v2.0.0

- **Cập nhật:** 2026-12-14
- **Phạm vi:** Kiểm kê thực tế các Skills, Plugins và công cụ có sẵn trong môi trường workspace `d:\LAPTRINH\WEB\web-bantin`.
- **Nguyên tắc:** Không cài trùng skill có sẵn, không nạp toàn bộ nội dung skills cùng lúc, chỉ kích hoạt đúng skill theo phase đang thực hiện.

## 1. Bảng ánh xạ năng lực yêu cầu vs Thực tế có sẵn

| Nhóm năng lực yêu cầu | Skill / Công cụ thực tế có sẵn | Nguồn | Trạng thái | Phase áp dụng | Lý do sử dụng |
|---|---|---|---|---|---|
| Superpowers (Planning, Debugging, TDD, Verification) | `brainstorming`, `writing-plans`, `executing-plans`, `systematic-debugging`, `test-driven-development`, `verification-before-completion`, `requesting-code-review` | Plugin global `superpowers` | **Đã có** | Phase 0–4, QA | Lập kế hoạch từng phase, TDD cho công thức kỹ thuật & storage/sync, kiểm chứng bằng chứng trước khi nghiệm thu |
| UI/UX Pro Max | `ui-ux-pro-max`, `frontend-design`, `design-system`, `ui-styling` | Workspace `.agents/skills/` | **Đã có** | Phase 2 | Thiết kế hệ thống Design Token Engineering Workspace chuyên nghiệp, Light/Dark, Desktop Sidebar + Mobile Bottom Nav |
| JavaScript / Web Development | `best-practices`, `mechatronics-morning-pwa` + Node.js v26.13.1, ESLint v10, Prettier v3, Vitest v5 | Workspace `.agents/skills/` & `nodejs/` | **Đã có** | Phase 1–4 | Phát triển Vanilla JS ES Modules thuần, linting, formatting, unit tests |
| PWA / Service Worker | `mechatronics-morning-pwa`, `web-quality-audit`, `performance` | Workspace `.agents/skills/` | **Đã có** | Phase 2, QA | Nâng cấp Service Worker cache versioning, offline fallback, update flow an toàn không mất dữ liệu đang nhập |
| IndexedDB / Database | Không có skill riêng tên `indexeddb` — sử dụng trực tiếp chuẩn W3C IndexedDB API + `property-based-testing` / Vitest | Built-in Web API + Workspace | **Thiếu skill chuyên biệt (không cần cài thêm)** | Phase 1 | Xây dựng Repository Layer, Transaction, Migration idempotent, Backup/Restore checksum trên IndexedDB thuần |
| Cloudflare Workers | `cloudflare`, `workers-best-practices` | Workspace `.agents/skills/` | **Đã có** | Phase 1, Release | Cứng hóa `cloudflare/worker.js`, kiểm soát E2EE payload, rate limiting, đánh giá KV vs Durable Objects |
| Python Backend | Python 3.10.11 + SQLite3 (stdlib) + `code-security` | System / Workspace | **Đã có** | Phase 1, Release | Chuyển lưu trữ sync của `server.py` sang SQLite bền vững, vá `do_HEAD`, bổ sung rate limiting |
| Web Security / OWASP | `code-security`, `audit-context-building`, `differential-review`, `sharp-edges`, `insecure-defaults` | Workspace `.agents/skills/` | **Đã có** | Phase 0, 1, QA | Audit OWASP, E2EE AES-256-GCM, SSRF, XSS, CSP, rate limiting, session-only key storage |
| Playwright (E2E & UI Testing) | `@playwright/test` v1.65.1, `@axe-core/playwright` v4.14.1, `.browsers/` Chromium | Workspace `node_modules/` & `.browsers/` | **Đã có** | Phase 0–4, QA | Kiểm thử E2E đa viewport (320px–1920px), Light/Dark, a11y axe-core, regression & security E2E |
| Accessibility | `accessibility`, `@axe-core/playwright` | Workspace `.agents/skills/` & `node_modules/` | **Đã có** | Phase 2, QA | Kiểm toán WCAG 2.2, tương phản màu Light/Dark, điều hướng bàn phím, focus state |
| Performance Optimization | `performance`, `core-web-vitals`, `lighthouse` v13.6.0 | Workspace `.agents/skills/` & `node_modules/` | **Đã có** | Phase 2, 3, QA | Lazy loading, dynamic import, pagination/virtualization, đo LCP/CLS/INP & Lighthouse |
| Robotics / Mechatronics | `mechatronics-morning-pwa` + tài liệu kỹ thuật chuẩn (IPC-2221, IEC, IEEE-754, Modbus Spec, ST RM0008, Craig/Spong Robotics) | Workspace + Tài liệu chuẩn | **Đã có (nền tảng)** | Phase 3, 4 | Xác minh công thức cơ điện tử, FK/IK 2R & SCARA, Encoder/UNIT/DPOS, PLC, STM32 Timer, thống kê đo lường |
| Software Architecture | `audit-context-building`, `best-practices` | Workspace `.agents/skills/` | **Đã có** | Phase 0–4 | Tách module pure calculators, repository layer, sync engine, services, tránh file nguyên khối lớn |
| Code Review | `requesting-code-review`, `receiving-code-review`, `differential-review` | Superpowers + Workspace | **Đã có** | Sau mỗi Phase, QA | Kiểm tra diff, phát hiện regression và đảm bảo chất lượng trước khi tạo checkpoint |

## 2. Công cụ & Runtime kiểm kê thực tế trong môi trường

- **Node.js (portable):** `v26.13.1` tại `nodejs/node.exe` (`npm 11.20.0`)
- **Python:** `Python 3.10.11` (có `sqlite3` stdlib, `edge_tts` khả dụng trên `server.py`)
- **Git:** `2.52.0.windows.1`
- **Test & QA Stack (có sẵn trong `package.json`):**
  - `vitest` `^5.1.2`
  - `@playwright/test` `^1.65.1` (Chromium cài sẵn trong `.browsers/`)
  - `@axe-core/playwright` `^4.14.1`
  - `lighthouse` `^13.6.0`
  - `eslint` `^10.16.0`
  - `prettier` `^3.10.1`

## 3. Kết luận quản lý Skill

- **Không cần cài thêm** skill hay dependency bên ngoài nào để tránh phình repo và xung đột.
- Toàn bộ skill cần thiết đã sẵn có ở cấp workspace (`.agents/skills/`) và plugin `superpowers`.
- Chiến lược tối ưu token: chỉ đọc từng `SKILL.md` ngay trước phase sử dụng (ví dụ: `code-security` & `workers-best-practices` trước Phase 1; `ui-ux-pro-max` & `accessibility` trước Phase 2; `performance` trước tối ưu & QA).
