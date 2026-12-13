# Kiến trúc hệ thống — MechaHub v2.0.0

## 1. Tổng quan chuyển đổi kiến trúc

MechaHub v2.0.0 nâng cấp từ ứng dụng đơn trang `Mechatronics Morning Hub` (v1 / shell v27, lưu trữ `localStorage`, 4 tab cố định tối đa 720px) sang **Personal Engineering Workspace** theo kiến trúc **Vanilla JavaScript ES Modules**, **Offline-First PWA**, tách biệt rõ tầng dữ liệu, tầng tính toán thuần, tầng dịch vụ và tầng giao diện.

Không sử dụng framework nặng (React/Next/Angular); giữ 0 runtime dependency bên ngoài để tối ưu tốc độ khởi động, khả năng kiểm toán bảo mật và chạy ổn định trên máy phổ thông/mobile.

## 2. Kiến trúc mục tiêu (Phase 1 → Phase 4)

```text
MechaHub/
├── index.html                  # Shell ứng dụng (Desktop Sidebar + Topbar + Mobile Bottom Nav)
├── manifest.json               # PWA Manifest v2.0.0
├── sw.js                       # Service Worker có quản lý vòng đời & update notification an toàn
├── _headers                    # Cloudflare Pages / Static Security Headers & CSP
├── server.py                   # Local Python Server + SQLite Sync + SSRF/HEAD/Rate-Limit Hardened
├── cloudflare/
│   ├── worker.js               # Cloud API Proxy, E2EE Sync (KV + Revision Check / DO option), Rate Limit
│   └── wrangler.jsonc          # Cấu hình Wrangler
├── css/
│   └── styles.css              # Entry CSS import design tokens & components (tương thích static build)
├── js/
│   ├── app.js                  # Bootloader, Router, Command Palette (Ctrl+K), Layout State
│   ├── theme-init.js           # Anti-FOUC theme bootstrap
│   ├── utils.js                # Helpers dùng chung (DOM, format, Vietnamese accent fold, safe URL)
│   ├── storage.js              # Facade tương thích ngược + cấu hình nhẹ + điều phối DB/Sync/Backup
│   ├── core/
│   │   ├── db.js               # IndexedDB wrapper (Schema v1, transactions, indexes, quota handling)
│   │   ├── repositories.js     # Repository Layer cho từng entity + tombstone + revision metadata
│   │   ├── migration.js        # Migration tự động & idempotent từ localStorage -> IndexedDB có rollback
│   │   ├── sync-engine.js      # E2EE AES-256-GCM, tombstone merge, conflict detection, backoff retry
│   │   ├── backup.js           # Export/Import JSON (v1 & v2), SHA-256 checksum, preview, rollback
│   │   ├── secrets.js          # Quản lý API keys & syncCode (hỗ trợ chế độ Session-only vs Local)
│   │   └── search.js           # Global Search index (tiếng Việt có dấu & không dấu)
│   ├── calculators/
│   │   ├── registry.js         # Metadata chuẩn cho mọi calculator (công thức, đơn vị, nguồn, ví dụ)
│   │   ├── electronics.js      # Ohm, Divider, Color/SMD, LED, RC/RL, PCB, Shunt, Battery, VDrop, PWM, ADC/DAC, Power
│   │   ├── motion.js           # Encoder, Quadrature, Electronic Gear, Gearbox, Ball/Lead Screw, Belt, UNIT/DPOS, Profile
│   │   ├── robotics.js         # 2R & SCARA FK/IK (Elbow Up/Down), Jacobian, Singularity, Workspace, Reachability
│   │   ├── plc.js              # Analog Scaling (0-10V, 4-20mA, custom raw), Timer/Counter, Base/Bit, Modbus CRC16, IEEE-754
│   │   ├── motor.js            # Sync Speed, Slip, VFD Freq/RPM, Torque, Power, Efficiency
│   │   ├── measurement.js      # Mean, Median, Sample/Pop StdDev, MAE, RMSE, Repeatability, Linear Reg, R², Residuals
│   │   ├── cnc.js              # Cutting Speed, Spindle RPM, Feed Rate, Chip Load, Pulley/Gear, G-code ref
│   │   └── embedded.js         # STM32 Timer (Clock/APB/PSC/ARR), UART Baud, ADC Ref, I2C Addr, SPI Clock, Register Bits, ESP32
│   ├── modules/
│   │   ├── dashboard.js        # Dashboard widget tùy biến (ẩn/hiện, sắp xếp, ghim công cụ)
│   │   ├── projects.js         # Project Workspace + Templates + BOM Manager tích hợp
│   │   ├── repair-studio.js    # Quy trình sửa chữa 11 bước + ảnh + điểm đo + bảo hành + ca mẫu
│   │   └── knowledge.js        # Engineering Knowledge Base (75+ bài chuẩn hóa, spaced repetition, bookmark, progress)
│   ├── data/
│   │   ├── sparks.js           # Kho kiến thức kỹ thuật chuẩn hóa
│   │   ├── pinouts.js          # Sơ đồ chân MCU & Connectors
│   │   ├── parts.js            # Thư viện linh kiện có điều kiện đo, Abs Max, Datasheet reference
│   │   └── repair.js           # Mã lỗi theo hãng/model, pan bệnh, hướng dẫn đo DMM/VOM
│   ├── feeds.js                # Technical News & RSS dedup, offline cache, AI summary
│   ├── telemetry.js            # Weather, AQI, Humidity/3D Filament alert, FX USD/CNY
│   ├── tts.js                  # Multi-provider TTS (POST /api/tts private, Azure, FPT, Gemini, Web Speech)
│   ├── tools.js                # UI Lab Tools Pro + 2D SVG/Canvas Robotics visualizer + History
│   ├── notes.js                # Quick Notes, Lab Log & Bookmarks (tích hợp IndexedDB)
│   └── settings.js             # Settings UI, Secrets mode, Sync console, Backup/Restore Wizard
├── scripts/                    # Build, release packaging, verification scripts
├── tests/                      # Unit (Vitest), Integration, Security, Stress, E2E (Playwright)
└── docs/                       # Tài liệu kiến trúc, roadmap, bảo mật, hiệu năng, QA, tham chiếu kỹ thuật
```

## 3. Chiến lược lưu trữ & đồng bộ (Phase 1)

### 3.1. Phân tầng lưu trữ
- **IndexedDB (`MechaHubDB`, schema version 1):**
  - Stores: `notes`, `bookmarks`, `projects`, `boms`, `repairs`, `panWiki`, `calcHistory`, `knowledgeProgress`, `newsCache`, `attachments`, `syncMeta`, `syncConflicts`.
  - Mọi bản ghi nghiệp vụ dùng metadata chuẩn:
    ```js
    { id, createdAt, updatedAt, deletedAt, revision, deviceId }
    ```
  - Hỗ trợ index theo `updatedAt`, `deletedAt`, `projectId`, `status`, `category`, `tags`.
- **`localStorage`:** Chỉ lưu cài đặt giao diện nhẹ (`theme`, `sidebarCollapsed`, `dashboardLayout`, `activeRoute`, `settings` không chứa secret nếu bật chế độ Session-only).
- **`sessionStorage` / RAM:** Tùy chọn lưu API Keys (`geminiKey`, `groqKey`, `azureSpeechKey`, `fptKey`) và `syncCode` theo phiên (mặc định khuyến nghị khi dùng máy công cộng).

### 3.2. Đánh giá Cloudflare KV vs Durable Objects cho Đồng bộ
- **Giới hạn của Cloudflare KV hiện tại:** KV là kho key-value eventual consistent (~60 giây giữa các edge), không có transaction nguyên tử CAS (`compare-and-swap`). Nếu 2 thiết bị đẩy đồng thời, lần ghi sau có thể ghi đè lần ghi trước ở tầng KV.
- **Giải pháp thực tế trong v2.0.0 (không phát sinh chi phí ngoài Free Tier):**
  1. **Tầng ứng dụng (Client + Worker/Server):** Bổ sung `baseRevision` / `expectedVersion` header/field trong gói sync (optimistic concurrency check) + E2EE v2 envelope validation bắt buộc + Tombstone 3-way merge xác định trên client + phát hiện xung đột (conflict detection) lưu vào `syncConflicts` thay vì ghi đè âm thầm.
  2. **Tầng Local (`server.py`):** Lưu trữ bền vững bằng **SQLite3** (`data/mechahub_sync.db`, WAL mode, atomic transaction kiểm tra `expectedRevision`), không bao giờ mất dữ liệu khi restart.
  3. **Tầng Cloud (`cloudflare/worker.js`):** Giữ tương thích KV Free Tier kèm kiểm tra `expectedRevision` (trả HTTP `409 Conflict` kèm remote envelope để client tự kéo-gộp-thử lại với exponential backoff) và cung cấp sẵn tùy chọn/kiến trúc nâng cấp lên **Cloudflare Durable Objects (SQLite-backed DO)** trong tài liệu deployment khi người dùng cần strict linearizable multi-device sync.

## 4. Chiến lược bảo mật cốt lõi

- **E2EE bắt buộc:** Backend từ chối mọi payload `/api/sync` không đúng cấu trúc `{ v: 2, alg: 'AES-256-GCM', iv, ct }` với IV 12 byte và ciphertext hợp lệ.
- **TTS riêng tư:** Chuyển `/api/tts` sang hỗ trợ `POST` body JSON (tránh truyền văn bản qua URL query string), tắt public cache (`Cache-Control: private, no-store` cho request POST).
- **Rate Limiting:** Sliding-window / token-bucket limiter trên cả `server.py` (theo IP & route) và `cloudflare/worker.js` (best-effort in-isolate + cấu hình Cloudflare Rate Limiting rule).
- **HTTP HEAD parity:** `server.py` kiểm soát `do_HEAD` qua đúng `_is_allowed_static_path` và route guard như `do_GET`.
- **CSP & Sanitization:** Không dùng inline script, mọi đường dẫn ngoài kiểm tra `safeHttpUrl`, mọi dữ liệu render qua `esc()`.
