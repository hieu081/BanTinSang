# Changelog — MechaHub

Tất cả các thay đổi đáng chú ý của dự án được ghi nhận tại đây.

## [2.0.0] — 2026-12-14
**MechaHub – Personal Engineering Workspace** (Author: DoHieu | © 2026 DoHieu)

### Phase 1 — Stability, Database & Security
- **IndexedDB & Repository Layer:** Xây dựng `js/core/db.js` (`MechaHubDB` v1) và `js/core/repositories.js` quản lý toàn bộ dữ liệu nghiệp vụ (`notes`, `bookmarks`, `projects`, `boms`, `repairs`, `panWiki`, `calcHistory`, `knowledgeProgress`, `newsCache`, `attachments`, `syncMeta`, `syncConflicts`) với metadata đồng bộ thống nhất `{ id, createdAt, updatedAt, deletedAt, revision, deviceId }` và xử lý lỗi hết dung lượng (`StorageQuotaError`).
- **Automatic Idempotent Migration:** Xây dựng quy trình migration 8 bước (`js/core/migration.js`) có sao lưu gốc, validate, đối chiếu số lượng/ID/metadata và idempotency, kiểm thử thành công tới 10.000 bản ghi.
- **Sync Engine E2EE v2:** Nâng cấp `js/core/sync-engine.js` với Tombstone chống hồi sinh dữ liệu đã xóa, hợp nhất xác định (deterministic merge), phát hiện xung đột ghi vào `syncConflicts`, kiểm soát lệch đồng hồ (clock skew), retry exponential backoff và xử lý `409 Conflict`.
- **Backup & Restore:** Xây dựng `js/core/backup.js` hỗ trợ export toàn bộ/theo module (tự loại trừ API key và `syncCode`), SHA-256 checksum, xem trước (preview), chế độ Merge/Replace có xác nhận, rollback khi lỗi, gỡ bỏ giới hạn cắt 500 bản ghi và giữ nguyên `updatedAt`.
- **Security Hardening:**
  - `js/core/secrets.js`: Bổ sung chế độ chỉ lưu khóa trong phiên làm việc (Session-only mode).
  - `server.py`: Lưu trữ đồng bộ bền vững bằng **SQLite3** (`.data/mechahub_sync.db`, WAL mode, optimistic `expectedRevision`), vá lỗ hổng `do_HEAD` tương đương `do_GET`, cưỡng bức gói đồng bộ E2EE v2, bổ sung rate limiting và hỗ trợ `POST /api/tts`.
  - `cloudflare/worker.js`: Cưỡng bức gói E2EE v2, kiểm soát `expectedRevision` (`409`), bổ sung rate limiting (`429`), chuyển `/api/tts` sang `POST` JSON với `Cache-Control: private, no-store` (loại bỏ public Edge Cache).
  - `js/tts.js`: Gửi nội dung TTS qua `POST /api/tts` thay vì URL query string.
- **Engineering Formula Fixes:** Sửa `calcBattery` & `calcBatteryPack` chỉ chấp nhận số cell nguyên dương; nâng cấp `calcVoltageDrop` phát hiện sụt áp phi thực tế (`vDrop >= vSrc`) và quá nhiệt dây dẫn.

### Phase 2 — Professional UX/UI & PWA
- **Engineering Workspace Layout:** Loại bỏ giới hạn `max-width: 720px` trên Desktop; xây dựng Topbar + Collapsible Sidebar (8 module) + Full-Width Responsive Grid (lên tới 1480px) và Mobile Bottom Navigation + Drawer hoạt động sạch từ 320px đến 1920px.
- **Personalized Dashboard:** 12 widget có thể ẩn/hiện, sắp xếp thứ tự, ghim công cụ yêu thích và khôi phục mặc định (`js/modules/dashboard.js`).
- **Global Search & Command Palette (`Ctrl + K`):** Tìm kiếm xuyên suốt mọi module hỗ trợ tiếng Việt có dấu và không dấu (`js/core/search.js`).
- **Safe PWA Lifecycle:** Nâng cấp `manifest.json` và `sw.js` (`mechahub-shell-v2.0.0`), bỏ tự động reload đột ngột khi cập nhật, hiển thị banner cập nhật an toàn khi có phiên bản mới.

### Phase 3 — Engineering Tools Pro
- Tách tầng tính toán thuần vào `js/calculators/` (`electronics`, `motion`, `robotics`, `plc`, `motor`, `measurement`, `cnc`, `embedded`) và UI Studio `js/modules/tools-pro.js` chạy 100% offline.
- **Robotics 2R & SCARA:** FK, IK (đầy đủ 2 nhánh Elbow-Down & Elbow-Up), Jacobian 2×2, phát hiện kỳ dị, giới hạn khớp, mô hình 2D SVG tương tác kéo slider.
- **Servo & Motion:** Encoder PPR/CPR, Electronic Gear, Gearbox, Ball/Lead Screw, Belt Drive, ZMotion `UNIT`/`DPOS` tường minh, Trapezoidal Motion Profile.
- **PLC, Motor/VFD, Measurement, CNC, Embedded:** Analog Scaling đa hãng + NAMUR NE 43, Modbus RTU CRC-16, IEEE-754 Float32 + Endianness, Motor Slip/VFD, Thống kê thực nghiệm (Sample `s` vs Population `σ`, MAE, RMSE, Hồi quy tuyến tính OLS + biểu đồ SVG + CSV), CNC Speed/Feed + G-code reference, STM32 Timer (quy tắc APB ×2), UART/I2C/SPI/ESP32 LEDC.
- **Component Library:** Mở rộng `js/data/parts.js` với thông số đo, Absolute Maximum Ratings và tham chiếu datasheet chính thức.

### Phase 4 — Personal Engineering Workspace
- **Project Workspace & BOM Manager (`js/modules/projects.js`):** Quản lý dự án kỹ thuật (9 templates, CRUD, nhân bản, archive, task, nhật ký), BOM Manager tính tổng chính xác và Import/Export CSV.
- **Repair Studio (`js/modules/repair-studio.js`):** Quy trình sửa chữa 11 bước, ghi nhận điểm đo, bảo hành, cảnh báo an toàn điện áp cao, thư viện ca sửa 8 nhóm thiết bị và lưu ca sửa thành kiến thức.
- **Engineering Knowledge Base (`js/modules/knowledge.js`):** Phân loại 75 thẻ đã xác minh theo 18 chủ đề kỹ thuật, bookmark, đánh dấu đã học và ôn tập ngắt quãng cơ bản (Spaced Repetition).
- **Technical News (`js/feeds.js`):** Sửa lỗi dùng động `gnewsTerms`, bổ sung chuẩn hóa URL (xóa UTM/fbclid) và khử trùng RSS theo URL & tiêu đề.

## [1.0.0] — Baseline (v27)
- Phiên bản tiền nhiệm `Mechatronics Morning Hub` (4 tab, `localStorage`, TTS đa nguồn, 75 thẻ ôn, bảo mật cơ bản).
