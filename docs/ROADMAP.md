# Roadmap Triển khai — MechaHub v2.0.0

**Phạm vi:** Phase 0 → Phase 4 + Independent QA + Release Packaging.
**Ngoài phạm vi:** Phase 5 (không triển khai khi chưa có yêu cầu).

## Phase 0 — Project Audit & Baseline *(Đang hoàn tất)*
- [x] Kiểm kê cấu trúc repository, toolchain, skills (`docs/SKILL_INVENTORY.md`)
- [x] Xác minh thực tế 13/13 vấn đề từ audit trước + phát hiện bổ sung (`docs/KNOWN_ISSUES.md`)
- [x] Thiết lập baseline test (Unit 29/29, Lint 0 lỗi, Format OK, Build dist 552 KB, E2E)
- [x] Bảo toàn thay đổi chưa commit của người dùng (`.gitignore`) và thiết lập tài liệu quản trị trạng thái (`PROJECT_STATE.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`)

## Phase 1 — Stability, Database & Security *(Ưu tiên cao nhất)*
- [ ] Xây dựng `js/core/db.js` (IndexedDB schema v1, transactions, indexes, quota monitoring)
- [ ] Xây dựng `js/core/repositories.js` (Repository Layer cho tất cả domain stores, metadata chuẩn `{id, createdAt, updatedAt, deletedAt, revision, deviceId}`)
- [ ] Xây dựng `js/core/migration.js` (Migration tự động & idempotent `localStorage` → IndexedDB có backup, verify count/ID/metadata, rollback, test 0/1/500/501/1.000/10.000 bản ghi)
- [ ] Nâng cấp Sync Engine (`js/core/sync-engine.js`): Tombstone, conflict detection, deterministic merge, clock skew guard, exponential backoff retry, offline queue
- [ ] Nâng cấp Backup & Restore (`js/core/backup.js`): Export toàn bộ / theo module, Import v1 & v2 không cắt 500 bản ghi, SHA-256 checksum, preview, Merge/Replace có xác nhận, rollback khi lỗi, loại trừ secret mặc định
- [ ] Nâng cấp Bảo mật (`js/core/secrets.js`, `server.py`, `cloudflare/worker.js`, `js/tts.js`):
  - Session-only API key & syncCode mode
  - `server.py`: SQLite persistence cho `/api/sync`, vá `do_HEAD`, cưỡng bức E2EE v2 payload, rate limiting, hỗ trợ `POST /api/tts`
  - `cloudflare/worker.js`: cưỡng bức E2EE v2 payload, optimistic revision check (`409`), rate limiting, `POST /api/tts` không public cache
- [ ] Sửa công thức kỹ thuật hiện có (`calcBattery`, `calcBatteryPack` nguyên dương; `calcVoltageDrop` cảnh báo vật lý; validate `NaN`/`Infinity`/âm/0)
- [ ] Regression tests đầy đủ cho mọi lỗi Phase 1 + Git checkpoint

## Phase 2 — Professional UX/UI & PWA
- [ ] Xây dựng Design System chuẩn Engineering Workspace (Light/Dark/System, contrast WCAG AA, tokens, empty/error/loading/skeleton/focus states)
- [ ] Desktop Layout: Topbar + Collapsible Sidebar + Full-width Responsive Main Workspace (gỡ bỏ giới hạn 720px), ghi nhớ layout, phím tắt
- [ ] Mobile Layout: Bottom Navigation tối ưu 1 tay, touch target ≥ 44px, safe-area, hoạt động sạch từ 320px
- [ ] Dashboard cá nhân hóa: 12 widget (Thời tiết, AQI, Bản tin, Kiến thức trong ngày, Công cụ yêu thích, Công cụ gần đây, Dự án, Việc cần làm, Lịch sử tính toán, Sổ sửa chữa, Podcast, Trạng thái đồng bộ) với ẩn/hiện, sắp xếp, ghim, reset
- [ ] Global Search & Command Palette (`Ctrl + K`): tìm xuyên suốt mọi module, tiếng Việt có dấu & không dấu, điều hướng bàn phím
- [ ] Nâng cấp PWA (`manifest.json`, `sw.js`): Cache versioning v2.0.0, thông báo cập nhật an toàn không reload đột ngột mất form, recovery khi cache lỗi

## Phase 3 — Engineering Tools Pro
- [ ] Tách pure calculation modules trong `js/calculators/` với metadata chuẩn (công thức, biến, đơn vị, điều kiện áp dụng, ví dụ, kết quả từng bước, copy, lịch sử, nguồn tham chiếu)
- [ ] 3.1 Electronics (18 công cụ đầy đủ)
- [ ] 3.2 Servo & Motion Control (Encoder, Quadrature, Electronic Gear, Gearbox, Ball/Lead Screw, Belt, UNIT/DPOS phân biệt rõ quy ước, Motion Profile)
- [ ] 3.3 Robotics: Robot 2R & SCARA (FK, IK Elbow Up/Down, Workspace 2D SVG/Canvas tương tác kéo slider, Joint Limits, Jacobian, Singularity, Reachability, FK→IK→FK test)
- [ ] 3.4 PLC & Automation (Analog 0–10V / 4–20mA / custom raw, Timer/Counter/Scan, Bin/Dec/Hex/Bit/Word/DWord, Modbus Register & CRC16, Endianness, IEEE-754)
- [ ] 3.5 Motor & VFD (Sync Speed, Slip, Freq/RPM, Poles, Torque, Mech/Elec Power, Gearbox, Efficiency)
- [ ] 3.6 Measurement & Research (Mean, Median, Sample/Pop StdDev, Abs/Rel Error, MAE, RMSE, Repeatability, Linear Regression, R², Residuals, dán Excel / import-export CSV, biểu đồ SVG)
- [ ] 3.7 CNC & Mechanical (Cutting Speed, Spindle RPM, Feed Rate, Chip Load, Gear/Pulley, Screw Lead, Torque, Mechanical Unit Converter, G-code Reference)
- [ ] 3.8 Embedded Systems (STM32 Timer Clock/APB/PSC/ARR, PWM, UART Baud, ADC Ref/Resolution, I2C Addr, SPI Clock, Register Bits, ESP32 Timing)
- [ ] 3.9 Pinout & Component Library mở rộng chuẩn xác (Datasheet refs, điều kiện đo, Abs Max, không bịa thông số)
- [ ] Tài liệu nguồn tham chiếu `docs/TECHNICAL_REFERENCES.md` + bộ unit test độc lập

## Phase 4 — Personal Engineering Workspace
- [ ] 4.1 Project Workspace (CRUD, nhân bản, archive, xóa có xác nhận, 9 templates, nhật ký, task, BOM, chi phí, đính kèm, link GitHub, kết quả đo, lịch sử tính toán)
- [ ] 4.2 BOM Manager (Part Number, Qty, Unit Price, Total, Supplier, Datasheet, Purchase/Stock status, Alternative, CSV Import/Export, liên kết Project)
- [ ] 4.3 Repair Studio (Quy trình 11 bước, ảnh, điểm đo, mã lỗi phân biệt theo hãng/model, bảo hành, lưu ca sửa thành kiến thức, cảnh báo an toàn điện áp cao, thư viện ca mẫu)
- [ ] 4.4 Engineering Knowledge Base (tổ chức lại 75 thẻ chuẩn hóa theo 18 chủ đề, bookmark, đã học, lọc độ khó, lịch sử học, ôn tập ngắt quãng cơ bản)
- [ ] 4.5 Technical News & Podcast (RSS deduplication, chuẩn hóa URL, bookmark, read/unread, cache offline, retry, nguồn yêu thích, sửa bug `gnewsTerms`, điều khiển podcast & hủy request)

## Independent QA, Performance & Release
- [ ] Kiểm thử độc lập trên bản build `dist/`: Functional, Regression, Negative/Edge, UI/UX (6 viewports + Light/Dark + screenshots), Security, Stress (10.000 bản ghi), Công thức kỹ thuật
- [ ] Báo cáo: `docs/TEST_REPORT.md`, `docs/SECURITY_REPORT.md`, `docs/PERFORMANCE_REPORT.md`
- [ ] Chuẩn hóa Windows scripts (`setup-env.ps1`, `run-dev.ps1`, `test-all.ps1`, `build.ps1`, `run-production.ps1`, `deploy-cloudflare.ps1`), `.env.example`, `README.md`, `CHANGELOG.md`
- [ ] Đóng gói `dist/` và `release/MechaHub-v2.0.0.zip` + SHA-256
