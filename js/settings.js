// settings.js — Tab 4: Cài đặt (Vị trí, Radar, Nguồn RSS, Gemini BYOK, Theme, Export/Import JSON)
import {
  store,
  getSettings,
  saveSettings,
  importAll,
  cloudSync,
  clearCache,
  isValidWorkerUrl,
  isValidAzureRegion,
  MIN_SYNC_CODE_LEN,
  DEFAULT_FEEDS,
  DEFAULT_LOCATION,
  getSecretStorageMode,
  setSecretStorageMode,
  clearAllSecrets,
  createBackup,
  previewBackup,
  restoreBackup,
  getDB,
} from './storage.js';
import { searchPlace } from './telemetry.js';
import { $, $$, esc, safeHttpUrl, toast, downloadFile, num, timeAgo } from './utils.js';

export function applyTheme(theme = getSettings().theme) {
  let resolved = theme;
  if (theme === 'system') {
    resolved = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  document.documentElement.setAttribute('data-theme', resolved);
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'light' ? '#EEF2F7' : '#090D16');
}

export function render() {
  const pane = $('#pane-settings');
  if (!pane) return;
  const s = getSettings();
  const latStr = Number.isFinite(Number(s.location?.lat))
    ? String(Number(s.location.lat))
    : '20.94';
  const lonStr = Number.isFinite(Number(s.location?.lon))
    ? String(Number(s.location.lon))
    : '105.97';
  pane.innerHTML = `
    <!-- Tiết kiệm 4G -->
    <div class="card settings-group">
      <div class="card-head"><div class="card-title">📶 Dữ liệu di động</div></div>
      <div class="switch-row">
        <div><div>Chế độ Tiết kiệm 4G</div><div class="small muted">Chỉ tải tin & thời tiết khi bạn chủ động bấm nút ↻</div></div>
        <label class="switch"><input type="checkbox" id="set-4g" aria-label="Bật chế độ Tiết kiệm 4G" ${s.saveData4G ? 'checked' : ''}><span></span></label>
      </div>
    </div>

    <!-- Vị trí & GPS -->
    <div class="card settings-group">
      <div class="card-head"><div class="card-title">📍 Vị trí & Thời tiết</div><span class="tag mono">${esc(latStr)}, ${esc(lonStr)}</span></div>
      <div class="switch-row">
        <div><div>Dùng GPS trình duyệt (tùy chọn)</div><div class="small muted">Tắt mặc định để bảo vệ vị trí; tọa độ GPS được làm tròn ~1 km</div></div>
        <label class="switch"><input type="checkbox" id="set-gps" aria-label="Bật dùng GPS trình duyệt" ${s.useGPS ? 'checked' : ''}><span></span></label>
      </div>
      <div class="row" style="margin-top:10px">
        <label class="field"><span>Tìm địa danh mặc định</span>
          <input class="input" id="geo-q" value="${esc(s.location.name)}" placeholder="VD: Hưng Yên, Hà Nội, Đà Nẵng…">
        </label>
        <button class="btn" id="geo-search" style="flex:0 0 auto">Tìm</button>
      </div>
      <ul class="geo-results" id="geo-results"></ul>
      <div class="grid-2" style="margin-top:8px">
        <label class="field"><span>Vĩ độ (Lat)</span><input class="input mono" id="set-lat" type="text" inputmode="decimal" value="${esc(latStr)}"></label>
        <label class="field"><span>Kinh độ (Lon)</span><input class="input mono" id="set-lon" type="text" inputmode="decimal" value="${esc(lonStr)}"></label>
      </div>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn sm primary" id="set-loc-save">Lưu vị trí mặc định</button>
        <button class="btn sm ghost" id="set-loc-reset">Mặc định (Hưng Yên)</button>
      </div>
    </div>

    <!-- Từ khóa Radar -->
    <div class="card settings-group">
      <div class="card-head"><div class="card-title">◉ Radar từ khóa đồ án</div><span class="tag cyan">${s.radar.length} từ khóa</span></div>
      <label class="field"><span>Phân tách bằng dấu phẩy (không phân biệt hoa thường)</span>
        <input class="input mono" id="set-radar" value="${esc(s.radar.join(', '))}" placeholder="STM32, ESP32, ROS2, FOC, PID, PLC">
      </label>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn sm primary" id="set-radar-save">Lưu từ khóa Radar</button>
      </div>
    </div>

    <!-- Nguồn tin RSS & Google News -->
    <div class="card settings-group">
      <div class="card-head"><div class="card-title">📡 Nguồn tin RSS & GitHub</div></div>
      <div id="set-feeds">
        ${s.feeds
          .map(
            (f) => `
          <div class="feed-row">
            <label class="switch"><input type="checkbox" data-ftoggle="${esc(f.id)}" aria-label="Bật nguồn tin ${esc(f.name)}" ${f.enabled !== false ? 'checked' : ''}><span></span></label>
            <div class="body">
              <div class="name">${esc(f.name)} <span class="tag">${esc(f.group)}</span></div>
              <div class="url">${esc(f.url)}</div>
            </div>
            <button class="del-btn" data-fdel="${esc(f.id)}" aria-label="Xóa nguồn">✕</button>
          </div>`,
          )
          .join('')}
      </div>
      <div class="row" style="margin-top:10px">
        <label class="field"><span>Thêm nguồn RSS mới (Tên)</span><input class="input" id="add-fname" placeholder="VD: Embedded.com"></label>
        <label class="field"><span>Nhóm</span>
          <select class="input" id="add-fgroup">
            <option value="embedded">Nhúng</option><option value="robotics">Robotics</option><option value="vn">Việt Nam</option>
          </select>
        </label>
      </div>
      <div class="row" style="margin-top:6px">
        <input class="input mono" id="add-furl" aria-label="URL nguồn RSS mới" placeholder="https://example.com/feed.xml">
        <button class="btn primary" id="add-fbtn" style="flex:0 0 auto">＋ Thêm</button>
      </div>
      <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border)">
        <div class="switch-row">
          <div><div>Google News RSS (Việt Nam)</div></div>
          <label class="switch"><input type="checkbox" id="set-gnews" aria-label="Bật Google News RSS Việt Nam" ${s.gnewsEnabled ? 'checked' : ''}><span></span></label>
        </div>
        <label class="field" style="margin-top:6px"><span>Từ khóa Google News (dấu phẩy)</span>
          <input class="input" id="set-gterms" value="${esc((s.gnewsTerms || []).join(', '))}">
        </label>
        <div class="btn-row" style="margin-top:8px">
          <button class="btn sm" id="set-gterms-save">Cập nhật Google News</button>
          <button class="btn sm ghost" id="set-feeds-reset">Khôi phục nguồn mặc định</button>
        </div>
      </div>
    </div>

    <!-- Cloudflare Worker (Tùy chọn cho iPhone dùng từ xa) -->
    <div class="card settings-group">
      <div class="card-head"><div class="card-title">☁️ Cloudflare Worker (Miễn phí cho iPhone)</div><span class="tag">${s.workerUrl ? 'Đã nối' : 'Local / Mặc định'}</span></div>
      <label class="field"><span>URL Worker của bạn (để trống nếu dùng server.py cục bộ)</span>
        <input class="input mono" id="set-worker" value="${esc(s.workerUrl || '')}" placeholder="https://mecha-hub.ten-ban.workers.dev">
      </label>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn sm primary" id="set-worker-save">Lưu Worker URL</button>
        <button class="btn sm ghost" id="set-worker-del" ${s.workerUrl ? '' : 'disabled'}>Xóa</button>
      </div>
      <p class="hint">Deploy miễn phí tệp <code>cloudflare/worker.js</code> (100.000 lượt/ngày) để mở web từ 4G iPhone vẫn đạt 9/9 nguồn RSS + giọng Cloud Audio.</p>
      <div class="switch-row" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">
        <div><div>Cho phép proxy RSS công cộng dự phòng</div><div class="small muted">Chỉ bật nếu không dùng Worker/server.py (tránh gửi URL RSS qua bên thứ ba)</div></div>
        <label class="switch"><input type="checkbox" id="set-pubproxy" aria-label="Cho phép proxy RSS công cộng dự phòng" ${s.allowPublicProxies ? 'checked' : ''}><span></span></label>
      </div>
    </div>

    <!-- Gemini AI BYOK -->
    <div class="card settings-group">
      <div class="card-head"><div class="card-title">✨ Gemini AI (BYOK — Tùy chọn)</div><span class="tag">${s.geminiKey ? 'Đã cấu hình' : 'Chưa nhập'}</span></div>
      <div class="row">
        <label class="field"><span>Gemini API Key (lưu cục bộ tại máy bạn)</span>
          <input class="input mono" id="set-gkey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AIzaSy…">
        </label>
        <button class="btn" id="set-gkey-eye" style="flex:0 0 auto" aria-label="Ẩn/hiện key">👁</button>
      </div>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn sm primary" id="set-gkey-save">Lưu API Key</button>
        <button class="btn sm danger" id="set-gkey-del" ${s.geminiKey ? '' : 'disabled'}>Xóa Key</button>
      </div>
      <p class="hint">Gọi thẳng endpoint chính thức qua HTTP header <code>x-goog-api-key</code>. Không nhập key mọi tính năng khác vẫn chạy bình thường.</p>
    </div>

    <!-- Groq AI (Ưu tiên siêu tốc < 1 giây — Miễn phí) -->
    <div class="card settings-group">
      <div class="card-head"><div class="card-title">⚡ Groq AI (Siêu tốc &lt; 1 giây)</div><span class="tag ${s.groqKey ? 'green' : ''}">${s.groqKey ? 'Đã cấu hình' : 'Chưa nhập'}</span></div>
      <div class="row">
        <label class="field"><span>Groq API Key (lưu cục bộ trên máy bạn)</span>
          <input class="input mono" id="set-groqkey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="gsk_…">
        </label>
        <button class="btn" id="set-groqkey-eye" style="flex:0 0 auto" aria-label="Ẩn/hiện Groq key">👁</button>
      </div>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn sm primary" id="set-groqkey-save">Lưu Groq Key</button>
        <button class="btn sm danger" id="set-groqkey-del" ${s.groqKey ? '' : 'disabled'}>Xóa Key</button>
      </div>
      <label class="field" style="margin-top:10px"><span>Thứ tự ưu tiên AI</span>
        <div class="seg" id="set-aiprio">
          <button type="button" data-aiprio="groq" class="${(s.aiPriority || 'groq') === 'groq' ? 'active' : ''}">⚡ Groq trước (&lt; 1s)</button>
          <button type="button" data-aiprio="gemini" class="${s.aiPriority === 'gemini' ? 'active' : ''}">✨ Gemini trước</button>
        </div>
      </label>
      <p class="hint">Để <b>Groq trước</b> để mọi tính năng AI (Chẩn đoán, Podcast, Đọc hộ, Tra linh kiện) phản hồi ngay trong ~1 giây không phải chờ Google.</p>
    </div>

    <!-- Giọng đọc tốc độ cao (Azure Speech & FPT.AI — Tùy chọn) -->
    <div class="card settings-group">
      <div class="card-head">
        <div class="card-title">🎙️ Giọng đọc tốc độ cao (Tùy chọn)</div>
        <span class="tag ${s.azureSpeechKey || s.fptKey ? 'green' : ''}">${s.azureSpeechKey || s.fptKey ? 'Đã cấu hình' : 'Edge miễn phí'}</span>
      </div>
      <div class="row">
        <label class="field"><span>Azure Speech Key (F0 500k ký tự/tháng)</span>
          <input class="input mono" id="set-azkey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Azure Speech Key…">
        </label>
        <button class="btn" id="set-azkey-eye" style="flex:0 0 auto" aria-label="Ẩn/hiện Azure key">👁</button>
      </div>
      <label class="field" style="margin-top:8px"><span>Azure Region</span>
        <input class="input mono" id="set-azregion" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="southeastasia">
      </label>
      <div class="row" style="margin-top:8px">
        <label class="field"><span>FPT.AI Key (Giọng 3 miền VN)</span>
          <input class="input mono" id="set-fptkey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="FPT.AI API Key…">
        </label>
        <button class="btn" id="set-fptkey-eye" style="flex:0 0 auto" aria-label="Ẩn/hiện FPT key">👁</button>
      </div>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn sm primary" id="set-ttskeys-save">Lưu khóa giọng đọc</button>
        <button class="btn sm danger" id="set-ttskeys-del" ${s.azureSpeechKey || s.fptKey ? '' : 'disabled'}>Xóa</button>
      </div>
      <p class="hint">Không nhập vẫn dùng 8 giọng Edge Neural miễn phí. Azure (<code>southeastasia</code>) phản hồi ~250ms.</p>
    </div>

    <!-- Giao diện -->
    <div class="card settings-group">
      <div class="card-head"><div class="card-title">🎨 Giao diện</div></div>
      <div class="seg" id="set-theme">
        <button data-th="dark" class="${s.theme === 'dark' ? 'active' : ''}">🌙 Tối</button>
        <button data-th="light" class="${s.theme === 'light' ? 'active' : ''}">☀️ Sáng</button>
        <button data-th="system" class="${s.theme === 'system' ? 'active' : ''}">📱 Hệ thống</button>
      </div>
    </div>

    <!-- Đồng bộ 2 chiều iPhone <-> Máy tính (Cloudflare KV E2EE) -->
    <div class="card settings-group">
      <div class="card-head">
        <div class="card-title">☁️ Đồng bộ 2 chiều E2EE (iPhone ↔ PC)</div>
        <span class="tag ${s.syncCode ? 'green' : ''}">${s.syncCode ? 'Đã đặt mã' : 'Chưa bật'}</span>
      </div>
      <div class="row">
        <label class="field"><span>Mã đồng bộ bí mật (≥ ${MIN_SYNC_CODE_LEN} ký tự, mã hóa AES-256-GCM đầu cuối)</span>
          <input class="input mono" id="set-synccode" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Bấm 🎲 để tạo mã ngẫu nhiên an toàn">
        </label>
        <button class="btn" id="set-synccode-eye" style="flex:0 0 auto" aria-label="Ẩn/hiện mã đồng bộ">👁</button>
        <button class="btn" id="set-synccode-gen" style="flex:0 0 auto" title="Tạo mã ngẫu nhiên CSPRNG">🎲</button>
      </div>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn sm primary" id="btn-sync-merge">🔄 Đồng bộ gộp 2 chiều</button>
        <button class="btn sm" id="btn-sync-push">⬆️ Đẩy lên Cloud</button>
        <button class="btn sm" id="btn-sync-pull">⬇️ Kéo về máy</button>
      </div>
      <p class="hint" id="sync-cloud-status">${store.get('lastCloudSync') ? `✓ Đồng bộ gần nhất: ${esc(timeAgo(store.get('lastCloudSync')))}` : 'Dữ liệu được mã hóa AES-256-GCM trước khi lên KV (không gửi API Key, mã đồng bộ hay Worker URL).'}</p>
    </div>

    <!-- Bảo mật khóa API (Session-only vs Local) -->
    <div class="card settings-group">
      <div class="card-head">
        <div class="card-title">🔐 Bảo mật API Key &amp; Mã đồng bộ</div>
        <span class="tag ${getSecretStorageMode() === 'session' ? 'green' : 'amber'}">${getSecretStorageMode() === 'session' ? 'Chỉ lưu phiên' : 'Lưu máy cá nhân'}</span>
      </div>
      <div class="switch-row">
        <div>
          <div>Chỉ lưu khóa trong phiên làm việc (Session-only)</div>
          <div class="small muted">Khuyên bật trên máy lạ: khóa chỉ giữ trong RAM/sessionStorage, tự xóa sạch khi đóng trình duyệt</div>
        </div>
        <label class="switch"><input type="checkbox" id="set-secret-session" aria-label="Chỉ lưu khóa API trong phiên làm việc" ${getSecretStorageMode() === 'session' ? 'checked' : ''}><span></span></label>
      </div>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn sm danger" id="btn-clear-secrets">🗑 Xóa toàn bộ API Key &amp; Mã đồng bộ</button>
      </div>
    </div>

    <!-- Sao lưu & Khôi phục -->
    <div class="card settings-group">
      <div class="card-head"><div class="card-title">💾 Sao lưu &amp; Khôi phục (IndexedDB + SHA-256)</div><span class="tag mono" id="db-quota-tag">IndexedDB</span></div>
      <div class="btn-row">
        <button class="btn primary" id="btn-export">⬇ Export toàn bộ JSON</button>
        <button class="btn" id="btn-import">⬆ Import / Preview JSON</button>
        <input type="file" id="import-file" accept=".json,application/json" hidden>
      </div>
      <div id="import-preview-box" style="margin-top:10px" hidden></div>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn sm" id="btn-force-update">🔄 Cập nhật bản mới nhất</button>
        <button class="btn sm danger" id="btn-clear-cache">Xóa cache tin</button>
      </div>
      <p class="hint">Xuất dữ liệu kèm mã kiểm tra SHA-256 (tự loại bỏ API Key &amp; mã đồng bộ). Hỗ trợ xem trước, gộp hoặc thay thế có xác nhận và tự động hoàn tác nếu lỗi.</p>
    </div>
  `;

  // Gán giá trị khóa qua DOM property (không chèn plaintext vào thuộc tính HTML value="...")
  const gInp = $('#set-gkey');
  const qInp = $('#set-groqkey');
  const azInp = $('#set-azkey');
  const azRegInp = $('#set-azregion');
  const fptInp = $('#set-fptkey');
  const sInp = $('#set-synccode');
  if (gInp) gInp.value = s.geminiKey || '';
  if (qInp) qInp.value = s.groqKey || '';
  if (azInp) azInp.value = s.azureSpeechKey || '';
  if (azRegInp) azRegInp.value = s.azureSpeechRegion || 'southeastasia';
  if (fptInp) fptInp.value = s.fptKey || '';
  if (sInp) sInp.value = s.syncCode || '';

  // Cập nhật thông tin dung lượng IndexedDB bất đồng bộ
  getDB()
    .getQuota()
    .then((q) => {
      const tag = $('#db-quota-tag');
      if (tag && q.supported && q.quota > 0) {
        const mb = (q.usage / (1024 * 1024)).toFixed(1);
        tag.textContent = `${mb} MB (${q.percent}%)`;
      }
    })
    .catch(() => {});
}

let pendingImportRaw = null;

export function init() {
  applyTheme();
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (getSettings().theme === 'system') applyTheme('system');
  });
  render();

  const pane = $('#pane-settings');
  pane.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'set-4g') {
      saveSettings({ saveData4G: t.checked });
      toast(t.checked ? 'Đã bật chế độ Tiết kiệm 4G' : 'Đã tắt Tiết kiệm 4G');
      return;
    }
    if (t.id === 'set-gps') {
      saveSettings({ useGPS: t.checked });
      toast(t.checked ? 'Đã bật ưu tiên GPS' : 'Dùng vị trí mặc định');
      return;
    }
    if (t.id === 'set-gnews') {
      saveSettings({ gnewsEnabled: t.checked });
      return;
    }
    if (t.id === 'set-pubproxy') {
      saveSettings({ allowPublicProxies: t.checked });
      toast(
        t.checked ? 'Đã bật proxy RSS công cộng dự phòng' : 'Đã tắt proxy công cộng bên thứ ba',
      );
      return;
    }
    if (t.dataset.ftoggle) {
      const feeds = getSettings().feeds.map((f) =>
        f.id === t.dataset.ftoggle ? { ...f, enabled: t.checked } : f,
      );
      saveSettings({ feeds });
      return;
    }
    if (t.id === 'set-secret-session') {
      const mode = setSecretStorageMode(t.checked ? 'session' : 'local');
      toast(
        mode === 'session'
          ? '🔐 Đã bật chỉ lưu khóa trong phiên (đã xóa khỏi localStorage)'
          : 'Đã chuyển sang lưu khóa trên thiết bị cá nhân',
      );
      render();
      return;
    }
    if (t.id === 'import-file' && t.files?.[0]) {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          pendingImportRaw = String(reader.result || '');
          const prev = await previewBackup(pendingImportRaw);
          const box = $('#import-preview-box');
          if (!box) return;
          box.hidden = false;
          const modRows = Object.entries(prev.modules || {})
            .map(
              ([m, st]) =>
                `<li><b>${esc(m)}</b>: ${st.valid} hợp lệ${st.failed ? ` · <span style="color:var(--red)">${st.failed} lỗi</span>` : ''}</li>`,
            )
            .join('');
          const chkTxt =
            prev.checksumVerified === true
              ? '<span class="tag green">✓ SHA-256 hợp lệ</span>'
              : prev.checksumVerified === false
                ? '<span class="tag red">✕ Checksum không khớp</span>'
                : '<span class="tag">Bản sao lưu v1/v2 (không checksum)</span>';
          box.innerHTML = `
            <div class="result" style="font-family:var(--font);font-size:13px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                <b>Xem trước bản sao lưu (${prev.totalValid} hợp lệ / ${prev.totalFailed} lỗi)</b>
                ${chkTxt}
              </div>
              ${prev.errors.length ? `<div style="color:var(--red);margin-top:6px">${prev.errors.map((x) => esc(x)).join('<br>')}</div>` : ''}
              ${modRows ? `<ul style="margin:6px 0 8px 18px;padding:0">${modRows}</ul>` : ''}
              <div class="btn-row">
                <button class="btn sm primary" id="btn-import-merge" ${prev.valid ? '' : 'disabled'}>✓ Gộp dữ liệu (Merge)</button>
                <button class="btn sm danger" id="btn-import-replace" ${prev.valid ? '' : 'disabled'}>⚠ Thay thế toàn bộ (Replace)</button>
                <button class="btn sm ghost" id="btn-import-cancel">Hủy</button>
              </div>
            </div>`;
        } catch (err) {
          toast(`Lỗi đọc tệp: ${err.message}`);
        }
      };
      reader.readAsText(t.files[0]);
      t.value = '';
    }
  });

  pane.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;

    if (btn.id === 'geo-search') {
      const q = $('#geo-q').value.trim();
      if (!q) return;
      btn.disabled = true;
      try {
        const res = await searchPlace(q);
        const ul = $('#geo-results');
        ul.innerHTML = res.length
          ? res
              .map(
                (p) =>
                  `<li><button data-pick-geo="${esc(JSON.stringify(p))}"><b>${esc(p.name)}</b><small>${esc(p.admin)} · ${p.lat}, ${p.lon}</small></button></li>`,
              )
              .join('')
          : '<li class="small muted">Không tìm thấy địa danh phù hợp.</li>';
      } catch (err) {
        toast(`Lỗi tìm địa danh: ${err.message}`);
      } finally {
        btn.disabled = false;
      }
      return;
    }
    if (btn.dataset.pickGeo) {
      const p = JSON.parse(btn.dataset.pickGeo);
      saveSettings({ location: { name: p.name, lat: p.lat, lon: p.lon } });
      toast(`Đã chọn vị trí mặc định: ${p.name}`);
      render();
      return;
    }
    if (btn.id === 'set-loc-save') {
      const name = $('#geo-q').value.trim() || 'Vị trí tùy chỉnh';
      const lat = num($('#set-lat').value);
      const lon = num($('#set-lon').value);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        toast('Tọa độ không hợp lệ');
        return;
      }
      saveSettings({ location: { name, lat: +lat.toFixed(4), lon: +lon.toFixed(4) } });
      toast(`Đã lưu vị trí: ${name}`);
      render();
      return;
    }
    if (btn.id === 'set-loc-reset') {
      saveSettings({ location: { ...DEFAULT_LOCATION } });
      toast('Đã đặt lại vị trí mặc định: Hưng Yên');
      render();
      return;
    }
    if (btn.id === 'set-radar-save') {
      const radar = $('#set-radar')
        .value.split(/[,;\n]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      saveSettings({ radar });
      toast(`Đã lưu ${radar.length} từ khóa Radar`);
      render();
      return;
    }
    if (btn.dataset.fdel) {
      const feeds = getSettings().feeds.filter((f) => f.id !== btn.dataset.fdel);
      saveSettings({ feeds });
      toast('Đã xóa nguồn tin');
      render();
      return;
    }
    if (btn.id === 'add-fbtn') {
      const name = $('#add-fname').value.trim().slice(0, 80);
      const url = safeHttpUrl($('#add-furl').value.trim());
      const group = $('#add-fgroup').value;
      if (!name || !url) {
        toast('Nhập tên và URL hợp lệ (http/https)');
        return;
      }
      const feeds = [
        ...getSettings().feeds,
        {
          id: `custom-${Date.now().toString(36)}`,
          name,
          url,
          group,
          lang: group === 'vn' ? 'vi' : 'en',
          enabled: true,
        },
      ];
      saveSettings({ feeds });
      toast(`Đã thêm nguồn ${name}`);
      render();
      return;
    }
    if (btn.id === 'set-gterms-save') {
      const gnewsTerms = $('#set-gterms')
        .value.split(/[,;\n]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      saveSettings({ gnewsTerms });
      toast('Đã cập nhật từ khóa Google News');
      return;
    }
    if (btn.id === 'set-feeds-reset') {
      saveSettings({ feeds: JSON.parse(JSON.stringify(DEFAULT_FEEDS)) });
      toast('Đã khôi phục nguồn RSS mặc định');
      render();
      return;
    }
    if (btn.id === 'set-worker-save') {
      const url = $('#set-worker').value.trim().replace(/\/+$/, '');
      if (url && !isValidWorkerUrl(url)) {
        toast(
          'URL Worker phải bắt đầu bằng https:// (chỉ cho phép http:// với localhost/127.0.0.1)',
        );
        return;
      }
      saveSettings({ workerUrl: url });
      toast(url ? 'Đã lưu Cloudflare Worker URL' : 'Đã đặt về chế độ mặc định');
      render();
      return;
    }
    if (btn.id === 'set-worker-del') {
      saveSettings({ workerUrl: '' });
      toast('Đã xóa Worker URL');
      render();
      return;
    }
    if (btn.id === 'set-gkey-eye') {
      const inp = $('#set-gkey');
      inp.type = inp.type === 'password' ? 'text' : 'password';
      return;
    }
    if (btn.id === 'set-gkey-save') {
      saveSettings({ geminiKey: $('#set-gkey').value.trim() });
      toast('Đã lưu Gemini API Key cục bộ');
      render();
      return;
    }
    if (btn.id === 'set-gkey-del') {
      saveSettings({ geminiKey: '' });
      toast('Đã xóa Gemini API Key');
      render();
      return;
    }
    if (btn.id === 'set-groqkey-eye') {
      const inp = $('#set-groqkey');
      inp.type = inp.type === 'password' ? 'text' : 'password';
      return;
    }
    if (btn.id === 'set-groqkey-save') {
      saveSettings({ groqKey: $('#set-groqkey').value.trim() });
      toast('Đã lưu Groq API Key cục bộ');
      render();
      return;
    }
    if (btn.id === 'set-groqkey-del') {
      saveSettings({ groqKey: '' });
      toast('Đã xóa Groq API Key');
      render();
      return;
    }
    if (btn.id === 'set-azkey-eye') {
      const inp = $('#set-azkey');
      inp.type = inp.type === 'password' ? 'text' : 'password';
      return;
    }
    if (btn.id === 'set-fptkey-eye') {
      const inp = $('#set-fptkey');
      inp.type = inp.type === 'password' ? 'text' : 'password';
      return;
    }
    if (btn.id === 'set-ttskeys-save') {
      const azureSpeechKey = $('#set-azkey').value.trim();
      const rawRegion = ($('#set-azregion').value.trim() || 'southeastasia').toLowerCase();
      if (!isValidAzureRegion(rawRegion)) {
        toast('Azure Region không hợp lệ (VD: southeastasia, eastasia)');
        return;
      }
      const fptKey = $('#set-fptkey').value.trim();
      saveSettings({ azureSpeechKey, azureSpeechRegion: rawRegion, fptKey });
      toast('Đã lưu khóa giọng đọc cục bộ');
      render();
      return;
    }
    if (btn.id === 'set-ttskeys-del') {
      saveSettings({ azureSpeechKey: '', fptKey: '' });
      toast('Đã xóa khóa Azure/FPT');
      render();
      return;
    }
    if (btn.dataset.aiprio) {
      saveSettings({ aiPriority: btn.dataset.aiprio });
      $$('#set-aiprio button').forEach((b) => b.classList.toggle('active', b === btn));
      toast(
        btn.dataset.aiprio === 'groq'
          ? '⚡ Ưu tiên Groq siêu tốc (< 1s)'
          : '✨ Ưu tiên Gemini trước',
      );
      return;
    }
    if (btn.dataset.th) {
      saveSettings({ theme: btn.dataset.th });
      applyTheme(btn.dataset.th);
      $$('#set-theme button').forEach((b) => b.classList.toggle('active', b === btn));
      return;
    }
    if (btn.id === 'set-synccode-eye') {
      const inp = $('#set-synccode');
      inp.type = inp.type === 'password' ? 'text' : 'password';
      return;
    }
    if (btn.id === 'set-synccode-gen') {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      const rand = `${hex.slice(0, 6)}-${hex.slice(6, 12)}-${hex.slice(12, 18)}-${hex.slice(18, 24)}`;
      $('#set-synccode').value = rand;
      $('#set-synccode').type = 'text';
      saveSettings({ syncCode: rand });
      toast('Đã tạo mã đồng bộ ngẫu nhiên bảo mật — hãy lưu lại để nhập trên máy kia!');
      return;
    }
    if (btn.id === 'btn-sync-merge' || btn.id === 'btn-sync-push' || btn.id === 'btn-sync-pull') {
      const code = $('#set-synccode').value.trim();
      if (code.length < MIN_SYNC_CODE_LEN) {
        toast(`Hãy nhập mã đồng bộ tối thiểu ${MIN_SYNC_CODE_LEN} ký tự trước`);
        return;
      }
      saveSettings({ syncCode: code });
      const mode =
        btn.id === 'btn-sync-push' ? 'push' : btn.id === 'btn-sync-pull' ? 'pull' : 'merge';
      btn.disabled = true;
      const oldTxt = btn.textContent;
      btn.textContent = '⏳ Đang đồng bộ…';
      try {
        await cloudSync(mode, code);
        toast(
          mode === 'push'
            ? '⬆️ Đã đẩy dữ liệu lên Cloud!'
            : mode === 'pull'
              ? '⬇️ Đã tải dữ liệu từ Cloud — đang làm mới…'
              : '🔄 Đã đồng bộ gộp 2 chiều thành công!',
        );
        if (mode !== 'push') setTimeout(() => location.reload(), 650);
        else render();
      } catch (err) {
        toast(`Lỗi đồng bộ: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = oldTxt;
      }
      return;
    }
    if (btn.id === 'btn-clear-secrets') {
      clearAllSecrets();
      toast('🔐 Đã xóa toàn bộ API Key và mã đồng bộ');
      render();
      return;
    }
    if (btn.id === 'btn-export') {
      const payload = await createBackup({ settings: getSettings() });
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadFile(`mechahub-backup-${dateStr}.json`, JSON.stringify(payload, null, 2));
      toast('Đã tải xuống bản sao lưu MechaHub JSON (kèm SHA-256)');
      return;
    }
    if (btn.id === 'btn-import') {
      $('#import-file').click();
      return;
    }
    if (btn.id === 'btn-import-cancel') {
      pendingImportRaw = null;
      const box = $('#import-preview-box');
      if (box) {
        box.hidden = true;
        box.innerHTML = '';
      }
      return;
    }
    if (btn.id === 'btn-import-merge' || btn.id === 'btn-import-replace') {
      if (!pendingImportRaw) return;
      const isReplace = btn.id === 'btn-import-replace';
      if (
        isReplace &&
        typeof window.confirm === 'function' &&
        !window.confirm('Xác nhận THAY THẾ toàn bộ dữ liệu hiện tại bằng bản sao lưu này?')
      ) {
        return;
      }
      try {
        const res = await restoreBackup(pendingImportRaw, {
          mode: isReplace ? 'replace' : 'merge',
          confirmReplace: isReplace,
          onApplySettings: (s) => saveSettings(s),
        });
        // Đồng bộ tương thích ngược với localStorage cho các view hiện tại
        try {
          importAll(JSON.parse(pendingImportRaw));
        } catch (_) {
          /* backup v3 chỉ gồm store mới */
        }
        pendingImportRaw = null;
        toast(
          `Đã khôi phục ${res.succeeded} bản ghi${res.failed ? ` (${res.failed} lỗi bỏ qua)` : ''} — đang tải lại…`,
        );
        setTimeout(() => location.reload(), 700);
      } catch (err) {
        toast(`Khôi phục thất bại: ${err.message}`);
      }
      return;
    }
    if (btn.id === 'btn-force-update') {
      toast('Đang xóa cache cũ & tải bản mới nhất…');
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        }
      } catch (_) {
        /* bỏ qua */
      }
      location.reload();
      return;
    }
    if (btn.id === 'btn-clear-cache') {
      clearCache();
      toast('Đã xóa cache — đang đồng bộ lại…');
      window.dispatchEvent(new CustomEvent('force-refresh'));
    }
  });
}
