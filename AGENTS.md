# AGENTS.md — Hướng dẫn làm việc và chuyển giao cho AI Agent

## 1. Tài liệu đọc bắt buộc khi tiếp quản dự án

Theo đúng thứ tự ưu tiên (không phân tích lại toàn bộ repo nếu thông tin đã chính xác):
1. `PROJECT_STATE.md` — Nguồn thông tin chính thức duy nhất về trạng thái hiện tại.
2. `AGENTS.md` — Quy ước làm việc, lệnh chạy/test và quy tắc an toàn.
3. `docs/ARCHITECTURE.md` — Kiến trúc module, lưu trữ IndexedDB, đồng bộ E2EE và backend.
4. `docs/KNOWN_ISSUES.md` — Danh sách lỗi đã xác minh, đã sửa và tồn đọng.

## 2. Môi trường & Lệnh chuẩn (Windows PowerShell)

Dự án dùng Node.js portable tại `nodejs/` và Chromium Playwright tại `.browsers/`.

```powershell
# Khởi tạo PATH Node.js trong phiên PowerShell
. .\setup-env.ps1

# Chạy Unit Test (Vitest)
npm.cmd run qa:unit

# Chạy Lint & Format check
npm.cmd run qa:lint
npm.cmd run qa:format

# Build bản phát hành tĩnh sạch vào dist/
npm.cmd run build:dist

# Chạy máy chủ Local Development (port 5173 mặc định, 8765 cho E2E)
python server.py

# Chạy toàn bộ E2E Playwright (yêu cầu server.py chạy tại 127.0.0.1:8765)
npm.cmd run qa:e2e
```

## 3. Quy tắc kỹ thuật bắt buộc

1. **Giữ Vanilla JS ES Modules** — Không thêm framework nặng (React/Next/Angular) hay runtime dependency không cần thiết.
2. **Bảo vệ dữ liệu người dùng** — Mọi dữ liệu nghiệp vụ lưu trong IndexedDB qua `js/core/repositories.js` với metadata chuẩn `{id, createdAt, updatedAt, deletedAt, revision, deviceId}`. Không dùng giới hạn cắt mảng âm thầm.
3. **Bảo mật mặc định** — Mọi dữ liệu render qua `esc()`, mọi link qua `safeHttpUrl()`, không lưu secret trong bản export mặc định, không truyền nội dung nhạy cảm qua URL query string, luôn xác thực E2EE v2 envelope ở server/worker.
4. **Chính xác kỹ thuật** — Không tự bịa thông số datasheet/pinout; mọi công thức phải có kiểm tra miền xác định, đơn vị, điều kiện áp dụng, nguồn tham chiếu (`docs/TECHNICAL_REFERENCES.md`) và unit test độc lập.
5. **Không phá hủy Git / dữ liệu cục bộ** — Không đụng vào `Web-Development-Toolkit/`, `web-bantin-chatgpt.zip`, không xóa test để đạt PASS, không deploy production nếu chưa được chủ dự án cho phép.
6. **Cập nhật trạng thái** — Sau mỗi nhiệm vụ hoặc phase hoàn thành, cập nhật `PROJECT_STATE.md` và tạo Git checkpoint (chỉ stage các file mã nguồn & tài liệu hợp lệ).

## 4. Thông tin phát hành

- **Product:** MechaHub
- **Full Name:** MechaHub – Personal Engineering Workspace
- **Version:** 2.0.0
- **Author:** DoHieu
- **Copyright:** © 2026 DoHieu
