# MechaHub – Personal Engineering Workspace v2.0.0

**Author:** DoHieu | **Copyright © 2026 DoHieu**

**MechaHub** là không gian làm việc kỹ thuật **offline-first** (PWA, Vanilla ES Modules, 0 runtime dependencies) dành cho sinh viên, kỹ sư Cơ điện tử, kỹ thuật viên điện tử, lập trình viên nhúng và người nghiên cứu Robotics.

---

## Tính năng cốt lõi

1. **Lưu trữ IndexedDB & Đồng bộ E2EE v2:**
   - Toàn bộ dữ liệu nghiệp vụ lưu trong `IndexedDB` (`MechaHubDB`) với metadata chuẩn `{ id, createdAt, updatedAt, deletedAt, revision, deviceId }`, Tombstone chống hồi sinh dữ liệu đã xóa, phát hiện xung đột, migration tự động idempotent từ `localStorage` (kiểm thử tới 10.000 bản ghi).
   - Đồng bộ mã hóa đầu cuối **AES-256-GCM** (PBKDF2-HMAC-SHA256 100.000 vòng), hỗ trợ cả **Local SQLite (`server.py`)** bền vững qua restart và **Cloudflare Worker + KV**.
   - Sao lưu & khôi phục JSON kèm kiểm tra toàn vẹn **SHA-256**, xem trước (Preview), chế độ Merge/Replace có xác nhận và tự động hoàn tác khi lỗi.
   - Chế độ **Session-only API Keys** bảo vệ khóa trên máy dùng chung.

2. **Giao diện Engineering Workspace & PWA:**
   - Desktop: Topbar + Collapsible Sidebar (8 module) + Full-Width Responsive Grid (tới 1480px), phím tắt `Alt+1..8`, `Ctrl+K` Command Palette hỗ trợ tiếng Việt có dấu & không dấu.
   - Mobile: Bottom Navigation + Drawer tối ưu một tay, hỗ trợ màn hình từ 320px.
   - Dashboard cá nhân hóa 12 widget (ẩn/hiện, sắp xếp, ghim công cụ, reset).
   - Light / Dark / System theme đạt chuẩn tương phản WCAG AA; cập nhật PWA an toàn không làm mất dữ liệu đang nhập.

3. **Lab Tools Pro (100% Offline, có nguồn tham chiếu):**
   - **Electronics:** Ohm, Voltage Divider, Color/SMD/Cap Decoder, Series/Parallel N phần tử, Capacitance & $X_C$, RC/RL, LED, DC/AC 1–3 pha, Voltage Drop (cảnh báo vật lý), Battery Pack (nguyên dương), Battery Runtime, PCB IPC-2221, Shunt, ADC/DAC, Freq/Period, Buck/Boost CCM, Transformer.
   - **Servo & Motion Control:** Encoder PPR/CPR/Quadrature, Electronic Gear, Gearbox, Ball/Lead Screw, Belt Drive, ZMotion `UNIT`/`DPOS` tường minh, Trapezoidal Motion Profile.
   - **Robotics 2R & SCARA:** FK, IK (Elbow-Down & Elbow-Up), Workspace 2D SVG tương tác kéo slider, Joint Limits, Jacobian 2×2, Singularity Detection, SE(2).
   - **PLC & Automation:** Analog Scaling đa hãng (Siemens/Mitsubishi/12-bit/16-bit/Custom), 4–20mA NAMUR NE 43, Timer/Scan/HSC, Base/Bit, Endianness, Modbus Register & RTU CRC-16, IEEE-754 Float32.
   - **Motor & VFD, Measurement & Statistics** (Sample $s$ vs Pop $\sigma$, MAE, RMSE, OLS Regression + biểu đồ SVG + CSV), **CNC & Mechanical** (Vc/RPM/Feed/G-code), **Embedded** (STM32 Timer APB ×2, UART, I2C, SPI, Register Bits, ESP32 LEDC) & **Pinout/Component Library** có datasheet reference.

4. **Personal Engineering Workspace:**
   - **Project Workspace & BOM Manager:** 9 template Cơ điện tử, task, nhật ký kỹ thuật, BOM tính chi phí chính xác, Import/Export CSV.
   - **Repair Studio:** Quy trình sửa chữa 11 bước, điểm đo, bảo hành, cảnh báo an toàn điện áp cao, thư viện 8 nhóm ca sửa và lưu ca sửa thành kiến thức.
   - **Engineering Knowledge Base:** 75 thẻ đã xác minh tổ chức theo 18 chủ đề, bookmark, tiến độ học & ôn tập ngắt quãng (Spaced Repetition).
   - **Technical News & Podcast:** RSS deduplication, chuẩn hóa URL, lọc kỹ thuật thuần, cache offline & TTS đa nguồn (`POST /api/tts` riêng tư).

---

## Cài đặt & Chạy nhanh (Windows PowerShell)

Không cần quyền Administrator. Dự án dùng Node.js portable tích hợp sẵn tại `nodejs/` và Python 3.10+.

```powershell
# 1. Nạp biến môi trường Node.js portable (cho các lệnh test/build)
. .\setup-env.ps1

# 2. Chạy chế độ Local Development (http://127.0.0.1:5173, có SQLite sync + RSS/TTS proxy)
.\run-dev.ps1

# 3. Chạy toàn bộ bộ kiểm thử (ESLint + Vitest Unit/Stress + Build + Playwright E2E/Security/A11y)
.\test-all.ps1

# 4. Đóng gói bản build sạch dist/ và gói release/MechaHub-v2.0.0.zip kèm SHA-256
.\build.ps1

# 5. Chạy thử bản build production tĩnh (http://127.0.0.1:8080)
.\run-production.ps1
```

## Ba chế độ triển khai (Deployment Modes)

### A. Local Mode (Offline-First + SQLite)
Chạy `.\run-dev.ps1` (hoặc `python server.py`). Dữ liệu đồng bộ được lưu bền vững tại `.data/mechahub_sync.db` (tùy biến qua `.env.example`).

### B. Cloud Mode (Cloudflare Worker + Static Hosting / Pages)
1. Sao chép `.env.example` tham khảo cấu hình biến môi trường.
2. Cấu hình `KV Namespace` tên `SYNC_KV` trong `cloudflare/wrangler.jsonc` (hoặc trên Cloudflare Dashboard).
   - *Ghi chú nâng cao:* Cloudflare KV có tính chất eventual consistency (~60s). MechaHub bổ sung optimistic `expectedRevision` (`409 Conflict`) + tombstone merge phía client để chạy ổn định trên Free Tier. Nếu cần đồng bộ đa thiết bị đồng thời nghiêm ngặt (strict linearizable transactions), có thể nâng cấp binding `SYNC_KV` lên **Cloudflare Durable Objects (SQLite-backed)**.
3. Kiểm tra dry-run bằng `.\deploy-cloudflare.ps1` (mặc định không tự deploy production); khi sẵn sàng chạy `.\deploy-cloudflare.ps1 -DryRun:$false` hoặc triển khai thư mục `dist/` lên Cloudflare Pages / GitHub Pages.

### C. PWA Mode (Desktop & Mobile)
Mở ứng dụng qua HTTPS (hoặc `localhost`) và chọn **Cài đặt ứng dụng / Thêm vào màn hình chính**. Toàn bộ bộ công cụ kỹ thuật, Dự án, BOM, Repair Studio và Knowledge Base hoạt động 100% offline.

---

## Tài liệu kỹ thuật & Chuyển giao AI

- `PROJECT_STATE.md` — Trạng thái chính thức hiện tại của dự án
- `AGENTS.md` — Hướng dẫn tiếp quản cho AI Agent
- `docs/ARCHITECTURE.md` — Kiến trúc hệ thống & lưu trữ
- `docs/TECHNICAL_REFERENCES.md` — Công thức chuẩn, giả thiết & nguồn tham chiếu
- `docs/KNOWN_ISSUES.md` — Danh sách lỗi đã xác minh & khắc phục
- `docs/TEST_REPORT.md` — Báo cáo kiểm thử QA độc lập
- `docs/SECURITY_REPORT.md` — Báo cáo kiểm toán bảo mật
- `docs/PERFORMANCE_REPORT.md` — Báo cáo hiệu năng & benchmark
- `docs/SKILL_INVENTORY.md` — Kiểm kê Skills & công cụ
