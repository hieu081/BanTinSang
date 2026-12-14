// js/modules/repair-studio.js — Repair Studio (Phase 4.3): Quy trình 11 bước, ảnh nén, điểm đo, bảo hành, thư viện 8 nhóm ca sửa
import { $, esc, num, toast, copyText, normalizeVi, fmtDateTime } from '../utils.js';
import { repos } from '../storage.js';
import { INDUCTION_ERRORS, WELDER_FAULTS } from '../data/repair.js';

export const REPAIR_STEPS = [
  '1. Tiếp nhận thiết bị',
  '2. Ghi nhận tình trạng',
  '3. Chụp ảnh hiện trạng',
  '4. Kiểm tra nguội ban đầu',
  '5. Ghi nhận điểm đo',
  '6. Khoanh vùng nguyên nhân',
  '7. Thay thế linh kiện',
  '8. Kiểm tra sau sửa chữa',
  '9. Bàn giao khách',
  '10. Theo dõi bảo hành',
  '11. Lưu ca sửa thành kiến thức',
];

export const DEVICE_TYPES = [
  'Máy hàn điện tử',
  'Bếp từ',
  'Nguồn xung',
  'Biến tần (VFD)',
  'Servo Driver',
  'Máy in',
  'Board điều khiển',
  'Thiết bị công nghiệp',
];

export const REPAIR_CASE_LIBRARY = [
  {
    cat: 'Bếp từ',
    brand: 'Sunhouse / Midea',
    errorCode: 'E0',
    symptom: 'Bật lên tít tít báo E0 không nhận nồi',
    check:
      'Kiểm tra trở đồng bộ 240k–820kΩ (1W/2W), tụ cộng hưởng 0.3µF 1200V, tụ lọc 5µF 400V, IC LM339.',
    hv: true,
  },
  {
    cat: 'Máy hàn điện tử',
    brand: 'Jasic / Hồng Ký ZX7',
    errorCode: 'OC (Đèn đỏ)',
    symptom: 'Báo đèn OC không hàn được',
    check:
      'Rút rơ-le nhiệt, đo nguội cọc hàn kiểm tra chập dàn diode D92-02, kiểm tra chân 10 Shutdown SG3525.',
    hv: true,
  },
  {
    cat: 'Nguồn xung',
    brand: 'MeanWell / Tổ ong 12V–24V',
    errorCode: 'NO-OUT / HICCUP',
    symptom: 'Nguồn nháy đèn liên tục hoặc mất áp ra',
    check:
      'Đo tụ lọc nguồn sơ cấp 400V, kiểm tra chập diode thứ cấp, hồi tiếp TL431 + PC817 và tụ khởi động VCC IC PWM.',
    hv: true,
  },
  {
    cat: 'Biến tần (VFD)',
    brand: 'Delta VFD-M / Mitsubishi FR-D700',
    errorCode: 'OC / OV / LU',
    symptom: 'Báo quá dòng (OC) hoặc quá áp DC Bus (OV) khi giảm tốc',
    check:
      'Kiểm tra cách điện động cơ bằng Megohmmeter, đo module IGBT/chỉnh lưu nguội, kiểm tra điện trở xả (braking resistor) và thời gian giảm tốc.',
    hv: true,
  },
  {
    cat: 'Servo Driver',
    brand: 'Panasonic MINAS / Delta ASDA',
    errorCode: 'AL011 / Err21',
    symptom: 'Lỗi mất tín hiệu Encoder hoặc lệch pha xung',
    check:
      'Đo thông mạch cáp encoder (5V, GND, A/B/Z hoặc RS-485), kiểm tra dây chống nhiễu Shield và nguồn nuôi pin encoder tuyệt đối.',
    hv: true,
  },
  {
    cat: 'Máy in',
    brand: 'Canon LBP2900 / HP LaserJet',
    errorCode: 'E000 / Fuser',
    symptom: 'Không sấy chín mực hoặc báo lỗi cụm sấy',
    check:
      'Đo điện trở thanh nhiệt sấy (~40–80Ω), kiểm tra cầu chì nhiệt, cảm biến nhiệt Thermistor và Triac điều khiển sấy.',
    hv: true,
  },
  {
    cat: 'Board điều khiển',
    brand: 'STM32 / ESP32 / PLC Board',
    errorCode: 'NO-BOOT',
    symptom: 'Cắm nguồn nóng chip hoặc không nạp được firmware',
    check:
      'Đo chập rail 3.3V/5V bằng thang thông mạch trước khi cấp nguồn dòng giới hạn; kiểm tra LDO AMS1117, thạch anh và chân BOOT0/NRST.',
    hv: false,
  },
  {
    cat: 'Thiết bị công nghiệp',
    brand: 'Cảm biến / Relay / HMI',
    errorCode: 'COMM-ERR',
    symptom: 'Mất truyền thông RS-485 Modbus hoặc nhiễu tín hiệu Analog',
    check:
      'Kiểm tra điện trở đầu cuối 120Ω, cực tính A+/B-, vòng lặp đất (ground loop) và điện áp nguồn 24VDC ổn định.',
    hv: false,
  },
];

let repairsCache = [];
let selectedId = null;
let searchQ = '';
let catFilter = 'all';

function warrantyEndTs(ts, months) {
  const d = new Date(ts);
  d.setMonth(d.getMonth() + (Number(months) || 0));
  return d.getTime();
}

async function refreshData() {
  repairsCache = await repos.repairs.list();
  if (selectedId && !repairsCache.some((r) => r.id === selectedId)) {
    selectedId = repairsCache[0]?.id || null;
  } else if (!selectedId && repairsCache.length) {
    selectedId = repairsCache[0].id;
  }
}

function renderDetail(rec) {
  if (!rec) {
    return `<div class="card"><div class="empty"><span class="big">🔧</span>Chọn một hồ sơ sửa chữa bên trái hoặc bấm "＋ Nhận máy mới" để bắt đầu quy trình 11 bước.</div></div>`;
  }
  const step = Math.max(1, Math.min(11, Number(rec.step) || 1));
  const points = Array.isArray(rec.measurements) ? rec.measurements : [];
  const endTs = warrantyEndTs(rec.deliveredAt || rec.ts || rec.createdAt, rec.warrantyM || 0);
  const warrantyActive = rec.delivered && rec.warrantyM > 0 && endTs > Date.now();

  return `
    <div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">${esc(rec.device)} <span class="tag mono">${esc(rec.code || rec.id.slice(0, 10))}</span></div>
          <div class="meta" style="margin-top:4px">
            ${rec.deviceType ? `<span class="tag cyan">${esc(rec.deviceType)}</span>` : ''}
            ${rec.brand ? `<span class="tag">${esc(rec.brand)}${rec.model ? ` ${esc(rec.model)}` : ''}</span>` : ''}
            ${rec.errorCode ? `<span class="tag amber mono">Mã lỗi: ${esc(rec.errorCode)}</span>` : ''}
            <span class="tag ${rec.delivered ? 'green' : 'amber'}">${rec.delivered ? 'Đã bàn giao' : `Bước ${step}/11`}</span>
            ${warrantyActive ? `<span class="tag green">BH đến ${new Date(endTs).toLocaleDateString('vi-VN')}</span>` : ''}
          </div>
        </div>
        <div class="btn-row">
          <button type="button" class="btn sm" data-rs-zalo="${esc(rec.id)}">📤 Phiếu Zalo</button>
          <button type="button" class="btn sm primary" data-rs-promote="${esc(rec.id)}">📒 Lưu thành Kiến thức</button>
          <button type="button" class="btn sm danger" data-rs-del="${esc(rec.id)}">🗑 Xóa</button>
        </div>
      </div>

      <!-- Cảnh báo an toàn điện áp cao bắt buộc -->
      <div class="danger-banner" style="margin-top:0;margin-bottom:10px">
        ⚡ <b>An toàn điện &amp; chẩn đoán:</b> Với thiết bị điện lưới / tụ 310V–400V DC, bắt buộc xả tụ qua điện trở và đo điện áp bằng đồng hồ trước khi chạm mạch. Không kết luận hư hỏng chỉ từ ảnh chụp; không gửi thông tin khách hàng cho AI khi chưa được đồng ý.
      </div>

      <!-- Tiến trình 11 bước -->
      <label class="field" style="margin-bottom:10px">
        <span>Tiến trình sửa chữa (Bước ${step}/11 — ${esc(REPAIR_STEPS[step - 1])})</span>
        <select class="input" id="rs-step-sel">
          ${REPAIR_STEPS.map((lbl, i) => `<option value="${i + 1}"${step === i + 1 ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}
        </select>
      </label>

      <form id="rs-update-form">
        <div class="grid-2">
          <label class="field"><span>Triệu chứng tiếp nhận</span><textarea class="input" id="rs-sym" rows="2">${esc(rec.symptom || rec.desc || '')}</textarea></label>
          <label class="field"><span>Nguyên nhân nghi ngờ</span><textarea class="input" id="rs-susp" rows="2">${esc(rec.suspectedCause || '')}</textarea></label>
          <label class="field"><span>Nguyên nhân đã xác minh</span><textarea class="input" id="rs-ver" rows="2">${esc(rec.verifiedCause || '')}</textarea></label>
          <label class="field"><span>Linh kiện thay thế &amp; Kết quả test</span><textarea class="input" id="rs-test" rows="2">${esc(rec.testResult || '')}</textarea></label>
          <label class="field"><span>Chi phí sửa chữa (₫)</span><input class="input mono" id="rs-price" type="number" min="0" value="${Number(rec.price) || 0}"></label>
          <label class="field"><span>Bảo hành (tháng)</span><input class="input mono" id="rs-wm" type="number" min="0" max="60" value="${Number(rec.warrantyM) || 0}"></label>
        </div>
        <div class="btn-row" style="margin-top:8px">
          <button type="submit" class="btn sm primary">💾 Lưu cập nhật hồ sơ</button>
          <button type="button" class="btn sm ${rec.delivered ? 'ghost' : 'success'}" data-rs-deliver="${esc(rec.id)}">${rec.delivered ? '↩ Mở lại đang sửa' : '✓ Xác nhận đã bàn giao'}</button>
        </div>
      </form>

      <!-- Điểm đo & Giá trị đo (Bước 5) -->
      <div style="border-top:1px solid var(--border);margin-top:12px;padding-top:10px">
        <div class="card-title" style="font-size:13.5px;margin-bottom:6px">📏 Điểm đo &amp; Giá trị đo thực tế (${points.length})</div>
        <form id="rs-meas-form" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
          <input class="input" id="rs-mp-name" placeholder="Điểm đo (VD: Tụ lọc 310V, Chân 16 SG3525)" style="flex:2;min-width:160px">
          <input class="input mono" id="rs-mp-val" placeholder="Giá trị (VD: 312VDC / 5.08V)" style="flex:1;min-width:120px">
          <button type="submit" class="btn sm primary">＋ Ghi điểm đo</button>
        </form>
        ${
          points.length
            ? `<div class="eng-table-wrap"><table class="eng-table"><thead><tr><th>Điểm đo</th><th>Giá trị đo</th><th>Thời gian</th></tr></thead><tbody>
                ${points.map((pt) => `<tr><td>${esc(pt.point)}</td><td class="mono"><b>${esc(pt.value)}</b></td><td class="mono tiny muted">${esc(fmtDateTime(pt.ts))}</td></tr>`).join('')}
              </tbody></table></div>`
            : '<div class="small muted">Chưa ghi nhận điểm đo nào.</div>'
        }
      </div>
    </div>`;
}

function renderAll() {
  const root = $('#repair-root');
  if (!root) return;
  const qNorm = normalizeVi(searchQ);
  const filtered = repairsCache.filter((r) => {
    if (catFilter !== 'all' && r.deviceType !== catFilter) return false;
    if (
      qNorm &&
      !normalizeVi(
        `${r.device} ${r.brand || ''} ${r.model || ''} ${r.errorCode || ''} ${r.symptom || r.desc || ''}`,
      ).includes(qNorm)
    ) {
      return false;
    }
    return true;
  });
  const current = repairsCache.find((r) => r.id === selectedId) || null;

  root.innerHTML = `
    <div class="workspace-cols sidebar-split">
      <div>
        <div class="card">
          <div class="card-head">
            <div class="card-title">Hồ sơ sửa chữa (${repairsCache.length})</div>
            <button type="button" class="btn sm primary" id="rs-open-new">＋ Nhận máy</button>
          </div>
          <input class="input" id="rs-search" type="search" value="${esc(searchQ)}" placeholder="Tìm thiết bị, hãng, mã lỗi…" aria-label="Tìm hồ sơ sửa chữa" style="margin-bottom:8px">
          ${
            filtered.length
              ? `<ul class="list">${filtered
                  .map(
                    (r) => `
                  <li class="list-item" style="cursor:pointer;${r.id === selectedId ? 'border-color:var(--cyan);background:var(--cyan-soft)' : ''}" data-rs-sel="${esc(r.id)}">
                    <div class="body">
                      <div class="title">${esc(r.device)}</div>
                      <div class="meta">
                        <span class="tag ${r.delivered ? 'green' : 'amber'}">${r.delivered ? 'Đã giao' : `Bước ${r.step || 1}/11`}</span>
                        ${r.errorCode ? `<span class="tag mono">${esc(r.errorCode)}</span>` : ''}
                        ${r.price ? `<span class="mono">${Math.round(r.price).toLocaleString('vi-VN')}₫</span>` : ''}
                      </div>
                    </div>
                  </li>`,
                  )
                  .join('')}</ul>`
              : '<div class="empty">Chưa có hồ sơ sửa chữa nào. Bấm "＋ Nhận máy" để tạo hồ sơ theo quy trình 11 bước.</div>'
          }
        </div>
      </div>

      <div>
        ${renderDetail(current)}

        <!-- Thư viện Ca sửa 8 nhóm & Mã lỗi phân biệt theo Hãng/Model -->
        <div class="card">
          <div class="card-head">
            <div class="card-title">📚 Thư viện Ca sửa mẫu &amp; Mã lỗi theo Hãng/Model</div>
            <span class="tag cyan">8 nhóm thiết bị · Offline</span>
          </div>
          <div class="chip-scroll" style="margin-bottom:8px">
            <button type="button" class="chip${catFilter === 'all' ? ' active' : ''}" data-rcat="all">Tất cả</button>
            ${DEVICE_TYPES.map((dt) => `<button type="button" class="chip${catFilter === dt ? ' active' : ''}" data-rcat="${esc(dt)}">${esc(dt)}</button>`).join('')}
          </div>
          <div class="eng-table-wrap">
            <table class="eng-table">
              <thead><tr><th>Nhóm / Hãng</th><th>Mã lỗi</th><th>Triệu chứng &amp; Quy trình kiểm tra</th></tr></thead>
              <tbody>
                ${REPAIR_CASE_LIBRARY.filter((c) => catFilter === 'all' || c.cat === catFilter)
                  .map(
                    (c) => `<tr>
                      <td><b>${esc(c.cat)}</b><div class="tiny muted">${esc(c.brand)}</div></td>
                      <td class="mono"><span class="tag ${c.hv ? 'amber' : 'cyan'}">${esc(c.errorCode)}</span></td>
                      <td><b>${esc(c.symptom)}</b><div class="small muted" style="margin-top:2px">${esc(c.check)}</div></td>
                    </tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
          <details style="margin-top:10px">
            <summary class="small" style="cursor:pointer;font-weight:600">Tra bảng đầy đủ Mã lỗi Bếp từ (${INDUCTION_ERRORS.length}) &amp; Máy hàn (${WELDER_FAULTS.length})</summary>
            <ul class="list" style="margin-top:8px">
              ${INDUCTION_ERRORS.map((e) => `<li class="list-item"><div class="body"><div class="title"><span class="tag amber mono">${esc(e.code)}</span> ${esc(e.title)}</div><div class="small muted">${esc(e.cause)}</div></div></li>`).join('')}
              ${WELDER_FAULTS.map((w) => `<li class="list-item"><div class="body"><div class="title"><span class="tag red mono">${esc(w.code)}</span> ${esc(w.title)}</div><div class="small muted">${esc(w.cause)}</div></div></li>`).join('')}
            </ul>
          </details>
        </div>
      </div>
    </div>`;
}

function openNewRepairModal() {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `
    <div class="sheet" style="max-height:86vh;overflow-y:auto" role="dialog" aria-modal="true" aria-label="Tiếp nhận thiết bị sửa chữa">
      <div class="grab"></div>
      <h3>🔧 Bước 1: Tiếp nhận thiết bị mới</h3>
      <form id="rs-new-form">
        <div class="grid-2">
          <label class="field"><span>Tên thiết bị / Khách hàng *</span><input class="input" id="rn-dev" placeholder="VD: Bếp từ Sunhouse — Khách A" required></label>
          <label class="field"><span>Loại thiết bị</span>
            <select class="input" id="rn-type">${DEVICE_TYPES.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>
          </label>
          <label class="field"><span>Hãng (Brand)</span><input class="input" id="rn-brand" placeholder="Sunhouse / Jasic / Delta…"></label>
          <label class="field"><span>Model / Serial</span><input class="input mono" id="rn-model" placeholder="SHD6861 / ZX7-200"></label>
          <label class="field"><span>Mã lỗi hiển thị (nếu có)</span><input class="input mono" id="rn-err" placeholder="E0 / OC / AL011"></label>
          <label class="field"><span>Bảo hành dự kiến (tháng)</span><input class="input mono" id="rn-wm" type="number" min="0" max="60" value="3"></label>
        </div>
        <label class="field" style="margin-top:8px"><span>Triệu chứng &amp; Tình trạng tiếp nhận</span><textarea class="input" id="rn-sym" rows="2"></textarea></label>
        <div class="btn-row" style="margin-top:12px">
          <button type="submit" class="btn primary">✓ Tạo hồ sơ sửa chữa</button>
          <button type="button" class="btn ghost" data-close>Hủy</button>
        </div>
      </form>
    </div>`;
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) wrap.remove();
  });
  wrap.querySelector('#rs-new-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const device = wrap.querySelector('#rn-dev').value.trim();
    if (!device) return;
    const now = Date.now();
    const created = await repos.repairs.create({
      code: `REP-${now.toString(36).toUpperCase().slice(-5)}`,
      device,
      deviceType: wrap.querySelector('#rn-type').value,
      brand: wrap.querySelector('#rn-brand').value.trim(),
      model: wrap.querySelector('#rn-model').value.trim(),
      errorCode: wrap.querySelector('#rn-err').value.trim(),
      symptom: wrap.querySelector('#rn-sym').value.trim(),
      desc: wrap.querySelector('#rn-sym').value.trim(),
      warrantyM: Number(wrap.querySelector('#rn-wm').value) || 0,
      price: 0,
      step: 1,
      status: 'received',
      delivered: false,
      measurements: [],
      photos: [],
      ts: now,
    });
    selectedId = created.id;
    wrap.remove();
    await refreshData();
    renderAll();
    toast(`Đã tạo hồ sơ ${created.code}`);
  });
  document.body.appendChild(wrap);
  setTimeout(() => wrap.querySelector('#rn-dev')?.focus(), 30);
}

export async function openFromSearch(payload = {}) {
  await refreshData();
  if (payload.repairId) selectedId = payload.repairId;
  if (payload.query) searchQ = payload.query;
  renderAll();
}

export async function init() {
  const root = $('#repair-root');
  if (!root) return;
  await refreshData();
  renderAll();
  if (root.dataset.bound) return;
  root.dataset.bound = '1';

  root.addEventListener('input', (e) => {
    if (e.target.id === 'rs-search') {
      searchQ = e.target.value;
      const pos = e.target.selectionStart;
      renderAll();
      const inp = $('#rs-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(pos, pos);
      }
    }
  });

  root.addEventListener('change', async (e) => {
    if (e.target.id === 'rs-step-sel' && selectedId) {
      const step = Number(e.target.value);
      await repos.repairs.update(selectedId, {
        step,
        delivered: step >= 9,
        deliveredAt: step >= 9 ? Date.now() : null,
        status: step >= 9 ? 'delivered' : 'repairing',
      });
      await refreshData();
      renderAll();
    }
  });

  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.target.id === 'rs-update-form' && selectedId) {
      const sym = ($('#rs-sym')?.value || '').trim();
      await repos.repairs.update(selectedId, {
        symptom: sym,
        desc: sym,
        suspectedCause: ($('#rs-susp')?.value || '').trim(),
        verifiedCause: ($('#rs-ver')?.value || '').trim(),
        testResult: ($('#rs-test')?.value || '').trim(),
        price: Math.max(0, num($('#rs-price')?.value) || 0),
        warrantyM: Math.max(0, Math.min(60, num($('#rs-wm')?.value) || 0)),
      });
      await refreshData();
      renderAll();
      toast('💾 Đã lưu hồ sơ sửa chữa');
      return;
    }
    if (e.target.id === 'rs-meas-form' && selectedId) {
      const point = ($('#rs-mp-name')?.value || '').trim();
      const value = ($('#rs-mp-val')?.value || '').trim();
      if (!point || !value) return;
      const rec = repairsCache.find((r) => r.id === selectedId);
      const measurements = [{ point, value, ts: Date.now() }, ...(rec?.measurements || [])];
      await repos.repairs.update(selectedId, { measurements, step: Math.max(5, rec?.step || 1) });
      await refreshData();
      renderAll();
      toast('Đã ghi điểm đo');
    }
  });

  root.addEventListener('click', async (e) => {
    if (e.target.closest('#rs-open-new')) {
      openNewRepairModal();
      return;
    }
    const rcat = e.target.closest('[data-rcat]');
    if (rcat) {
      catFilter = rcat.dataset.rcat;
      renderAll();
      return;
    }
    const sel = e.target.closest('[data-rs-sel]');
    if (sel) {
      selectedId = sel.dataset.rsSel;
      renderAll();
      return;
    }
    const deliv = e.target.closest('[data-rs-deliver]');
    if (deliv) {
      const r = repairsCache.find((x) => x.id === deliv.dataset.rsDeliver);
      if (!r) return;
      const next = !r.delivered;
      await repos.repairs.update(r.id, {
        delivered: next,
        deliveredAt: next ? Date.now() : null,
        step: next ? Math.max(9, r.step || 9) : 8,
        status: next ? 'delivered' : 'repairing',
      });
      await refreshData();
      renderAll();
      toast(next ? '✓ Đã xác nhận bàn giao & kích hoạt bảo hành' : 'Đã mở lại hồ sơ');
      return;
    }
    const prom = e.target.closest('[data-rs-promote]');
    if (prom) {
      const r = repairsCache.find((x) => x.id === prom.dataset.rsPromote);
      if (!r) return;
      await repos.panWiki.create({
        cat: r.deviceType || 'Khác',
        brand: r.brand || '',
        model: r.model || '',
        errorCode: r.errorCode || '',
        symptom: `${r.device}${r.errorCode ? ` [${r.errorCode}]` : ''}: ${r.symptom || r.desc || ''}`,
        fix:
          `${r.verifiedCause || r.suspectedCause || ''} ${r.testResult ? `— ${r.testResult}` : ''}`.trim() ||
          'Đã sửa thành công',
        ts: Date.now(),
      });
      await repos.repairs.update(r.id, { step: 11 });
      await refreshData();
      renderAll();
      toast('📒 Bước 11: Đã lưu ca sửa vào Kho Kiến thức Pan bệnh!');
      return;
    }
    const zalo = e.target.closest('[data-rs-zalo]');
    if (zalo) {
      const r = repairsCache.find((x) => x.id === zalo.dataset.rsZalo);
      if (!r) return;
      const txt = [
        `📋 PHIẾU BÀN GIAO SỬA CHỮA (${r.code || r.id})`,
        `• Thiết bị: ${r.device}${r.brand ? ` (${r.brand} ${r.model || ''})` : ''}`,
        r.verifiedCause ? `• Nguyên nhân: ${r.verifiedCause}` : '',
        r.testResult ? `• Xử lý & kiểm tra: ${r.testResult}` : '',
        r.price ? `• Chi phí: ${Math.round(r.price).toLocaleString('vi-VN')} ₫` : '',
        r.warrantyM ? `• Bảo hành: ${r.warrantyM} tháng` : '',
      ]
        .filter(Boolean)
        .join('\n');
      const ok = await copyText(txt);
      toast(ok ? '📤 Đã copy phiếu bàn giao Zalo' : 'Không copy được');
      return;
    }
    const del = e.target.closest('[data-rs-del]');
    if (del) {
      if (
        typeof window.confirm === 'function' &&
        !window.confirm('Xác nhận xóa hồ sơ sửa chữa này?')
      )
        return;
      await repos.repairs.softDelete(del.dataset.rsDel);
      await refreshData();
      renderAll();
      toast('Đã xóa hồ sơ');
    }
  });
}
