// js/modules/projects.js — Project Workspace & BOM Manager (Phase 4.1 & 4.2) trên IndexedDB
import {
  $,
  esc,
  safeHttpUrl,
  num,
  toast,
  downloadFile,
  normalizeVi,
  fmtDateTime,
} from '../utils.js';
import { repos } from '../storage.js';

export const PROJECT_TEMPLATES = [
  { id: 'blank', name: 'Dự án trống', description: '', tags: [], tasks: [] },
  {
    id: 'scara',
    name: 'Robot SCARA',
    description:
      'Thiết kế cơ khí, động học FK/IK, điều khiển servo & hiệu chuẩn TCP cho cánh tay Robot SCARA 4 bậc tự do.',
    tags: ['Robotics', 'SCARA', 'Servo'],
    tasks: [
      'Tính toán không gian làm việc & FK/IK',
      'Chọn hộp số & động cơ trục J1/J2/J3',
      'Đấu nối tủ điện & cấu hình UNIT/DPOS',
      'Hiệu chuẩn điểm gốc Home & kiểm thử độ lặp lại',
    ],
  },
  {
    id: 'stm32-esp32',
    name: 'STM32 / ESP32 Embedded',
    description:
      'Phát triển firmware nhúng, cấu hình Clock/Timer/PWM/ADC và giao tiếp ngoại vi I2C/SPI/UART/CAN.',
    tags: ['STM32', 'ESP32', 'Embedded'],
    tasks: [
      'Thiết kế sơ đồ nguyên lý & PCB',
      'Cấu hình Clock Tree, Timer PWM & DMA',
      'Viết driver cảm biến & kiểm thử truyền thông',
      'Đo dòng tiêu thụ & stress test 24h',
    ],
  },
  {
    id: 'plc',
    name: 'PLC & Automation',
    description:
      'Tủ điện điều khiển tự động hóa PLC, cảm biến 4–20mA/0–10V, truyền thông Modbus RTU/TCP và HMI.',
    tags: ['PLC', 'Modbus', 'Automation'],
    tasks: [
      'Lập bảng I/O & địa chỉ Modbus',
      'Cấu hình Analog Scaling & bảo vệ đứt dây',
      'Viết chương trình Ladder/ST & interlock an toàn',
      'FAT & chạy thử tải',
    ],
  },
  {
    id: 'digital-twin',
    name: 'Digital Twin',
    description:
      'Mô hình hóa bản sao số hệ thống cơ điện tử, đồng bộ telemetry thực tế và mô phỏng quỹ đạo.',
    tags: ['DigitalTwin', 'ROS2', 'MuJoCo'],
    tasks: [
      'Xuất mô hình URDF/MJCF từ CAD',
      'Thiết lập cầu nối telemetry độ trễ thấp',
      'Đối chiếu sai số mô phỏng vs thực nghiệm (RMSE)',
    ],
  },
  {
    id: 'repair-prj',
    name: 'Electronics Repair Project',
    description:
      'Dự án phục hồi, cải tạo hoặc phân tích ngược bo mạch điện tử công suất / thiết bị công nghiệp.',
    tags: ['Repair', 'PowerElectronics'],
    tasks: [
      'Đo nguội & vẽ lại sơ đồ khối mạch nguồn',
      'Kiểm tra linh kiện công suất & mạch kích',
      'Thay thế linh kiện, kiểm tra xung & chạy tải giả',
    ],
  },
  {
    id: 'research',
    name: 'Nghiên cứu khoa học',
    description:
      'Đề tài NCKH: đặt giả thuyết, thiết kế thực nghiệm, thu thập dữ liệu, phân tích thống kê & viết bài báo.',
    tags: ['Research', 'Measurement'],
    tasks: [
      'Tổng quan tài liệu & xác định khoảng trống nghiên cứu',
      'Thiết kế mô hình thí nghiệm & quy trình đo',
      'Phân tích hồi quy/RMSE & hoàn thiện bản thảo',
    ],
  },
  {
    id: 'software',
    name: 'Dự án phần mềm kỹ thuật',
    description:
      'Phát triển ứng dụng điều khiển, giám sát SCADA/HMI, công cụ tính toán hoặc PWA kỹ thuật.',
    tags: ['Software', 'HMI'],
    tasks: [
      'Thiết kế kiến trúc & giao thức giao tiếp',
      'Triển khai core logic & unit tests',
      'Kiểm thử tích hợp & đóng gói phát hành',
    ],
  },
  {
    id: 'student',
    name: 'Đồ án sinh viên',
    description:
      'Đồ án môn học / Đồ án tốt nghiệp ngành Cơ điện tử — theo dõi tiến độ, BOM linh kiện và thuyết minh.',
    tags: ['ĐồÁn', 'Mechatronics'],
    tasks: [
      'Duyệt đề cương & phương án thiết kế',
      'Lập bảng BOM & đặt mua linh kiện',
      'Chế tạo, lắp ráp & lập trình',
      'Đo đạc thực nghiệm & viết báo cáo bảo vệ',
    ],
  },
];

const STATUS_LABELS = {
  planning: 'Lên kế hoạch',
  active: 'Đang thực hiện',
  paused: 'Tạm dừng',
  completed: 'Hoàn thành',
  archived: 'Lưu trữ',
};

const PURCHASE_LABELS = {
  pending: 'Chưa mua',
  ordered: 'Đã đặt',
  purchased: 'Đã mua',
  cancelled: 'Hủy',
};

const STOCK_LABELS = {
  in_stock: 'Có sẵn',
  low_stock: 'Sắp hết',
  out_of_stock: 'Chưa có',
};

/** Tính tổng chi phí BOM chính xác (tránh lỗi cộng số thực dấu phẩy động) */
export function computeBomSummary(items = []) {
  let totalCents = 0;
  let pendingCents = 0;
  let totalQty = 0;
  for (const it of items) {
    const qty = Number(it.quantity) || 0;
    const price = Number(it.unitPrice) || 0;
    if (qty <= 0 || price < 0) continue;
    const lineCents = Math.round(qty * price * 100);
    totalCents += lineCents;
    totalQty += qty;
    if (it.purchaseStatus === 'pending' || it.purchaseStatus === 'ordered') {
      pendingCents += lineCents;
    }
  }
  return {
    totalCost: totalCents / 100,
    pendingCost: pendingCents / 100,
    totalQty,
    itemCount: items.length,
  };
}

/** Export BOM ra CSV chuẩn (có escape dấu ngoặc kép) */
export function bomToCsv(items = []) {
  const escCsv = (v) => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header =
    'partNumber,description,quantity,unitPrice,totalCost,supplier,purchaseStatus,stockStatus,alternativePart,datasheetUrl,purchaseUrl,notes';
  const rows = items.map((it) => {
    const total = Math.round((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0) * 100) / 100;
    return [
      it.partNumber,
      it.description,
      it.quantity,
      it.unitPrice,
      total,
      it.supplier,
      it.purchaseStatus,
      it.stockStatus,
      it.alternativePart,
      it.datasheetUrl,
      it.purchaseUrl,
      it.notes,
    ]
      .map(escCsv)
      .join(',');
  });
  return [header, ...rows].join('\n');
}

/** Parse CSV nhập BOM (hỗ trợ trường có dấu ngoặc kép) */
export function parseBomCsv(csvText) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return { items: [], errors: ['Tệp CSV rỗng'] };

  const parseLine = (line) => {
    const cols = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') inQ = false;
        else cur += ch;
      } else if (ch === '"') {
        inQ = true;
      } else if (ch === ',' || ch === ';') {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  };

  const firstCols = parseLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCols.some(
    (c) => c.includes('part') || c.includes('linh') || c.includes('qty') || c.includes('quantity'),
  );
  const startIdx = hasHeader ? 1 : 0;

  const items = [];
  const errors = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cols = parseLine(lines[i]);
    const partNumber = (cols[0] || '').trim();
    if (!partNumber) {
      errors.push(`Dòng ${i + 1}: thiếu Part Number`);
      continue;
    }
    const description = cols[1] || '';
    const quantity = Number((cols[2] || '1').replace(',', '.'));
    const unitPrice = Number((cols[3] || '0').replace(',', '.'));
    if (!Number.isFinite(quantity) || quantity <= 0) {
      errors.push(`Dòng ${i + 1}: số lượng không hợp lệ (${cols[2]})`);
      continue;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      errors.push(`Dòng ${i + 1}: đơn giá không hợp lệ (${cols[3]})`);
      continue;
    }
    items.push({
      partNumber: partNumber.slice(0, 160),
      description: description.slice(0, 500),
      quantity,
      unitPrice,
      supplier: (cols[5] || '').slice(0, 160),
      purchaseStatus: ['pending', 'ordered', 'purchased', 'cancelled'].includes(cols[6])
        ? cols[6]
        : 'pending',
      stockStatus: ['in_stock', 'low_stock', 'out_of_stock'].includes(cols[7])
        ? cols[7]
        : 'out_of_stock',
      alternativePart: (cols[8] || '').slice(0, 200),
      datasheetUrl: safeHttpUrl(cols[9] || ''),
      purchaseUrl: safeHttpUrl(cols[10] || ''),
      notes: (cols[11] || '').slice(0, 1000),
    });
  }
  return { items, errors };
}

/* ---------- UI State & Rendering ---------- */
let projectsCache = [];
let bomsCache = [];
let selectedProjectId = null;
let searchQuery = '';
let statusFilter = 'all';
let bomFilterPending = false;

async function refreshData() {
  [projectsCache, bomsCache] = await Promise.all([repos.projects.list(), repos.boms.list()]);
  if (selectedProjectId && !projectsCache.some((p) => p.id === selectedProjectId)) {
    selectedProjectId = projectsCache[0]?.id || null;
  } else if (!selectedProjectId && projectsCache.length) {
    selectedProjectId = projectsCache[0].id;
  }
}

function renderProjectDetail(project) {
  if (!project) {
    return `<div class="card"><div class="empty"><span class="big">📁</span>Chọn một dự án bên trái hoặc tạo dự án mới từ 9 template Cơ điện tử để quản lý nhật ký, công việc và BOM.</div></div>`;
  }
  const prjBoms = bomsCache.filter((b) => b.projectId === project.id);
  const shownBoms = bomFilterPending
    ? prjBoms.filter((b) => b.purchaseStatus !== 'purchased')
    : prjBoms;
  const bomSum = computeBomSummary(prjBoms);
  const tasks = Array.isArray(project.tasks) ? project.tasks : [];
  const logs = Array.isArray(project.logs) ? project.logs : [];

  return `
    <div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">${esc(project.name)}</div>
          <div class="meta" style="margin-top:4px">
            <span class="tag ${project.status === 'completed' ? 'green' : project.status === 'archived' ? '' : 'cyan'}">${esc(STATUS_LABELS[project.status] || project.status)}</span>
            <span class="tag mono">Tiến độ: ${Math.round(project.progress || 0)}%</span>
            ${project.deadline ? `<span class="tag amber mono">Hạn: ${esc(project.deadline)}</span>` : ''}
            ${(project.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
          </div>
        </div>
        <div class="btn-row">
          <button type="button" class="btn sm" data-prj-dup="${esc(project.id)}">⧉ Nhân bản</button>
          <button type="button" class="btn sm" data-prj-export="${esc(project.id)}">⬇ Export</button>
          <button type="button" class="btn sm" data-prj-archive="${esc(project.id)}">${project.status === 'archived' ? '↩ Mở lại' : '📦 Lưu trữ'}</button>
          <button type="button" class="btn sm danger" data-prj-del="${esc(project.id)}">🗑 Xóa</button>
        </div>
      </div>

      ${project.description ? `<p class="small" style="margin:0 0 10px">${esc(project.description)}</p>` : ''}
      ${project.githubUrl ? `<div class="small" style="margin-bottom:10px">GitHub: <a href="${esc(safeHttpUrl(project.githubUrl) || '#')}" target="_blank" rel="noopener noreferrer">${esc(project.githubUrl)}</a></div>` : ''}

      <div class="grid-2" style="margin-bottom:12px">
        <label class="field"><span>Trạng thái</span>
          <select class="input" id="prj-edit-status">
            ${Object.entries(STATUS_LABELS)
              .map(
                ([k, v]) =>
                  `<option value="${k}"${project.status === k ? ' selected' : ''}>${esc(v)}</option>`,
              )
              .join('')}
          </select>
        </label>
        <label class="field"><span>Tiến độ (%): <b class="mono" id="prj-prog-val">${Math.round(project.progress || 0)}%</b></span>
          <input id="prj-edit-progress" type="range" min="0" max="100" step="5" value="${Math.round(project.progress || 0)}" style="width:100%">
        </label>
      </div>

      <!-- Tasks -->
      <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:8px">
        <div class="card-title" style="font-size:13.5px;margin-bottom:6px">☑ Công việc cần làm (${tasks.filter((t) => t.done).length}/${tasks.length})</div>
        <form id="prj-task-form" style="display:flex;gap:6px;margin-bottom:8px">
          <input class="input" id="prj-task-input" placeholder="Thêm công việc mới…" aria-label="Công việc mới">
          <button class="btn sm primary" type="submit" style="flex:none">＋ Thêm</button>
        </form>
        ${
          tasks.length
            ? `<ul class="list">${tasks
                .map(
                  (t, i) => `
              <li class="list-item${t.done ? ' done' : ''}">
                <button type="button" class="check${t.done ? ' on' : ''}" data-ptask-toggle="${i}" aria-label="Đổi trạng thái công việc">✓</button>
                <div class="body"><div class="title">${esc(t.text)}</div></div>
                <button type="button" class="del-btn" data-ptask-del="${i}" aria-label="Xóa công việc">✕</button>
              </li>`,
                )
                .join('')}</ul>`
            : '<div class="small muted">Chưa có công việc nào.</div>'
        }
      </div>

      <!-- Nhật ký kỹ thuật dự án -->
      <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:12px">
        <div class="card-title" style="font-size:13.5px;margin-bottom:6px">📓 Nhật ký kỹ thuật &amp; Kết quả đo (${logs.length})</div>
        <form id="prj-log-form" style="display:flex;gap:6px;margin-bottom:8px">
          <input class="input" id="prj-log-input" placeholder="Ghi nhật ký đo đạc / thử nghiệm / thay đổi thông số…" aria-label="Nhật ký kỹ thuật">
          <button class="btn sm primary" type="submit" style="flex:none">＋ Ghi</button>
        </form>
        ${
          logs.length
            ? `<ul class="list">${logs
                .slice(0, 15)
                .map(
                  (l) =>
                    `<li class="list-item"><div class="body"><div class="title">${esc(l.text)}</div><div class="meta"><span class="mono">${esc(fmtDateTime(l.ts))}</span></div></div></li>`,
                )
                .join('')}</ul>`
            : '<div class="small muted">Chưa có nhật ký kỹ thuật.</div>'
        }
      </div>
    </div>

    <!-- 4.2 BOM Manager tích hợp -->
    <div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">🧾 BOM Manager — ${esc(project.name)}</div>
          <div class="small muted">Tổng dự toán: <b class="mono" style="color:var(--green)">${Math.round(bomSum.totalCost).toLocaleString('vi-VN')} ₫</b> · Chưa mua: <b class="mono" style="color:var(--amber)">${Math.round(bomSum.pendingCost).toLocaleString('vi-VN')} ₫</b></div>
        </div>
        <div class="btn-row">
          <button type="button" class="btn sm ${bomFilterPending ? 'primary' : ''}" id="bom-filter-pending">Chưa mua</button>
          <button type="button" class="btn sm" id="bom-import-csv">⬆ Import CSV</button>
          <button type="button" class="btn sm" id="bom-export-csv">⬇ Export CSV</button>
          <input type="file" id="bom-csv-file" accept=".csv,text/csv" hidden>
        </div>
      </div>

      <form id="bom-add-form" style="margin-bottom:12px">
        <div class="grid-2">
          <label class="field"><span>Part Number *</span><input class="input mono" id="bom-pn" placeholder="VD: STM32F103C8T6" required></label>
          <label class="field"><span>Mô tả linh kiện</span><input class="input" id="bom-desc" placeholder="MCU ARM Cortex-M3 72MHz"></label>
          <label class="field"><span>Số lượng &amp; Đơn giá (₫)</span>
            <div style="display:flex;gap:6px"><input class="input mono" id="bom-qty" type="number" min="1" step="any" value="1" aria-label="Số lượng"><input class="input mono" id="bom-price" type="number" min="0" step="any" value="45000" aria-label="Đơn giá"></div>
          </label>
          <label class="field"><span>Nhà cung cấp &amp; Mã thay thế</span>
            <div style="display:flex;gap:6px"><input class="input" id="bom-sup" placeholder="LCSC / TheGioiIC" aria-label="Nhà cung cấp"><input class="input" id="bom-alt" placeholder="Mã thay thế" aria-label="Mã thay thế"></div>
          </label>
          <label class="field"><span>Trạng thái mua / Tồn kho</span>
            <div style="display:flex;gap:6px">
              <select class="input" id="bom-pstat" aria-label="Trạng thái mua">${Object.entries(
                PURCHASE_LABELS,
              )
                .map(([k, v]) => `<option value="${k}">${v}</option>`)
                .join('')}</select>
              <select class="input" id="bom-sstat" aria-label="Tồn kho">${Object.entries(
                STOCK_LABELS,
              )
                .map(([k, v]) => `<option value="${k}">${v}</option>`)
                .join('')}</select>
            </div>
          </label>
          <label class="field"><span>Link Datasheet / Mua hàng</span>
            <input class="input mono" id="bom-url" placeholder="https://...">
          </label>
        </div>
        <button type="submit" class="btn sm primary" style="margin-top:8px">＋ Thêm linh kiện vào BOM</button>
      </form>

      ${
        shownBoms.length
          ? `<div class="eng-table-wrap"><table class="eng-table">
              <thead><tr><th>Part Number</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th><th>Mua / Kho</th><th>Thao tác</th></tr></thead>
              <tbody>
                ${shownBoms
                  .map((b) => {
                    const line =
                      Math.round((Number(b.quantity) || 0) * (Number(b.unitPrice) || 0) * 100) /
                      100;
                    return `<tr>
                      <td>
                        <b class="mono">${esc(b.partNumber)}</b>
                        ${b.description ? `<div class="tiny muted">${esc(b.description)}</div>` : ''}
                        ${b.supplier ? `<div class="tiny muted">NCC: ${esc(b.supplier)}${b.alternativePart ? ` · Alt: ${esc(b.alternativePart)}` : ''}</div>` : ''}
                      </td>
                      <td class="mono">${b.quantity}</td>
                      <td class="mono">${Math.round(b.unitPrice).toLocaleString('vi-VN')}₫</td>
                      <td class="mono"><b>${Math.round(line).toLocaleString('vi-VN')}₫</b></td>
                      <td>
                        <button type="button" class="btn sm ${b.purchaseStatus === 'purchased' ? 'success' : ''}" data-bom-cycle="${esc(b.id)}">${esc(PURCHASE_LABELS[b.purchaseStatus] || b.purchaseStatus)}</button>
                        <div class="tiny muted" style="margin-top:2px">${esc(STOCK_LABELS[b.stockStatus] || '')}</div>
                      </td>
                      <td><button type="button" class="del-btn" data-bom-del="${esc(b.id)}" aria-label="Xóa dòng BOM">✕</button></td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table></div>`
          : '<div class="empty">Chưa có linh kiện BOM nào trong dự án này.</div>'
      }
    </div>`;
}

function renderAll() {
  const root = $('#projects-root');
  if (!root) return;
  const qNorm = normalizeVi(searchQuery);
  const filtered = projectsCache.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (
      qNorm &&
      !normalizeVi(`${p.name} ${p.description} ${(p.tags || []).join(' ')}`).includes(qNorm)
    )
      return false;
    return true;
  });
  const current = projectsCache.find((p) => p.id === selectedProjectId) || null;

  root.innerHTML = `
    <div class="workspace-cols sidebar-split">
      <div>
        <div class="card">
          <div class="card-head">
            <div class="card-title">Dự án (${projectsCache.length})</div>
            <button type="button" class="btn sm primary" id="prj-open-create">＋ Tạo mới</button>
          </div>
          <input class="input" id="prj-search" type="search" value="${esc(searchQuery)}" placeholder="Tìm dự án, tag…" aria-label="Tìm dự án" style="margin-bottom:8px">
          <div class="chip-scroll" style="margin-bottom:8px">
            <button type="button" class="chip${statusFilter === 'all' ? ' active' : ''}" data-pstat="all">Tất cả</button>
            <button type="button" class="chip${statusFilter === 'active' ? ' active' : ''}" data-pstat="active">Đang chạy</button>
            <button type="button" class="chip${statusFilter === 'completed' ? ' active' : ''}" data-pstat="completed">Hoàn thành</button>
            <button type="button" class="chip${statusFilter === 'archived' ? ' active' : ''}" data-pstat="archived">Lưu trữ</button>
          </div>
          ${
            filtered.length
              ? `<ul class="list">${filtered
                  .map(
                    (p) => `
                  <li class="list-item" style="cursor:pointer;${p.id === selectedProjectId ? 'border-color:var(--cyan);background:var(--cyan-soft)' : ''}" data-prj-select="${esc(p.id)}">
                    <div class="body">
                      <div class="title">${esc(p.name)}</div>
                      <div class="meta">
                        <span class="tag ${p.status === 'completed' ? 'green' : 'cyan'}">${esc(STATUS_LABELS[p.status] || p.status)}</span>
                        <span class="mono">${Math.round(p.progress || 0)}%</span>
                      </div>
                    </div>
                  </li>`,
                  )
                  .join('')}</ul>`
              : '<div class="empty">Chưa có dự án nào. Bấm "＋ Tạo mới" để bắt đầu từ 9 template Cơ điện tử.</div>'
          }
        </div>
      </div>
      <div>${renderProjectDetail(current)}</div>
    </div>`;
}

function openCreateProjectModal() {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `
    <div class="sheet" style="max-height:86vh;overflow-y:auto" role="dialog" aria-modal="true" aria-label="Tạo dự án mới">
      <div class="grab"></div>
      <h3>📁 Tạo Dự án Cơ điện tử mới</h3>
      <form id="prj-create-form">
        <label class="field"><span>Chọn Template (9 mẫu)</span>
          <select class="input" id="prj-tpl">
            ${PROJECT_TEMPLATES.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}
          </select>
        </label>
        <label class="field" style="margin-top:8px"><span>Tên dự án *</span><input class="input" id="prj-name" placeholder="VD: Cánh tay SCARA 4 bậc tự do STM32" required></label>
        <label class="field" style="margin-top:8px"><span>Mô tả mục tiêu</span><textarea class="input" id="prj-desc" rows="2"></textarea></label>
        <div class="grid-2" style="margin-top:8px">
          <label class="field"><span>Ngày bắt đầu</span><input class="input mono" id="prj-start" type="date" value="${new Date().toISOString().slice(0, 10)}"></label>
          <label class="field"><span>Deadline</span><input class="input mono" id="prj-due" type="date"></label>
        </div>
        <div class="grid-2" style="margin-top:8px">
          <label class="field"><span>Tags (dấu phẩy)</span><input class="input" id="prj-tags" placeholder="STM32, Robotics, PCB"></label>
          <label class="field"><span>GitHub Repo URL</span><input class="input mono" id="prj-gh" placeholder="https://github.com/..."></label>
        </div>
        <div class="btn-row" style="margin-top:12px">
          <button class="btn primary" type="submit">✓ Tạo dự án</button>
          <button class="btn ghost" type="button" data-close>Hủy</button>
        </div>
      </form>
    </div>`;

  const applyTpl = () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === wrap.querySelector('#prj-tpl').value);
    if (!tpl) return;
    const desc = wrap.querySelector('#prj-desc');
    const tags = wrap.querySelector('#prj-tags');
    if (desc && !desc.value) desc.value = tpl.description;
    if (tags && !tags.value) tags.value = tpl.tags.join(', ');
  };
  wrap.querySelector('#prj-tpl').addEventListener('change', () => {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === wrap.querySelector('#prj-tpl').value);
    if (!tpl) return;
    wrap.querySelector('#prj-desc').value = tpl.description;
    wrap.querySelector('#prj-tags').value = tpl.tags.join(', ');
  });
  applyTpl();

  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) wrap.remove();
  });
  wrap.querySelector('#prj-create-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = wrap.querySelector('#prj-name').value.trim();
    if (!name) return;
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === wrap.querySelector('#prj-tpl').value);
    const tags = wrap
      .querySelector('#prj-tags')
      .value.split(/[,;]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    const created = await repos.projects.create({
      name,
      description: wrap.querySelector('#prj-desc').value.trim(),
      status: 'active',
      startDate: wrap.querySelector('#prj-start').value,
      deadline: wrap.querySelector('#prj-due').value,
      progress: 0,
      tags,
      githubUrl: safeHttpUrl(wrap.querySelector('#prj-gh').value.trim()),
      tasks: (tpl?.tasks || []).map((text) => ({ text, done: false })),
      logs: [],
      measurements: [],
      specs: {},
      references: [],
      notes: '',
    });
    selectedProjectId = created.id;
    wrap.remove();
    await refreshData();
    renderAll();
    toast(`Đã tạo dự án "${name}"`);
  });
  document.body.appendChild(wrap);
  setTimeout(() => wrap.querySelector('#prj-name')?.focus(), 30);
}

export async function selectProject(id) {
  selectedProjectId = id;
  await refreshData();
  renderAll();
}

export async function init() {
  const root = $('#projects-root');
  if (!root) return;
  await refreshData();
  renderAll();
  if (root.dataset.bound) return;
  root.dataset.bound = '1';

  root.addEventListener('input', async (e) => {
    if (e.target.id === 'prj-search') {
      searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      renderAll();
      const inp = $('#prj-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(pos, pos);
      }
      return;
    }
    if (e.target.id === 'prj-edit-progress' && selectedProjectId) {
      const val = Number(e.target.value);
      if ($('#prj-prog-val')) $('#prj-prog-val').textContent = `${val}%`;
      await repos.projects.update(selectedProjectId, { progress: val });
      await refreshData();
    }
  });

  root.addEventListener('change', async (e) => {
    if (e.target.id === 'prj-edit-status' && selectedProjectId) {
      await repos.projects.update(selectedProjectId, { status: e.target.value });
      await refreshData();
      renderAll();
      return;
    }
    if (e.target.id === 'bom-csv-file' && e.target.files?.[0] && selectedProjectId) {
      const reader = new FileReader();
      reader.onload = async () => {
        const parsed = parseBomCsv(reader.result);
        for (const it of parsed.items) {
          await repos.boms.create({ ...it, projectId: selectedProjectId });
        }
        await refreshData();
        renderAll();
        toast(
          `Đã nhập ${parsed.items.length} dòng BOM${parsed.errors.length ? ` (${parsed.errors.length} dòng lỗi)` : ''}`,
        );
      };
      reader.readAsText(e.target.files[0]);
      e.target.value = '';
    }
  });

  root.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.target.id === 'prj-task-form' && selectedProjectId) {
      const text = ($('#prj-task-input')?.value || '').trim();
      if (!text) return;
      const p = projectsCache.find((x) => x.id === selectedProjectId);
      const tasks = [...(p?.tasks || []), { text, done: false }];
      await repos.projects.update(selectedProjectId, { tasks });
      await refreshData();
      renderAll();
      return;
    }
    if (e.target.id === 'prj-log-form' && selectedProjectId) {
      const text = ($('#prj-log-input')?.value || '').trim();
      if (!text) return;
      const p = projectsCache.find((x) => x.id === selectedProjectId);
      const logs = [{ text, ts: Date.now() }, ...(p?.logs || [])];
      await repos.projects.update(selectedProjectId, { logs });
      await refreshData();
      renderAll();
      return;
    }
    if (e.target.id === 'bom-add-form' && selectedProjectId) {
      const partNumber = ($('#bom-pn')?.value || '').trim();
      const quantity = num($('#bom-qty')?.value);
      const unitPrice = num($('#bom-price')?.value) || 0;
      if (!partNumber || !(quantity > 0) || unitPrice < 0) {
        toast('Nhập Part Number, số lượng > 0 và đơn giá ≥ 0');
        return;
      }
      await repos.boms.create({
        projectId: selectedProjectId,
        partNumber,
        description: ($('#bom-desc')?.value || '').trim(),
        quantity,
        unitPrice,
        supplier: ($('#bom-sup')?.value || '').trim(),
        alternativePart: ($('#bom-alt')?.value || '').trim(),
        purchaseStatus: $('#bom-pstat')?.value || 'pending',
        stockStatus: $('#bom-sstat')?.value || 'out_of_stock',
        purchaseUrl: safeHttpUrl($('#bom-url')?.value || ''),
        datasheetUrl: '',
        notes: '',
      });
      await refreshData();
      renderAll();
      toast(`Đã thêm ${partNumber} vào BOM`);
    }
  });

  root.addEventListener('click', async (e) => {
    if (e.target.closest('#prj-open-create')) {
      openCreateProjectModal();
      return;
    }
    const statBtn = e.target.closest('[data-pstat]');
    if (statBtn) {
      statusFilter = statBtn.dataset.pstat;
      renderAll();
      return;
    }
    const sel = e.target.closest('[data-prj-select]');
    if (sel) {
      selectedProjectId = sel.dataset.prjSelect;
      renderAll();
      return;
    }
    const dup = e.target.closest('[data-prj-dup]');
    if (dup) {
      const orig = projectsCache.find((p) => p.id === dup.dataset.prjDup);
      if (!orig) return;
      const copy = await repos.projects.create({
        ...orig,
        id: undefined,
        name: `${orig.name} (Bản sao)`,
      });
      const origBoms = bomsCache.filter((b) => b.projectId === orig.id);
      for (const b of origBoms) {
        await repos.boms.create({ ...b, id: undefined, projectId: copy.id });
      }
      selectedProjectId = copy.id;
      await refreshData();
      renderAll();
      toast('Đã nhân bản dự án kèm BOM');
      return;
    }
    const exp = e.target.closest('[data-prj-export]');
    if (exp) {
      const p = projectsCache.find((x) => x.id === exp.dataset.prjExport);
      if (!p) return;
      const prjBoms = bomsCache.filter((b) => b.projectId === p.id);
      downloadFile(`project-${p.id}.json`, JSON.stringify({ project: p, boms: prjBoms }, null, 2));
      toast('Đã xuất JSON dự án');
      return;
    }
    const arch = e.target.closest('[data-prj-archive]');
    if (arch) {
      const p = projectsCache.find((x) => x.id === arch.dataset.prjArchive);
      if (!p) return;
      await repos.projects.update(p.id, {
        status: p.status === 'archived' ? 'active' : 'archived',
      });
      await refreshData();
      renderAll();
      return;
    }
    const del = e.target.closest('[data-prj-del]');
    if (del) {
      if (
        typeof window.confirm === 'function' &&
        !window.confirm('Xác nhận xóa dự án này (tạo tombstone đồng bộ)?')
      )
        return;
      await repos.projects.softDelete(del.dataset.prjDel);
      await refreshData();
      renderAll();
      toast('Đã xóa dự án');
      return;
    }
    const tt = e.target.closest('[data-ptask-toggle]');
    if (tt && selectedProjectId) {
      const p = projectsCache.find((x) => x.id === selectedProjectId);
      const idx = Number(tt.dataset.ptaskToggle);
      const tasks = (p?.tasks || []).map((t, i) => (i === idx ? { ...t, done: !t.done } : t));
      const donePct = tasks.length
        ? Math.round((tasks.filter((x) => x.done).length / tasks.length) * 100)
        : p.progress;
      await repos.projects.update(selectedProjectId, { tasks, progress: donePct });
      await refreshData();
      renderAll();
      return;
    }
    const td = e.target.closest('[data-ptask-del]');
    if (td && selectedProjectId) {
      const p = projectsCache.find((x) => x.id === selectedProjectId);
      const idx = Number(td.dataset.ptaskDel);
      const tasks = (p?.tasks || []).filter((_, i) => i !== idx);
      await repos.projects.update(selectedProjectId, { tasks });
      await refreshData();
      renderAll();
      return;
    }
    if (e.target.closest('#bom-filter-pending')) {
      bomFilterPending = !bomFilterPending;
      renderAll();
      return;
    }
    if (e.target.closest('#bom-import-csv')) {
      $('#bom-csv-file')?.click();
      return;
    }
    if (e.target.closest('#bom-export-csv') && selectedProjectId) {
      const prjBoms = bomsCache.filter((b) => b.projectId === selectedProjectId);
      downloadFile(`bom-${selectedProjectId}.csv`, bomToCsv(prjBoms), 'text/csv');
      toast('⬇ Đã xuất file BOM CSV');
      return;
    }
    const cyc = e.target.closest('[data-bom-cycle]');
    if (cyc) {
      const b = bomsCache.find((x) => x.id === cyc.dataset.bomCycle);
      if (!b) return;
      const order = ['pending', 'ordered', 'purchased'];
      const next = order[(order.indexOf(b.purchaseStatus) + 1) % order.length];
      await repos.boms.update(b.id, {
        purchaseStatus: next,
        stockStatus: next === 'purchased' ? 'in_stock' : b.stockStatus,
      });
      await refreshData();
      renderAll();
      return;
    }
    const bdel = e.target.closest('[data-bom-del]');
    if (bdel) {
      await repos.boms.softDelete(bdel.dataset.bomDel);
      await refreshData();
      renderAll();
      toast('Đã xóa mục BOM');
    }
  });
}
