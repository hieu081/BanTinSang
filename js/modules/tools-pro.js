// js/modules/tools-pro.js — Lab Tools Pro Studio UI (Phase 3): 8 nhóm chuyên ngành + SVG Robotics 2R/SCARA + Measurement Chart + Calc History
import { $, esc, num, toast, copyText, downloadFile } from '../utils.js';
import { repos } from '../storage.js';
import { registerSearchCalculators } from '../core/search.js';
import { getPinnedTools, togglePinTool, recordRecentTool } from './dashboard.js';
import { CALC_CATEGORIES, CALCULATOR_CATALOG } from '../calculators/registry.js';
import * as elec from '../calculators/electronics.js';
import * as motion from '../calculators/motion.js';
import * as robotics from '../calculators/robotics.js';
import * as plc from '../calculators/plc.js';
import * as motor from '../calculators/motor.js';
import * as meas from '../calculators/measurement.js';
import * as cnc from '../calculators/cnc.js';
import * as emb from '../calculators/embedded.js';

let activeCategory = 'robotics';
let activeCalcId = 'scara-kinematics';
let lastCopyText = '';

function renderResultHtml({
  title,
  metrics = [],
  steps = [],
  warnings = [],
  assumption = '',
  reference = '',
}) {
  const warnHtml = warnings
    .map(
      (w) =>
        `<div class="${/PHI THỰC TẾ|NGUY HIỂM|KỲ DỊ|CẢNH BÁO|KHÔNG KHẢ THI/i.test(w) ? 'danger-banner' : 'warn-banner'}">${esc(w)}</div>`,
    )
    .join('');
  const gridHtml = metrics.length
    ? `<div class="metric-grid" style="margin-top:8px">${metrics
        .map(
          (m) =>
            `<div class="metric"><div class="lbl">${esc(m.label)}</div><div class="val mono" style="${m.color ? `color:var(--${m.color})` : ''}">${esc(m.value)}</div></div>`,
        )
        .join('')}</div>`
    : '';
  const stepsHtml = steps.length
    ? `<details style="margin-top:8px" open><summary class="small" style="cursor:pointer;font-weight:600;color:var(--cyan)">Các bước tính toán</summary><ol class="step-list mono">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></details>`
    : '';
  const metaHtml =
    assumption || reference
      ? `<div class="small muted" style="margin-top:10px;padding-top:8px;border-top:1px solid var(--border)">${assumption ? `<div><b>Giả thiết:</b> ${esc(assumption)}</div>` : ''}${reference ? `<div style="margin-top:3px"><b>Nguồn tham chiếu:</b> ${esc(reference)}</div>` : ''}</div>`
      : '';

  lastCopyText = [
    `[MechaHub] ${title}`,
    ...metrics.map((m) => `- ${m.label}: ${m.value}`),
    ...(steps.length ? ['Các bước:', ...steps.map((s, i) => `  ${i + 1}. ${s}`)] : []),
    ...(warnings.length ? ['Cảnh báo:', ...warnings.map((w) => `  ! ${w}`)] : []),
  ].join('\n');

  return `${gridHtml}${warnHtml}${stepsHtml}${metaHtml}`;
}

/* ---------- 2D SVG Visualizer cho Robot 2R & SCARA ---------- */
function buildScaraSvg({
  l1,
  l2,
  elbowX,
  elbowY,
  x,
  y,
  rMin,
  rMax,
  targetX = null,
  targetY = null,
  altBranch = null,
  isSingular = false,
}) {
  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const scale = (size * 0.42) / Math.max(1, rMax);
  const px = (vx) => cx + vx * scale;
  const py = (vy) => cy - vy * scale; // Trục Y hướng lên chuẩn toán học

  const altHtml = altBranch
    ? `<line x1="${cx}" y1="${cy}" x2="${px(altBranch.elbowX).toFixed(1)}" y2="${py(altBranch.elbowY).toFixed(1)}" stroke="rgba(167,139,250,0.45)" stroke-width="4" stroke-dasharray="5 4" stroke-linecap="round"/>
       <line x1="${px(altBranch.elbowX).toFixed(1)}" y1="${py(altBranch.elbowY).toFixed(1)}" x2="${px(x).toFixed(1)}" y2="${py(y).toFixed(1)}" stroke="rgba(167,139,250,0.45)" stroke-width="3.5" stroke-dasharray="5 4" stroke-linecap="round"/>`
    : '';

  const targetHtml =
    targetX !== null && targetY !== null
      ? `<circle cx="${px(targetX).toFixed(1)}" cy="${py(targetY).toFixed(1)}" r="6" fill="none" stroke="#f59e0b" stroke-width="2"/>`
      : '';

  return `
  <svg viewBox="0 0 ${size} ${size}" style="width:100%;max-width:360px;display:block;margin:0 auto;background:var(--surface-2);border:1px solid var(--border);border-radius:12px" role="img" aria-label="Mô hình 2D cánh tay Robot 2R SCARA">
    <!-- Lưới trục tọa độ -->
    <line x1="12" y1="${cy}" x2="${size - 12}" y2="${cy}" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>
    <line x1="${cx}" y1="12" x2="${cx}" y2="${size - 12}" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>
    <text x="${size - 18}" y="${cy - 6}" fill="var(--muted)" font-size="10" font-family="monospace">+X</text>
    <text x="${cx + 6}" y="22" fill="var(--muted)" font-size="10" font-family="monospace">+Y</text>
    <!-- Vùng làm việc (Workspace Annulus) -->
    <circle cx="${cx}" cy="${cy}" r="${(rMax * scale).toFixed(1)}" fill="rgba(56,189,248,0.08)" stroke="rgba(56,189,248,0.45)" stroke-dasharray="4 4" stroke-width="1.2"/>
    ${rMin > 0.5 ? `<circle cx="${cx}" cy="${cy}" r="${(rMin * scale).toFixed(1)}" fill="var(--surface-2)" stroke="rgba(245,158,11,0.45)" stroke-dasharray="3 3" stroke-width="1.2"/>` : ''}
    <!-- Nhánh nghiệm thay thế (nếu IK) -->
    ${altHtml}
    <!-- Link 1 & Link 2 -->
    <line x1="${cx}" y1="${cy}" x2="${px(elbowX).toFixed(1)}" y2="${py(elbowY).toFixed(1)}" stroke="${isSingular ? '#f87171' : '#38bdf8'}" stroke-width="7" stroke-linecap="round"/>
    <line x1="${px(elbowX).toFixed(1)}" y1="${py(elbowY).toFixed(1)}" x2="${px(x).toFixed(1)}" y2="${py(y).toFixed(1)}" stroke="${isSingular ? '#fb923c' : '#10b981'}" stroke-width="5.5" stroke-linecap="round"/>
    <!-- Base, Elbow, TCP -->
    <circle cx="${cx}" cy="${cy}" r="7" fill="var(--surface)" stroke="var(--text-strong)" stroke-width="2.2"/>
    <circle cx="${px(elbowX).toFixed(1)}" cy="${py(elbowY).toFixed(1)}" r="5.5" fill="var(--surface)" stroke="#38bdf8" stroke-width="2"/>
    <circle cx="${px(x).toFixed(1)}" cy="${py(y).toFixed(1)}" r="5.5" fill="#10b981" stroke="#ffffff" stroke-width="1.5"/>
    ${targetHtml}
    <text x="10" y="${size - 10}" fill="var(--muted)" font-size="10.5" font-family="monospace">L1=${l1} L2=${l2} · R=[${rMin.toFixed(0)}, ${rMax.toFixed(0)}]mm</text>
  </svg>`;
}

/* ---------- 2D SVG Scatter + Regression Line Plot cho Measurement (3.6) ---------- */
function buildRegressionSvg(reg) {
  if (!reg?.residuals?.length) return '';
  const w = 380;
  const h = 210;
  const pad = 32;
  const xs = reg.residuals.map((r) => r.x);
  const ys = reg.residuals.flatMap((r) => [r.y, r.yPred]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const sx = (v) => pad + ((v - minX) / spanX) * (w - pad * 2);
  const sy = (v) => h - pad - ((v - minY) / spanY) * (h - pad * 2);
  const y1 = reg.slope * minX + reg.intercept;
  const y2 = reg.slope * maxX + reg.intercept;
  return `
  <svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:440px;display:block;margin:10px auto 0;background:var(--surface-2);border:1px solid var(--border);border-radius:10px" role="img" aria-label="Biểu đồ hồi quy tuyến tính">
    <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="var(--border-strong)" stroke-width="1.2"/>
    <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${h - pad}" stroke="var(--border-strong)" stroke-width="1.2"/>
    <line x1="${sx(minX).toFixed(1)}" y1="${sy(y1).toFixed(1)}" x2="${sx(maxX).toFixed(1)}" y2="${sy(y2).toFixed(1)}" stroke="#38bdf8" stroke-width="2.2"/>
    ${reg.residuals
      .map(
        (r) =>
          `<line x1="${sx(r.x).toFixed(1)}" y1="${sy(r.y).toFixed(1)}" x2="${sx(r.x).toFixed(1)}" y2="${sy(r.yPred).toFixed(1)}" stroke="rgba(248,113,113,0.55)" stroke-width="1.2"/>
           <circle cx="${sx(r.x).toFixed(1)}" cy="${sy(r.y).toFixed(1)}" r="3.8" fill="#10b981"/>`,
      )
      .join('')}
    <text x="${pad + 4}" y="18" fill="var(--cyan)" font-size="11" font-family="monospace">${esc(reg.equation)} · R²=${reg.r2.toFixed(4)}</text>
  </svg>`;
}

/* ---------- Render Form & Logic cho từng Calculator ---------- */
function renderCalculatorBody(calcId) {
  const catItem = CALCULATOR_CATALOG.find((c) => c.id === calcId);
  if (!catItem) return '';
  const pinned = getPinnedTools().some((t) => t.id === calcId);

  let formHtml = '';
  switch (calcId) {
    case 'scara-kinematics':
      formHtml = `
        <div class="seg" id="scara-mode" style="margin-bottom:10px">
          <button type="button" data-smode="fk" class="active">Forward Kinematics (Góc → TCP)</button>
          <button type="button" data-smode="ik">Inverse Kinematics (TCP → Góc)</button>
        </div>
        <div class="workspace-cols">
          <div>
            <div class="grid-2">
              <label class="field"><span>L1 (mm)</span><input class="input mono" id="sc-l1" type="number" step="1" value="250"></label>
              <label class="field"><span>L2 (mm)</span><input class="input mono" id="sc-l2" type="number" step="1" value="200"></label>
            </div>
            <div id="sc-fk-inputs">
              <label class="field" style="margin-top:8px"><span>Khớp J1 (°): <b class="mono" id="sc-j1-lbl">30°</b></span>
                <input id="sc-j1" type="range" min="-180" max="180" step="1" value="30" style="width:100%">
              </label>
              <label class="field" style="margin-top:6px"><span>Khớp J2 (°): <b class="mono" id="sc-j2-lbl">45°</b></span>
                <input id="sc-j2" type="range" min="-165" max="165" step="1" value="45" style="width:100%">
              </label>
              <label class="field" style="margin-top:6px"><span>Trục Z / J3 (mm): <b class="mono" id="sc-j3-lbl">50 mm</b></span>
                <input id="sc-j3" type="range" min="0" max="200" step="1" value="50" style="width:100%">
              </label>
            </div>
            <div id="sc-ik-inputs" hidden>
              <div class="grid-2" style="margin-top:8px">
                <label class="field"><span>Target X (mm)</span><input class="input mono" id="sc-tx" type="number" step="1" value="280"></label>
                <label class="field"><span>Target Y (mm)</span><input class="input mono" id="sc-ty" type="number" step="1" value="220"></label>
              </div>
              <div class="grid-2" style="margin-top:6px">
                <label class="field"><span>Target Z (mm)</span><input class="input mono" id="sc-tz" type="number" step="1" value="-50"></label>
                <label class="field"><span>Nhánh hiển thị</span>
                  <select class="input" id="sc-branch">
                    <option value="elbow_down">Elbow-Down (+θ2)</option>
                    <option value="elbow_up">Elbow-Up (-θ2)</option>
                  </select>
                </label>
              </div>
            </div>
            <details style="margin-top:8px">
              <summary class="small muted" style="cursor:pointer">Offset Home, Chiều quay &amp; Giới hạn khớp</summary>
              <div class="grid-2" style="margin-top:6px">
                <label class="field"><span>Offset J1 (°)</span><input class="input mono" id="sc-o1" type="number" value="0"></label>
                <label class="field"><span>Offset J2 (°)</span><input class="input mono" id="sc-o2" type="number" value="0"></label>
                <label class="field"><span>J2 Min (°)</span><input class="input mono" id="sc-j2min" type="number" value="-165"></label>
                <label class="field"><span>J2 Max (°)</span><input class="input mono" id="sc-j2max" type="number" value="165"></label>
              </div>
            </details>
          </div>
          <div id="sc-svg-wrap"></div>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'elec-sp':
      formHtml = `
        <label class="field"><span>Danh sách điện trở (Ω, ngăn cách bằng dấu phẩy hoặc khoảng trắng)</span>
          <input class="input mono" id="f-vals" value="1000, 2200, 4700">
        </label>
        <div id="cp-output"></div>`;
      break;

    case 'elec-cap':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Danh sách tụ (µF)</span><input class="input mono" id="f-vals" value="100, 100"></label>
          <label class="field"><span>Điện áp V (tùy chọn)</span><input class="input mono" id="f-v" type="number" value="24"></label>
          <label class="field"><span>Tần số f (Hz, tùy chọn)</span><input class="input mono" id="f-hz" type="number" value="50"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'elec-rl':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Điện trở R (Ω)</span><input class="input mono" id="f-r" type="number" value="100"></label>
          <label class="field"><span>Điện cảm L (mH)</span><input class="input mono" id="f-l" type="number" value="10"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'elec-power':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Chế độ</span>
            <select class="input" id="f-mode"><option value="dc">DC</option><option value="ac1">AC 1 pha</option><option value="ac3" selected>AC 3 pha</option></select>
          </label>
          <label class="field"><span>Điện áp V (V_L nếu 3 pha)</span><input class="input mono" id="f-v" type="number" value="380"></label>
          <label class="field"><span>Dòng điện I (A)</span><input class="input mono" id="f-i" type="number" step="0.1" value="5"></label>
          <label class="field"><span>Hệ số công suất cos(φ)</span><input class="input mono" id="f-pf" type="number" step="0.01" value="0.85"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'elec-runtime':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Dung lượng Pin (mAh)</span><input class="input mono" id="f-cap" type="number" value="5200"></label>
          <label class="field"><span>Dòng tải trung bình (mA)</span><input class="input mono" id="f-load" type="number" value="800"></label>
          <label class="field"><span>Hiệu suất nguồn (%)</span><input class="input mono" id="f-eff" type="number" value="88"></label>
          <label class="field"><span>Độ sâu xả DoD (%)</span><input class="input mono" id="f-dod" type="number" value="80"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'elec-adcdac':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Độ phân giải (bit)</span><input class="input mono" id="f-bits" type="number" value="12"></label>
          <label class="field"><span>V_ref (V)</span><input class="input mono" id="f-vref" type="number" step="0.1" value="3.3"></label>
          <label class="field"><span>Raw Code → Volt</span><input class="input mono" id="f-raw" type="number" value="2048"></label>
          <label class="field"><span>Điện áp (V) → Code</span><input class="input mono" id="f-vin" type="number" step="0.01" value="1.65"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'elec-freq':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Giá trị</span><input class="input mono" id="f-val" type="number" value="20"></label>
          <label class="field"><span>Đơn vị</span>
            <select class="input" id="f-unit"><option value="hz">Hz</option><option value="khz" selected>kHz</option><option value="mhz">MHz</option><option value="s">giây (s)</option><option value="ms">ms</option><option value="us">µs</option></select>
          </label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'elec-dcdc':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Topology</span><select class="input" id="f-top"><option value="buck">Buck (Hạ áp)</option><option value="boost">Boost (Tăng áp)</option></select></label>
          <label class="field"><span>V_in (V)</span><input class="input mono" id="f-vin" type="number" value="24"></label>
          <label class="field"><span>V_out (V)</span><input class="input mono" id="f-vout" type="number" value="5"></label>
          <label class="field"><span>I_out (A)</span><input class="input mono" id="f-iout" type="number" step="0.1" value="2"></label>
          <label class="field"><span>f_sw (kHz)</span><input class="input mono" id="f-fsw" type="number" value="150"></label>
          <label class="field"><span>Hiệu suất (%)</span><input class="input mono" id="f-eff" type="number" value="90"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'elec-xfmr':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>V1 sơ cấp (V)</span><input class="input mono" id="f-v1" type="number" value="220"></label>
          <label class="field"><span>V2 thứ cấp (V)</span><input class="input mono" id="f-v2" type="number" value="24"></label>
          <label class="field"><span>I2 dòng tải (A)</span><input class="input mono" id="f-i2" type="number" step="0.1" value="3"></label>
          <label class="field"><span>Z2 trở kháng tải (Ω)</span><input class="input mono" id="f-z2" type="number" value="8"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'encoder-motion':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Encoder PPR</span><input class="input mono" id="f-ppr" type="number" value="1000"></label>
          <label class="field"><span>Chế độ Quadrature</span><select class="input" id="f-quad"><option value="1">1× (Cạnh lên A)</option><option value="2">2× (2 cạnh A)</option><option value="4" selected>4× (Đầy đủ A &amp; B)</option></select></label>
          <label class="field"><span>Tốc độ trục (RPM)</span><input class="input mono" id="f-rpm" type="number" value="1500"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'servo-gear':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Xung Encoder / vòng Motor</span><input class="input mono" id="f-ppr" type="number" value="10000"></label>
          <label class="field"><span>Electronic Gear Tử (N)</span><input class="input mono" id="f-gn" type="number" value="1"></label>
          <label class="field"><span>Electronic Gear Mẫu (M)</span><input class="input mono" id="f-gd" type="number" value="1"></label>
          <label class="field"><span>Tỷ số hộp số cơ khí (i)</span><input class="input mono" id="f-i" type="number" value="10"></label>
          <label class="field"><span>RPM Motor</span><input class="input mono" id="f-rpm" type="number" value="3000"></label>
          <label class="field"><span>Mô-men Motor (N·m)</span><input class="input mono" id="f-tq" type="number" step="0.01" value="1.27"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'linear-drive':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Cơ cấu truyền động</span>
            <select class="input" id="f-type"><option value="ballscrew">Vitme bi (Ball Screw)</option><option value="leadscrew">Vitme ren thang (Lead Screw)</option><option value="belt">Đai răng (Belt Drive)</option></select>
          </label>
          <label class="field"><span>RPM Motor</span><input class="input mono" id="f-rpm" type="number" value="1500"></label>
          <label class="field"><span>Bước tiến Vitme (mm)</span><input class="input mono" id="f-lead" type="number" value="5"></label>
          <label class="field"><span>Số răng Pulley (Đai)</span><input class="input mono" id="f-teeth" type="number" value="20"></label>
          <label class="field"><span>Mô-men Motor (N·m)</span><input class="input mono" id="f-tq" type="number" step="0.1" value="1.27"></label>
          <label class="field"><span>Hiệu suất (%)</span><input class="input mono" id="f-eff" type="number" value="90"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'unit-dpos':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Xung Encoder / vòng Motor</span><input class="input mono" id="f-ppr" type="number" value="10000"></label>
          <label class="field"><span>Tỷ số hộp số cơ khí (i)</span><input class="input mono" id="f-i" type="number" value="50"></label>
          <label class="field"><span>Electronic Gear (N / M)</span>
            <div style="display:flex;gap:6px"><input class="input mono" id="f-gn" type="number" value="1" aria-label="Tử số N"><input class="input mono" id="f-gd" type="number" value="1" aria-label="Mẫu số M"></div>
          </label>
          <label class="field"><span>Đơn vị/vòng đầu ra (360° hoặc lead mm)</span><input class="input mono" id="f-urev" type="number" value="360"></label>
          <label class="field"><span>Chiều quay &amp; Home Offset</span>
            <div style="display:flex;gap:6px"><select class="input" id="f-dir" aria-label="Chiều quay"><option value="1">+1 (Thuận)</option><option value="-1">-1 (Đảo)</option></select><input class="input mono" id="f-home" type="number" value="0" aria-label="Home Offset"></div>
          </label>
          <label class="field"><span>Số xung lệnh hiện tại</span><input class="input mono" id="f-pulses" type="number" value="125000"></label>
          <label class="field"><span>DPOS mục tiêu (→ Xung)</span><input class="input mono" id="f-target" type="number" value="90"></label>
          <label class="field"><span>Hiệu chuẩn: Lệnh / Đo thực tế</span>
            <div style="display:flex;gap:6px"><input class="input mono" id="f-cmd" type="number" placeholder="90" aria-label="Lệnh"><input class="input mono" id="f-meas" type="number" placeholder="89.8" aria-label="Đo thực tế"></div>
          </label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'motion-profile':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Quãng đường S (mm hoặc °)</span><input class="input mono" id="f-dist" type="number" value="300"></label>
          <label class="field"><span>Vận tốc tối đa v_max (đv/s)</span><input class="input mono" id="f-vmax" type="number" value="200"></label>
          <label class="field"><span>Gia tốc a (đv/s²)</span><input class="input mono" id="f-acc" type="number" value="500"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'plc-analog':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Preset dải Raw PLC</span>
            <select class="input" id="f-preset">
              ${Object.entries(plc.PLC_RAW_PRESETS)
                .map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`)
                .join('')}
            </select>
          </label>
          <label class="field"><span>Loại tín hiệu</span>
            <select class="input" id="f-sig"><option value="4-20mA">4–20 mA (NAMUR NE43)</option><option value="0-10V">0–10 V</option><option value="raw">Chỉ Raw</option></select>
          </label>
          <label class="field"><span>Raw Min</span><input class="input mono" id="f-rmin" type="number" value="0"></label>
          <label class="field"><span>Raw Max</span><input class="input mono" id="f-rmax" type="number" value="27648"></label>
          <label class="field"><span>Giá trị Raw đọc được</span><input class="input mono" id="f-raw" type="number" value="13824"></label>
          <label class="field"><span>Dải kỹ thuật Min / Max</span>
            <div style="display:flex;gap:6px"><input class="input mono" id="f-emin" type="number" value="0" aria-label="Min"><input class="input mono" id="f-emax" type="number" value="100" aria-label="Max"></div>
          </label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'plc-timing':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Chu kỳ quét Scan Cycle (ms)</span><input class="input mono" id="f-scan" type="number" value="5"></label>
          <label class="field"><span>Timer Preset</span><input class="input mono" id="f-pre" type="number" value="250"></label>
          <label class="field"><span>Timer Timebase (ms)</span><input class="input mono" id="f-tb" type="number" value="10"></label>
          <label class="field"><span>Tần số xung đầu vào (Hz)</span><input class="input mono" id="f-hz" type="number" value="120"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'plc-modbus-crc':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Khung Modbus RTU (Hex bytes, chưa gồm CRC)</span>
            <input class="input mono" id="f-frame" value="01 03 00 00 00 0A">
          </label>
          <label class="field"><span>Tra địa chỉ thanh ghi Modicon (VD: 40001)</span>
            <input class="input mono" id="f-reg" type="number" value="40101">
          </label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'plc-ieee754':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Số thực Float32 → IEEE-754 Hex</span><input class="input mono" id="f-flt" type="number" step="any" value="12.5"></label>
          <label class="field"><span>Hoặc 32-bit Hex → Endianness (ABCD/CDAB/BADC/DCBA)</span><input class="input mono" id="f-hex" value="41480000"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'motor-vfd':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Tần số VFD f (Hz)</span><input class="input mono" id="f-hz" type="number" value="50"></label>
          <label class="field"><span>Số cực động cơ (P)</span><select class="input" id="f-poles"><option value="2">2 cực</option><option value="4" selected>4 cực</option><option value="6">6 cực</option><option value="8">8 cực</option></select></label>
          <label class="field"><span>Tốc độ trục thực (RPM)</span><input class="input mono" id="f-rpm" type="number" value="1440"></label>
          <label class="field"><span>Công suất trục P (kW)</span><input class="input mono" id="f-kw" type="number" step="0.1" value="1.5"></label>
          <label class="field"><span>Điện áp / Dòng / cos(φ)</span>
            <div style="display:flex;gap:4px"><input class="input mono" id="f-v" type="number" value="380" aria-label="V"><input class="input mono" id="f-i" type="number" step="0.1" value="3.4" aria-label="A"><input class="input mono" id="f-pf" type="number" step="0.01" value="0.85" aria-label="PF"></div>
          </label>
          <label class="field"><span>Tỷ số hộp số (i)</span><input class="input mono" id="f-gear" type="number" value="5"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'meas-stats':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Dán dữ liệu (1 cột cho Thống kê hoặc 2 cột X, Y từ Excel/CSV cho Hồi quy)</span>
            <textarea class="input mono" id="f-data" rows="5">1, 2.05
2, 3.98
3, 6.12
4, 7.95
5, 10.08</textarea>
          </label>
          <div>
            <label class="field"><span>Giá trị chuẩn (Reference, tùy chọn cho 1 biến)</span>
              <input class="input mono" id="f-ref" type="number" step="any" placeholder="VD: 10.0">
            </label>
            <div class="btn-row" style="margin-top:8px">
              <button type="button" class="btn sm" id="meas-import-btn">⬆ Import CSV</button>
              <button type="button" class="btn sm" id="meas-export-btn">⬇ Export CSV</button>
              <input type="file" id="meas-csv-file" accept=".csv,.txt" hidden>
            </div>
          </div>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'cnc-speed':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Đường kính dao D (mm)</span><input class="input mono" id="f-d" type="number" step="0.5" value="6"></label>
          <label class="field"><span>Tốc độ cắt V_c (m/phút)</span><input class="input mono" id="f-vc" type="number" value="150"></label>
          <label class="field"><span>Số me cắt (z)</span><input class="input mono" id="f-z" type="number" value="3"></label>
          <label class="field"><span>Chipload f_z (mm/răng)</span><input class="input mono" id="f-fz" type="number" step="0.005" value="0.04"></label>
        </div>
        <div id="cp-output"></div>
        <details style="margin-top:10px">
          <summary class="small" style="cursor:pointer;font-weight:600">📖 Bảng tra nhanh G-code / M-code chuẩn ISO 6983</summary>
          <div class="eng-table-wrap" style="margin-top:6px"><table class="eng-table"><thead><tr><th>Mã</th><th>Nhóm</th><th>Chức năng</th></tr></thead><tbody>
            ${cnc.GCODE_REFERENCE.map((g) => `<tr><td class="mono"><b>${esc(g.code)}</b></td><td>${esc(g.group)}</td><td>${esc(g.desc)}</td></tr>`).join('')}
          </tbody></table></div>
        </details>`;
      break;

    case 'mech-ratio':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>Bánh chủ động (Z1 / D1)</span><input class="input mono" id="f-z1" type="number" value="20"></label>
          <label class="field"><span>Bánh bị động (Z2 / D2)</span><input class="input mono" id="f-z2" type="number" value="60"></label>
          <label class="field"><span>RPM đầu vào</span><input class="input mono" id="f-rpm" type="number" value="1200"></label>
          <label class="field"><span>Mô-men vào (N·m)</span><input class="input mono" id="f-tq" type="number" step="0.1" value="0.8"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'stm32-timer':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>PCLKx (MHz)</span><input class="input mono" id="f-pclk" type="number" value="36"></label>
          <label class="field"><span>APB Prescaler</span><select class="input" id="f-apb"><option value="1">/1 (f_TIM = PCLK)</option><option value="2" selected>/2 (f_TIM = 2×PCLK)</option><option value="4">/4 (f_TIM = 2×PCLK)</option><option value="8">/8</option></select></label>
          <label class="field"><span>Tần số PWM mục tiêu (Hz)</span><input class="input mono" id="f-hz" type="number" value="20000"></label>
          <label class="field"><span>Duty Cycle (%)</span><input class="input mono" id="f-duty" type="number" value="50"></label>
        </div>
        <div id="cp-output"></div>`;
      break;

    case 'emb-comm':
      formHtml = `
        <div class="grid-2">
          <label class="field"><span>UART Clock (MHz) &amp; Baud</span>
            <div style="display:flex;gap:6px"><input class="input mono" id="f-uclk" type="number" value="72" aria-label="Clock MHz"><input class="input mono" id="f-baud" type="number" value="115200" aria-label="Baud"></div>
          </label>
          <label class="field"><span>Địa chỉ I2C 7-bit (Hex)</span><input class="input mono" id="f-i2c" value="0x3C"></label>
          <label class="field"><span>SPI PCLK (MHz) &amp; Divider</span>
            <div style="display:flex;gap:6px"><input class="input mono" id="f-sclk" type="number" value="42" aria-label="SPI Clock"><select class="input" id="f-sdiv" aria-label="SPI Prescaler"><option value="2">/2</option><option value="4" selected>/4</option><option value="8">/8</option><option value="16">/16</option><option value="32">/32</option><option value="64">/64</option></select></div>
          </label>
          <label class="field"><span>ESP32 LEDC: Bits &amp; f_PWM (Hz)</span>
            <div style="display:flex;gap:6px"><input class="input mono" id="f-ebits" type="number" value="10" aria-label="Bits"><input class="input mono" id="f-ehz" type="number" value="20000" aria-label="Target Hz"></div>
          </label>
        </div>
        <div id="cp-output"></div>`;
      break;
  }

  return `
    <div class="card-head">
      <div>
        <div class="card-title">${esc(catItem.name)}</div>
        <div class="formula-box" style="margin-top:6px">${esc(catItem.formula)}</div>
      </div>
      <div class="btn-row">
        <button type="button" class="btn sm ${pinned ? 'primary' : ''}" id="cp-pin-btn">${pinned ? '📌 Đã ghim' : '📌 Ghim'}</button>
        <button type="button" class="btn sm" id="cp-copy-btn">📋 Copy</button>
        <button type="button" class="btn sm" id="cp-save-hist-btn">💾 Lưu lịch sử</button>
        <button type="button" class="btn sm ghost" id="cp-reset-btn">↺ Reset</button>
      </div>
    </div>
    <div id="cp-form-area">${formHtml}</div>`;
}

let scaraMode = 'fk';
let lastMeasReg = null;
let lastCalcSummary = '';

function evaluateActiveCalculator() {
  const out = $('#cp-output');
  if (!out) return;
  const catItem = CALCULATOR_CATALOG.find((c) => c.id === activeCalcId);
  const title = catItem?.name || activeCalcId;

  if (activeCalcId === 'scara-kinematics') {
    const l1 = num($('#sc-l1')?.value);
    const l2 = num($('#sc-l2')?.value);
    const o1 = num($('#sc-o1')?.value) || 0;
    const o2 = num($('#sc-o2')?.value) || 0;
    const j2Min = num($('#sc-j2min')?.value);
    const j2Max = num($('#sc-j2max')?.value);
    const common = {
      l1,
      l2,
      offset1Deg: o1,
      offset2Deg: o2,
      j2Min: Number.isFinite(j2Min) ? j2Min : -165,
      j2Max: Number.isFinite(j2Max) ? j2Max : 165,
    };
    if (scaraMode === 'fk') {
      const j1 = num($('#sc-j1')?.value);
      const j2 = num($('#sc-j2')?.value);
      const j3 = num($('#sc-j3')?.value);
      if ($('#sc-j1-lbl')) $('#sc-j1-lbl').textContent = `${j1}°`;
      if ($('#sc-j2-lbl')) $('#sc-j2-lbl').textContent = `${j2}°`;
      if ($('#sc-j3-lbl')) $('#sc-j3-lbl').textContent = `${j3} mm`;
      const res = robotics.scaraFK({ ...common, j1Deg: j1, j2Deg: j2, j3Mm: j3 });
      if (res.error) {
        out.innerHTML = `<div class="danger-banner">${esc(res.error)}</div>`;
        return;
      }
      $('#sc-svg-wrap').innerHTML = buildScaraSvg({ l1, l2, ...res });
      lastCalcSummary = `FK TCP=(${res.x.toFixed(1)}, ${res.y.toFixed(1)}, ${res.z.toFixed(1)})mm`;
      out.innerHTML = renderResultHtml({
        title,
        metrics: [
          { label: 'TCP X', value: `${res.x.toFixed(2)} mm`, color: 'cyan' },
          { label: 'TCP Y', value: `${res.y.toFixed(2)} mm`, color: 'cyan' },
          { label: 'TCP Z', value: `${res.z.toFixed(2)} mm`, color: 'green' },
          { label: 'Bán kính r', value: `${res.r.toFixed(2)} mm` },
          {
            label: 'det(J)',
            value: `${res.detJ.toFixed(1)} mm²`,
            color: res.isSingular ? 'red' : 'green',
          },
          {
            label: 'Trạng thái',
            value: res.isSingular ? 'KỲ DỊ' : res.withinLimits ? 'Hợp lệ' : 'Vượt khớp',
            color: res.isSingular || !res.withinLimits ? 'red' : 'green',
          },
        ],
        steps: res.steps,
        warnings: res.warnings,
        assumption: res.assumption,
        reference: res.reference,
      });
    } else {
      const tx = num($('#sc-tx')?.value);
      const ty = num($('#sc-ty')?.value);
      const tz = num($('#sc-tz')?.value);
      const branchSel = $('#sc-branch')?.value || 'elbow_down';
      const res = robotics.scaraIK({ ...common, x: tx, y: ty, z: tz });
      if (!res.reachable || res.error) {
        $('#sc-svg-wrap').innerHTML = buildScaraSvg({
          l1: l1 || 250,
          l2: l2 || 200,
          elbowX: l1 || 250,
          elbowY: 0,
          x: (l1 || 250) + (l2 || 200),
          y: 0,
          rMin: Math.abs((l1 || 250) - (l2 || 200)),
          rMax: (l1 || 250) + (l2 || 200),
          targetX: Number.isFinite(tx) ? tx : null,
          targetY: Number.isFinite(ty) ? ty : null,
          isSingular: true,
        });
        out.innerHTML = `<div class="danger-banner">${esc(res.error)}</div>`;
        return;
      }
      const chosen = branchSel === 'elbow_up' ? res.elbowUp : res.elbowDown;
      const alt = branchSel === 'elbow_up' ? res.elbowDown : res.elbowUp;
      $('#sc-svg-wrap').innerHTML = buildScaraSvg({
        l1,
        l2,
        elbowX: chosen.elbowX,
        elbowY: chosen.elbowY,
        x: tx,
        y: ty,
        rMin: res.rMin,
        rMax: res.rMax,
        targetX: tx,
        targetY: ty,
        altBranch: alt,
        isSingular: chosen.isSingular,
      });
      lastCalcSummary = `IK (${chosen.branch}) J1=${chosen.j1Deg.toFixed(1)}° J2=${chosen.j2Deg.toFixed(1)}°`;
      out.innerHTML = renderResultHtml({
        title,
        metrics: [
          {
            label: 'Elbow-Down (J1, J2)',
            value: `${res.elbowDown.j1Deg.toFixed(2)}°, ${res.elbowDown.j2Deg.toFixed(2)}°`,
            color: res.elbowDown.withinLimits ? 'cyan' : 'red',
          },
          {
            label: 'Elbow-Up (J1, J2)',
            value: `${res.elbowUp.j1Deg.toFixed(2)}°, ${res.elbowUp.j2Deg.toFixed(2)}°`,
            color: res.elbowUp.withinLimits ? 'purple' : 'red',
          },
          { label: 'Hành trình J3', value: `${chosen.j3Mm.toFixed(2)} mm` },
          {
            label: 'det(J)',
            value: `${chosen.detJ.toFixed(1)} mm²`,
            color: chosen.isSingular ? 'red' : 'green',
          },
        ],
        steps: res.steps,
        warnings: res.warnings,
        assumption: res.assumption,
        reference: res.reference,
      });
    }
    return;
  }

  let res = null;
  let metrics = [];

  if (activeCalcId === 'elec-sp') {
    res = elec.calcSeriesParallelResistance($('#f-vals')?.value);
    if (!res.error) {
      metrics = [
        { label: 'Nối tiếp R_s', value: `${res.rSeries.toPrecision(5)} Ω`, color: 'cyan' },
        { label: 'Song song R_p', value: `${res.rParallel.toPrecision(5)} Ω`, color: 'green' },
        { label: 'Số phần tử', value: String(res.count) },
      ];
      lastCalcSummary = `Rs=${res.rSeries.toPrecision(4)}Ω, Rp=${res.rParallel.toPrecision(4)}Ω`;
    }
  } else if (activeCalcId === 'elec-cap') {
    res = elec.calcCapacitance({
      values: $('#f-vals')?.value,
      voltageV: num($('#f-v')?.value) || 0,
      freqHz: num($('#f-hz')?.value) || 0,
    });
    if (!res.error) {
      metrics = [
        { label: 'Song song C_p', value: `${res.cParallelUf.toPrecision(4)} µF`, color: 'cyan' },
        { label: 'Nối tiếp C_s', value: `${res.cSeriesUf.toPrecision(4)} µF`, color: 'green' },
        { label: 'Năng lượng ½CV²', value: `${res.energyJ.toPrecision(4)} J` },
        ...(res.xcParOhm !== null
          ? [{ label: 'Dung kháng X_c', value: `${res.xcParOhm.toPrecision(4)} Ω` }]
          : []),
      ];
      lastCalcSummary = `Cp=${res.cParallelUf.toPrecision(4)}µF, E=${res.energyJ.toPrecision(3)}J`;
    }
  } else if (activeCalcId === 'elec-rl') {
    res = elec.calcRL(num($('#f-r')?.value), num($('#f-l')?.value));
    if (!res.error) {
      metrics = [
        { label: 'Hằng số τ = L/R', value: `${res.tauMs.toPrecision(4)} ms`, color: 'cyan' },
        { label: 'Tần số cắt f_c', value: `${res.fcHz.toPrecision(4)} Hz`, color: 'green' },
        { label: 'Xác lập 5τ', value: `${(res.t99S * 1000).toPrecision(4)} ms` },
      ];
      lastCalcSummary = `τ=${res.tauMs.toPrecision(3)}ms, fc=${res.fcHz.toPrecision(4)}Hz`;
    }
  } else if (activeCalcId === 'elec-power') {
    res = elec.calcElectricalPower({
      mode: $('#f-mode')?.value,
      voltageV: num($('#f-v')?.value),
      currentA: num($('#f-i')?.value),
      pf: num($('#f-pf')?.value),
    });
    if (!res.error) {
      metrics = [
        { label: 'Công suất thực P', value: `${res.activeW.toFixed(1)} W`, color: 'green' },
        { label: 'Biểu kiến S', value: `${res.apparentVA.toFixed(1)} VA`, color: 'cyan' },
        { label: 'Phản kháng Q', value: `${res.reactiveVar.toFixed(1)} VAr` },
      ];
      lastCalcSummary = `P=${res.activeW.toFixed(1)}W, S=${res.apparentVA.toFixed(1)}VA`;
    }
  } else if (activeCalcId === 'elec-runtime') {
    res = elec.calcBatteryRuntime({
      capacityMah: num($('#f-cap')?.value),
      loadMa: num($('#f-load')?.value),
      efficiencyPct: num($('#f-eff')?.value),
      dodPct: num($('#f-dod')?.value),
    });
    if (!res.error) {
      metrics = [
        { label: 'Thời gian chạy', value: `${res.hours.toFixed(2)} giờ`, color: 'green' },
        { label: 'Dung lượng hữu ích', value: `${res.usableMah.toFixed(0)} mAh`, color: 'cyan' },
        { label: 'Tốc độ xả', value: `${res.cRate.toFixed(3)} C` },
      ];
      lastCalcSummary = `Runtime ≈ ${res.hours.toFixed(2)}h (${res.cRate.toFixed(2)}C)`;
    }
  } else if (activeCalcId === 'elec-adcdac') {
    res = elec.calcAdcDac({
      bits: num($('#f-bits')?.value),
      vRef: num($('#f-vref')?.value),
      rawCode: $('#f-raw')?.value,
      vInput: $('#f-vin')?.value,
    });
    if (!res.error) {
      metrics = [
        { label: 'V_LSB (endpoint)', value: `${res.lsbEndpointMv.toFixed(4)} mV`, color: 'cyan' },
        { label: 'Max Code', value: String(res.maxCode) },
        { label: 'SQNR lý tưởng', value: `${res.snrIdealDb.toFixed(1)} dB`, color: 'green' },
        ...(res.vOut !== null ? [{ label: 'Raw → Volt', value: `${res.vOut.toFixed(4)} V` }] : []),
        ...(res.codeOut !== null ? [{ label: 'Volt → Code', value: String(res.codeOut) }] : []),
      ];
      lastCalcSummary = `${res.bits}-bit LSB=${res.lsbEndpointMv.toFixed(3)}mV`;
    }
  } else if (activeCalcId === 'elec-freq') {
    res = elec.calcFreqPeriod({ value: num($('#f-val')?.value), unit: $('#f-unit')?.value });
    if (!res.error) {
      metrics = [
        { label: 'Tần số f', value: `${res.freqHz.toPrecision(5)} Hz`, color: 'cyan' },
        { label: 'Chu kỳ T', value: `${res.periodMs.toPrecision(5)} ms`, color: 'green' },
        { label: 'Chu kỳ (µs)', value: `${res.periodUs.toPrecision(5)} µs` },
        { label: 'Tần số góc ω', value: `${res.omegaRadS.toPrecision(5)} rad/s` },
      ];
      lastCalcSummary = `f=${res.freqHz.toPrecision(4)}Hz, T=${res.periodUs.toPrecision(4)}µs`;
    }
  } else if (activeCalcId === 'elec-dcdc') {
    res = elec.calcPowerConverter({
      topology: $('#f-top')?.value,
      vIn: num($('#f-vin')?.value),
      vOut: num($('#f-vout')?.value),
      iOutA: num($('#f-iout')?.value),
      fSwKhz: num($('#f-fsw')?.value),
      effPct: num($('#f-eff')?.value),
    });
    if (!res.error) {
      metrics = [
        { label: 'Duty Cycle D', value: `${res.dutyPct.toFixed(2)} %`, color: 'cyan' },
        {
          label: 'Cuộn cảm L tối thiểu',
          value: `${res.inductanceUh.toFixed(1)} µH`,
          color: 'green',
        },
        { label: 'I_peak cuộn cảm', value: `${res.iPeakA.toFixed(2)} A` },
        { label: 'Dòng vào TB', value: `${res.iInAvgA.toFixed(2)} A` },
      ];
      lastCalcSummary = `${res.topology} D=${res.dutyPct.toFixed(1)}%, L=${res.inductanceUh.toFixed(1)}µH`;
    }
  } else if (activeCalcId === 'elec-xfmr') {
    res = elec.calcTransformer({
      v1: num($('#f-v1')?.value),
      v2: num($('#f-v2')?.value),
      i2: num($('#f-i2')?.value) || 0,
      z2: num($('#f-z2')?.value) || 0,
    });
    if (!res.error) {
      metrics = [
        { label: 'Tỷ số N1/N2', value: res.turnsRatio.toPrecision(4), color: 'cyan' },
        { label: 'Dòng sơ cấp I1', value: `${res.i1.toPrecision(4)} A`, color: 'green' },
        { label: 'Công suất S', value: `${res.powerVA.toFixed(1)} VA` },
        { label: 'Trở kháng Z1', value: `${res.z1Reflected.toPrecision(4)} Ω` },
      ];
      lastCalcSummary = `a=${res.turnsRatio.toPrecision(3)}, I1=${res.i1.toPrecision(3)}A`;
    }
  } else if (activeCalcId === 'encoder-motion') {
    res = motion.calcEncoderPro({
      ppr: num($('#f-ppr')?.value),
      quadMode: Number($('#f-quad')?.value),
      rpm: num($('#f-rpm')?.value),
    });
    if (!res.error) {
      metrics = [
        { label: 'CPR (xung/vòng)', value: String(res.cpr), color: 'cyan' },
        { label: 'Xung / Độ', value: res.pulsePerDeg.toFixed(4) },
        { label: 'Độ / Xung', value: `${res.degPerPulse.toFixed(5)}°`, color: 'green' },
        { label: 'Tần số đếm', value: `${(res.freqHz / 1000).toFixed(2)} kHz` },
      ];
      lastCalcSummary = `CPR=${res.cpr}, f=${(res.freqHz / 1000).toFixed(1)}kHz`;
    }
  } else if (activeCalcId === 'servo-gear') {
    res = motion.calcServoGearbox({
      encoderPpr: num($('#f-ppr')?.value),
      gearNum: num($('#f-gn')?.value),
      gearDen: num($('#f-gd')?.value),
      mechGearRatio: num($('#f-i')?.value),
      motorRpm: num($('#f-rpm')?.value),
      motorTorqueNm: num($('#f-tq')?.value),
    });
    if (!res.error) {
      metrics = [
        { label: 'Xung/vòng đầu ra', value: res.cmdPulsesPerOutputRev.toFixed(0), color: 'cyan' },
        { label: 'Tốc độ đầu ra', value: `${res.outputRpm.toFixed(1)} RPM`, color: 'green' },
        { label: 'Mô-men đầu ra', value: `${res.outputTorqueNm.toFixed(2)} N·m`, color: 'green' },
        { label: 'Tần số xung lệnh', value: `${(res.cmdFreqHz / 1000).toFixed(1)} kHz` },
      ];
      lastCalcSummary = `Out=${res.outputRpm.toFixed(1)}RPM, T=${res.outputTorqueNm.toFixed(2)}Nm`;
    }
  } else if (activeCalcId === 'linear-drive') {
    res = motion.calcLinearDrive({
      type: $('#f-type')?.value,
      motorRpm: num($('#f-rpm')?.value),
      leadMm: num($('#f-lead')?.value),
      pulleyTeeth: num($('#f-teeth')?.value),
      motorTorqueNm: num($('#f-tq')?.value),
      efficiencyPct: num($('#f-eff')?.value),
    });
    if (!res.error) {
      metrics = [
        {
          label: 'Vận tốc tuyến tính',
          value: `${res.linearSpeedMmS.toFixed(2)} mm/s`,
          color: 'cyan',
        },
        { label: 'Lực đẩy F', value: `${res.thrustN.toFixed(1)} N`, color: 'green' },
        { label: 'Lực đẩy (kgf)', value: `${res.thrustKgf.toFixed(1)} kgf` },
        { label: 'Hành trình/vòng', value: `${res.mmPerShaftRev.toFixed(2)} mm` },
      ];
      lastCalcSummary = `v=${res.linearSpeedMmS.toFixed(1)}mm/s, F=${res.thrustN.toFixed(0)}N`;
    }
  } else if (activeCalcId === 'unit-dpos') {
    res = motion.calcUnitDpos({
      encoderPulsesPerMotorRev: num($('#f-ppr')?.value),
      mechGearRatio: num($('#f-i')?.value),
      electronicGearNum: num($('#f-gn')?.value),
      electronicGearDen: num($('#f-gd')?.value),
      unitsPerOutputRev: num($('#f-urev')?.value),
      direction: Number($('#f-dir')?.value),
      homeOffset: num($('#f-home')?.value) || 0,
      commandPulses: num($('#f-pulses')?.value) || 0,
      targetDpos: $('#f-target')?.value,
      commandedDelta: $('#f-cmd')?.value || null,
      measuredActual: $('#f-meas')?.value || null,
    });
    if (!res.error) {
      metrics = [
        { label: 'UNITS (xung/đơn vị)', value: res.unitsParam.toFixed(4), color: 'cyan' },
        { label: 'DPOS hiện tại', value: res.dposFromPulses.toFixed(4), color: 'green' },
        ...(res.pulsesForTarget !== null
          ? [{ label: 'Xung tới mục tiêu', value: `${Math.round(res.pulsesForTarget)} xung` }]
          : []),
        ...(res.calibratedUnits !== null
          ? [
              {
                label: 'UNITS sau hiệu chuẩn',
                value: res.calibratedUnits.toFixed(4),
                color: 'amber',
              },
            ]
          : []),
      ];
      lastCalcSummary = `UNITS=${res.unitsParam.toFixed(2)}, DPOS=${res.dposFromPulses.toFixed(2)}`;
    }
  } else if (activeCalcId === 'motion-profile') {
    res = motion.calcTrapezoidalProfile({
      distance: num($('#f-dist')?.value),
      vMax: num($('#f-vmax')?.value),
      accel: num($('#f-acc')?.value),
    });
    if (!res.error) {
      metrics = [
        {
          label: 'Dạng quỹ đạo',
          value: res.shape === 'triangular' ? 'Tam giác' : 'Hình thang',
          color: 'cyan',
        },
        { label: 'Tổng thời gian T', value: `${res.tTotal.toFixed(3)} s`, color: 'green' },
        { label: 'v_peak thực tế', value: `${res.vPeak.toFixed(2)} đv/s` },
        {
          label: 't_acc / t_cruise',
          value: `${res.tAcc.toFixed(3)}s / ${res.tCruise.toFixed(3)}s`,
        },
      ];
      lastCalcSummary = `${res.shape} T=${res.tTotal.toFixed(3)}s`;
    }
  } else if (activeCalcId === 'plc-analog') {
    res = plc.calcAnalogScaling({
      rawVal: num($('#f-raw')?.value),
      rawMin: num($('#f-rmin')?.value),
      rawMax: num($('#f-rmax')?.value),
      engMin: num($('#f-emin')?.value),
      engMax: num($('#f-emax')?.value),
      signalType: $('#f-sig')?.value,
    });
    if (!res.error) {
      metrics = [
        { label: 'Giá trị kỹ thuật', value: res.engVal.toFixed(3), color: 'green' },
        { label: 'Phần trăm dải', value: `${res.pct.toFixed(2)} %`, color: 'cyan' },
        ...(res.signalVal !== null
          ? [{ label: 'Tín hiệu vật lý', value: `${res.signalVal.toFixed(3)} ${res.signalUnit}` }]
          : []),
      ];
      lastCalcSummary = `Eng=${res.engVal.toFixed(2)} (${res.pct.toFixed(1)}%)`;
    }
  } else if (activeCalcId === 'plc-timing') {
    res = plc.calcPlcTiming({
      scanMs: num($('#f-scan')?.value),
      preset: num($('#f-pre')?.value),
      timebaseMs: num($('#f-tb')?.value),
      inputFreqHz: num($('#f-hz')?.value) || 0,
    });
    if (!res.error) {
      metrics = [
        { label: 'Thời gian Timer', value: `${res.timerTotalS.toFixed(3)} s`, color: 'cyan' },
        {
          label: 'f_max ngõ vào thường',
          value: `${res.maxStandardInputHz.toFixed(1)} Hz`,
          color: 'green',
        },
        { label: 'Độ trễ I/O xấu nhất', value: `${res.worstCaseLatencyMs.toFixed(1)} ms` },
      ];
      lastCalcSummary = `Timer=${res.timerTotalS.toFixed(2)}s, f_max=${res.maxStandardInputHz.toFixed(0)}Hz`;
    }
  } else if (activeCalcId === 'plc-modbus-crc') {
    const crcRes = plc.calcModbusCrc16($('#f-frame')?.value);
    const regRes = plc.calcModbusRegister(num($('#f-reg')?.value));
    if (crcRes.error) {
      res = crcRes;
    } else {
      res = crcRes;
      metrics = [
        { label: 'Modbus CRC-16', value: crcRes.crcHex, color: 'cyan' },
        { label: 'Truyền Lo → Hi', value: crcRes.wireOrderHex, color: 'green' },
        ...(!regRes.error
          ? [
              {
                label: `Thanh ghi ${regRes.address}`,
                value: `${regRes.fcRead} · Offset ${regRes.protocolOffsetDec} (${regRes.protocolOffsetHex})`,
              },
            ]
          : []),
      ];
      lastCalcSummary = `CRC=${crcRes.wireOrderHex}`;
    }
  } else if (activeCalcId === 'plc-ieee754') {
    const fRes = plc.float32ToIeee754(num($('#f-flt')?.value));
    const eRes = plc.convertEndianness32($('#f-hex')?.value);
    if (fRes.error) {
      res = fRes;
    } else {
      res = {
        steps: [
          `Float32 ${fRes.float32} → IEEE-754 Hex: ${fRes.hex} (Hi=${fRes.wordHi}, Lo=${fRes.wordLo})`,
          `Sign=${fRes.sign} | Exp=${fRes.exponentBits} (2^${fRes.exponentUnbiased}) | Mantissa=${fRes.mantissaBits}`,
          ...(!eRes.error
            ? [
                `Endianness của ${$('#f-hex')?.value}: ABCD=${eRes.ABCD.float32.toPrecision(6)} | CDAB=${eRes.CDAB.float32.toPrecision(6)} | DCBA=${eRes.DCBA.float32.toPrecision(6)}`,
              ]
            : []),
        ],
        assumption: 'Chuẩn IEEE-754 Single Precision 32-bit.',
        reference: 'IEEE Std 754-2019',
      };
      metrics = [
        { label: 'IEEE-754 Hex', value: fRes.hex, color: 'cyan' },
        { label: 'Word Hi / Lo', value: `${fRes.wordHi} / ${fRes.wordLo}` },
        ...(!eRes.error
          ? [{ label: 'CDAB (Word Swap)', value: eRes.CDAB.float32.toPrecision(5), color: 'green' }]
          : []),
      ];
      lastCalcSummary = `${fRes.float32} -> ${fRes.hex}`;
    }
  } else if (activeCalcId === 'motor-vfd') {
    res = motor.calcInductionMotorVfd({
      freqHz: num($('#f-hz')?.value),
      poles: Number($('#f-poles')?.value),
      actualRpm: num($('#f-rpm')?.value),
      powerKw: num($('#f-kw')?.value),
      voltageV: num($('#f-v')?.value),
      currentA: num($('#f-i')?.value),
      pf: num($('#f-pf')?.value),
      gearRatio: num($('#f-gear')?.value),
    });
    if (!res.error) {
      metrics = [
        { label: 'Tốc độ đồng bộ n_s', value: `${res.syncRpm.toFixed(0)} RPM`, color: 'cyan' },
        { label: 'Độ trượt Slip', value: `${res.slipPct.toFixed(2)} %` },
        { label: 'Mô-men trục Motor', value: `${res.torqueNm.toFixed(2)} N·m`, color: 'green' },
        {
          label: 'Đầu ra hộp số',
          value: `${res.gearOutRpm.toFixed(1)} RPM · ${res.gearOutTorqueNm.toFixed(1)} N·m`,
        },
      ];
      lastCalcSummary = `ns=${res.syncRpm}RPM, s=${res.slipPct.toFixed(1)}%, T=${res.torqueNm.toFixed(2)}Nm`;
    }
  } else if (activeCalcId === 'meas-stats') {
    const rows = meas.parseTabularData($('#f-data')?.value);
    const hasPairs = rows.length >= 2 && rows.every((r) => r.length >= 2);
    if (hasPairs) {
      res = meas.calcLinearRegression(rows);
      lastMeasReg = res.error ? null : res;
      if (!res.error) {
        metrics = [
          { label: 'Phương trình OLS', value: res.equation, color: 'cyan' },
          { label: 'Hệ số R²', value: res.r2.toFixed(6), color: 'green' },
          { label: 'MAE / RMSE', value: `${res.mae.toPrecision(4)} / ${res.rmse.toPrecision(4)}` },
          { label: 'Số cặp mẫu n', value: String(res.n) },
        ];
        lastCalcSummary = `${res.equation}, R²=${res.r2.toFixed(4)}`;
      }
    } else {
      lastMeasReg = null;
      res = meas.calcStatistics(rows.flat(), { referenceValue: $('#f-ref')?.value || null });
      if (!res.error) {
        metrics = [
          {
            label: 'Mean / Median',
            value: `${res.mean.toPrecision(5)} / ${res.median.toPrecision(5)}`,
            color: 'cyan',
          },
          {
            label: 'StdDev Mẫu s (n-1)',
            value: res.sampleStdDev !== null ? res.sampleStdDev.toPrecision(4) : '—',
            color: 'green',
          },
          { label: 'StdDev Tổng thể σ (n)', value: res.popStdDev.toPrecision(4) },
          {
            label: 'Repeatability (±3s)',
            value: res.repeatability3s !== null ? `±${res.repeatability3s.toPrecision(4)}` : '—',
          },
        ];
        lastCalcSummary = `Mean=${res.mean.toPrecision(4)}, s=${res.sampleStdDev?.toPrecision(3) ?? '—'}`;
      }
    }
  } else if (activeCalcId === 'cnc-speed') {
    res = cnc.calcCncMachining({
      diameterMm: num($('#f-d')?.value),
      cuttingSpeedMMin: num($('#f-vc')?.value),
      flutes: num($('#f-z')?.value),
      chipLoadMm: num($('#f-fz')?.value),
    });
    if (!res.error) {
      metrics = [
        { label: 'Spindle RPM', value: `${Math.round(res.spindleRpm)} RPM`, color: 'cyan' },
        { label: 'Feed Rate F', value: `${res.feedRateMmMin.toFixed(0)} mm/phút`, color: 'green' },
        { label: 'Bước tiến/vòng', value: `${res.feedPerRevMm.toFixed(3)} mm/v` },
      ];
      lastCalcSummary = `n=${Math.round(res.spindleRpm)}RPM, F=${res.feedRateMmMin.toFixed(0)}mm/min`;
    }
  } else if (activeCalcId === 'mech-ratio') {
    res = cnc.calcMechRatio({
      driverSize: num($('#f-z1')?.value),
      drivenSize: num($('#f-z2')?.value),
      inputRpm: num($('#f-rpm')?.value),
      inputTorqueNm: num($('#f-tq')?.value),
    });
    if (!res.error) {
      metrics = [
        { label: 'Tỷ số truyền i', value: `${res.ratio.toFixed(3)} : 1`, color: 'cyan' },
        { label: 'RPM đầu ra', value: `${res.outputRpm.toFixed(1)} RPM`, color: 'green' },
        { label: 'Mô-men ra', value: `${res.outputTorqueNm.toFixed(2)} N·m` },
      ];
      lastCalcSummary = `i=${res.ratio.toFixed(2)}, out=${res.outputRpm.toFixed(1)}RPM`;
    }
  } else if (activeCalcId === 'stm32-timer') {
    res = emb.calcStm32Timer({
      pclkMhz: num($('#f-pclk')?.value),
      apbPrescaler: Number($('#f-apb')?.value),
      targetHz: num($('#f-hz')?.value),
      dutyPct: num($('#f-duty')?.value),
    });
    if (!res.error) {
      metrics = [
        { label: 'f_TIM_CLK', value: `${res.timClkMhz} MHz`, color: 'cyan' },
        { label: 'PSC / ARR', value: `${res.psc} / ${res.arr}`, color: 'green' },
        { label: 'CCR (Duty)', value: `${res.ccr} (${res.actualDutyPct.toFixed(1)}%)` },
        {
          label: 'f thực / Sai số',
          value: `${res.fActual.toFixed(1)} Hz (${res.errPct.toFixed(3)}%)`,
        },
      ];
      lastCalcSummary = `PSC=${res.psc}, ARR=${res.arr}, f=${res.fActual.toFixed(0)}Hz`;
    }
  } else if (activeCalcId === 'emb-comm') {
    const uRes = emb.calcUartBaud({
      periphClkMhz: num($('#f-uclk')?.value),
      baudRate: num($('#f-baud')?.value),
    });
    const iRes = emb.calcI2cAddress($('#f-i2c')?.value);
    const sRes = emb.calcSpiClock({
      pclkMhz: num($('#f-sclk')?.value),
      prescaler: Number($('#f-sdiv')?.value),
    });
    const eRes = emb.calcEsp32Ledc({
      resolutionBits: num($('#f-ebits')?.value),
      targetHz: num($('#f-ehz')?.value),
    });
    res = {
      steps: [
        ...(uRes.steps || []),
        ...(iRes.steps || []),
        ...(sRes.steps || []),
        ...(eRes.steps || []),
      ],
      warnings: [...(uRes.warnings || []), ...(iRes.warnings || []), ...(eRes.warnings || [])],
      assumption: 'Tổng hợp nhanh tham số giao tiếp & định thời cho STM32 / ESP32.',
      reference: 'ST RM0008 / RM0090; NXP UM10204; Espressif ESP-IDF LEDC',
    };
    metrics = [
      {
        label: 'UART BRR / Sai số',
        value: uRes.error ? 'Lỗi' : `${uRes.brrHex} (${uRes.errPct.toFixed(2)}%)`,
        color: 'cyan',
      },
      {
        label: 'I2C 8-bit W / R',
        value: iRes.error ? 'Lỗi' : `${iRes.write8Hex} / ${iRes.read8Hex}`,
        color: 'green',
      },
      { label: 'SPI SCK', value: sRes.error ? 'Lỗi' : `${sRes.sckMhz.toFixed(2)} MHz` },
      {
        label: 'ESP32 LEDC f_max',
        value: eRes.error ? 'Lỗi' : `${(eRes.maxFreqHz / 1000).toFixed(1)} kHz`,
        color: eRes.feasible ? 'green' : 'red',
      },
    ];
    lastCalcSummary = `UART=${uRes.brrHex || '—'}, I2C=${iRes.write8Hex || '—'}, SPI=${sRes.sckMhz?.toFixed(1) || '—'}MHz`;
  }

  if (!res) return;
  if (res.error) {
    out.innerHTML = `<div class="danger-banner">${esc(res.error)}</div>`;
    return;
  }
  const extraSvg =
    activeCalcId === 'meas-stats' && lastMeasReg ? buildRegressionSvg(lastMeasReg) : '';
  out.innerHTML =
    renderResultHtml({
      title,
      metrics,
      steps: res.steps || [],
      warnings: res.warnings || [],
      assumption: res.assumption || '',
      reference: res.reference || '',
    }) + extraSvg;
}

function renderStudio() {
  const root = $('#tools-pro-root');
  if (!root) return;
  const catCalcs = CALCULATOR_CATALOG.filter((c) => c.category === activeCategory);
  if (!catCalcs.some((c) => c.id === activeCalcId) && catCalcs.length) {
    activeCalcId = catCalcs[0].id;
  }

  root.innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <div class="card-head">
        <div class="card-title">🧮 Bộ công cụ tính toán Cơ điện tử chuyên sâu (Phase 3 Pro)</div>
        <span class="tag green mono">${CALCULATOR_CATALOG.length} calculators · Offline</span>
      </div>
      <div class="chip-scroll" id="pro-cat-bar" style="margin-bottom:10px">
        ${CALC_CATEGORIES.map(
          (cat) =>
            `<button type="button" class="chip${activeCategory === cat.id ? ' active' : ''}" data-pcat="${cat.id}">${cat.icon} ${esc(cat.label)}</button>`,
        ).join('')}
      </div>
      <div class="workspace-cols sidebar-split">
        <div>
          <ul class="list" id="pro-calc-list">
            ${catCalcs
              .map(
                (c) =>
                  `<li class="list-item" style="cursor:pointer;${c.id === activeCalcId ? 'border-color:var(--cyan);background:var(--cyan-soft)' : ''}" data-pcalc="${esc(c.id)}">
                    <div class="body">
                      <div class="title">${esc(c.name)}</div>
                      <div class="tiny mono muted">${esc(c.formula)}</div>
                    </div>
                  </li>`,
              )
              .join('')}
          </ul>
        </div>
        <div class="card" style="margin:0;background:var(--surface-2)" id="pro-calc-panel">
          ${renderCalculatorBody(activeCalcId)}
        </div>
      </div>
    </div>`;

  evaluateActiveCalculator();
}

export function selectCalculator(calcId) {
  const found = CALCULATOR_CATALOG.find((c) => c.id === calcId);
  if (!found) return false;
  activeCategory = found.category;
  activeCalcId = found.id;
  recordRecentTool({ id: found.id, name: found.name, category: found.categoryLabel });
  renderStudio();
  $('#tools-pro-root')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return true;
}

export function initToolsPro() {
  registerSearchCalculators(CALCULATOR_CATALOG);
  const root = $('#tools-pro-root');
  if (!root || root.dataset.bound) return;
  root.dataset.bound = '1';
  renderStudio();

  root.addEventListener('click', async (e) => {
    const catBtn = e.target.closest('[data-pcat]');
    if (catBtn) {
      activeCategory = catBtn.dataset.pcat;
      const first = CALCULATOR_CATALOG.find((c) => c.category === activeCategory);
      if (first) activeCalcId = first.id;
      renderStudio();
      return;
    }
    const calcRow = e.target.closest('[data-pcalc]');
    if (calcRow) {
      selectCalculator(calcRow.dataset.pcalc);
      return;
    }
    const smode = e.target.closest('[data-smode]');
    if (smode) {
      scaraMode = smode.dataset.smode;
      root
        .querySelectorAll('#scara-mode button')
        .forEach((b) => b.classList.toggle('active', b === smode));
      const fkBox = $('#sc-fk-inputs');
      const ikBox = $('#sc-ik-inputs');
      if (fkBox) fkBox.hidden = scaraMode !== 'fk';
      if (ikBox) ikBox.hidden = scaraMode !== 'ik';
      evaluateActiveCalculator();
      return;
    }
    if (e.target.closest('#cp-pin-btn')) {
      const catItem = CALCULATOR_CATALOG.find((c) => c.id === activeCalcId);
      if (catItem) {
        const pinned = togglePinTool({
          id: catItem.id,
          name: catItem.name,
          category: catItem.categoryLabel,
        });
        toast(pinned ? '📌 Đã ghim công cụ lên Dashboard' : 'Đã bỏ ghim công cụ');
        renderStudio();
      }
      return;
    }
    if (e.target.closest('#cp-copy-btn')) {
      const ok = await copyText(lastCopyText || '');
      toast(ok ? '📋 Đã sao chép kết quả tính toán' : 'Không thể sao chép');
      return;
    }
    if (e.target.closest('#cp-save-hist-btn')) {
      const catItem = CALCULATOR_CATALOG.find((c) => c.id === activeCalcId);
      await repos.calcHistory.create({
        calcId: activeCalcId,
        calcName: catItem?.name || activeCalcId,
        summary: lastCalcSummary || catItem?.formula || '',
      });
      toast('💾 Đã lưu vào Lịch sử tính toán (IndexedDB)');
      return;
    }
    if (e.target.closest('#cp-reset-btn')) {
      renderStudio();
      toast('↺ Đã đặt lại thông số mẫu');
      return;
    }
    if (e.target.closest('#meas-import-btn')) {
      $('#meas-csv-file')?.click();
      return;
    }
    if (e.target.closest('#meas-export-btn')) {
      if (!lastMeasReg) {
        toast('Cần dữ liệu 2 cột (X, Y) hồi quy để xuất CSV');
        return;
      }
      downloadFile('mechahub-regression.csv', meas.regressionToCsv(lastMeasReg), 'text/csv');
      toast('⬇ Đã xuất file CSV kết quả hồi quy');
    }
  });

  root.addEventListener('input', (e) => {
    if (e.target.closest('#cp-form-area')) evaluateActiveCalculator();
  });

  root.addEventListener('change', (e) => {
    if (e.target.id === 'f-preset') {
      const p = plc.PLC_RAW_PRESETS[e.target.value];
      if (p) {
        if ($('#f-rmin')) $('#f-rmin').value = String(p.rawMin);
        if ($('#f-rmax')) $('#f-rmax').value = String(p.rawMax);
      }
    }
    if (e.target.id === 'meas-csv-file' && e.target.files?.[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        const ta = $('#f-data');
        if (ta) {
          ta.value = String(reader.result || '').trim();
          evaluateActiveCalculator();
          toast('Đã nạp dữ liệu CSV');
        }
      };
      reader.readAsText(e.target.files[0]);
      e.target.value = '';
      return;
    }
    if (e.target.closest('#cp-form-area')) evaluateActiveCalculator();
  });
}
