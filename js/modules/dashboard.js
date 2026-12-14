// js/modules/dashboard.js — Dashboard cá nhân hóa (12 widget: ẩn/hiện, sắp xếp thứ tự, ghim công cụ, khôi phục mặc định)
import { $, esc, timeAgo, toast } from '../utils.js';
import { store, repos } from '../storage.js';

const LAYOUT_KEY = 'dashboardLayout:v2';
const PINNED_TOOLS_KEY = 'pinnedTools';
const RECENT_TOOLS_KEY = 'recentTools';

export const DASHBOARD_WIDGETS = [
  { id: 'weather', title: 'Thời tiết & Bảo quản phần cứng', defaultVisible: true },
  { id: 'aqi', title: 'AQI & Môi trường phòng Lab', defaultVisible: true },
  { id: 'podcast', title: 'Bản tin âm thanh / Podcast', defaultVisible: true },
  { id: 'news', title: 'Bản tin kỹ thuật ưu tiên', defaultVisible: true },
  { id: 'spark', title: 'Kiến thức trong ngày', defaultVisible: true },
  { id: 'favoriteTools', title: 'Công cụ yêu thích (Ghim)', defaultVisible: true },
  { id: 'projects', title: 'Dự án đang thực hiện', defaultVisible: true },
  { id: 'todos', title: 'Công việc cần làm', defaultVisible: false },
  { id: 'recentTools', title: 'Công cụ sử dụng gần đây', defaultVisible: false },
  { id: 'calcHistory', title: 'Lịch sử tính toán', defaultVisible: false },
  { id: 'repairs', title: 'Sổ sửa chữa gần đây', defaultVisible: false },
  { id: 'syncStatus', title: 'Trạng thái đồng bộ & Lưu trữ', defaultVisible: false },
];

export const DEFAULT_PINNED_TOOLS = [
  { id: 'ohm', name: 'Định luật Ohm & Công suất', category: 'Điện tử' },
  { id: 'voltage-drop', name: 'Sụt áp dây đồng', category: 'Điện tử' },
  { id: 'scara-kinematics', name: 'Động học Robot 2R / SCARA', category: 'Robotics' },
  { id: 'stm32-timer', name: 'STM32 Timer / PWM', category: 'Nhúng' },
  { id: 'plc-analog', name: 'PLC Analog Scaling', category: 'PLC' },
  { id: 'encoder-motion', name: 'Encoder & Motion UNIT', category: 'Servo' },
];

export function getDefaultLayout() {
  return {
    order: DASHBOARD_WIDGETS.map((w) => w.id),
    visible: Object.fromEntries(DASHBOARD_WIDGETS.map((w) => [w.id, w.defaultVisible])),
  };
}

export function getDashboardLayout() {
  const saved = store.get(LAYOUT_KEY, null);
  const def = getDefaultLayout();
  if (!saved || !Array.isArray(saved.order) || !saved.visible) return def;
  const knownIds = new Set(DASHBOARD_WIDGETS.map((w) => w.id));
  const order = saved.order.filter((id) => knownIds.has(id));
  for (const w of DASHBOARD_WIDGETS) {
    if (!order.includes(w.id)) order.push(w.id);
  }
  const visible = { ...def.visible, ...saved.visible };
  return { order, visible };
}

export function saveDashboardLayout(layout) {
  store.set(LAYOUT_KEY, layout);
  applyDashboardLayout();
}

export function resetDashboardLayout() {
  const def = getDefaultLayout();
  saveDashboardLayout(def);
  return def;
}

export function getPinnedTools() {
  const saved = store.get(PINNED_TOOLS_KEY, null);
  return Array.isArray(saved) ? saved : DEFAULT_PINNED_TOOLS;
}

export function togglePinTool(tool) {
  const cur = getPinnedTools();
  const exists = cur.some((t) => t.id === tool.id);
  const next = exists
    ? cur.filter((t) => t.id !== tool.id)
    : [{ id: tool.id, name: tool.name, category: tool.category || '' }, ...cur].slice(0, 12);
  store.set(PINNED_TOOLS_KEY, next);
  renderDynamicWidgets();
  return !exists;
}

export function recordRecentTool(tool) {
  if (!tool?.id) return;
  const cur = store.get(RECENT_TOOLS_KEY, []);
  const next = [
    { id: tool.id, name: tool.name, category: tool.category || '', usedAt: Date.now() },
    ...(Array.isArray(cur) ? cur.filter((t) => t.id !== tool.id) : []),
  ].slice(0, 10);
  store.set(RECENT_TOOLS_KEY, next);
  renderDynamicWidgets();
}

export function applyDashboardLayout() {
  const grid = $('#dashboard-grid');
  if (!grid) return;
  const layout = getDashboardLayout();
  layout.order.forEach((id, index) => {
    const el = grid.querySelector(`[data-widget="${id}"]`);
    if (!el) return;
    el.hidden = !layout.visible[id];
    el.style.order = String(index);
  });
}

export async function renderDynamicWidgets() {
  // Favorite Tools widget
  const favEl = $('#widget-favoriteTools-body');
  if (favEl) {
    const pinned = getPinnedTools();
    favEl.innerHTML = pinned.length
      ? `<div class="quick-tool-grid">${pinned
          .map(
            (t) =>
              `<button type="button" class="quick-tool-btn" data-open-calc="${esc(t.id)}"><b>${esc(t.name)}</b><span class="tiny muted">${esc(t.category || 'Lab Tool')}</span></button>`,
          )
          .join('')}</div>`
      : '<div class="empty">Chưa ghim công cụ nào. Mở Lab Tools để ghim công cụ thường dùng.</div>';
  }

  // Recent Tools widget
  const recEl = $('#widget-recentTools-body');
  if (recEl) {
    const recent = store.get(RECENT_TOOLS_KEY, []);
    recEl.innerHTML =
      Array.isArray(recent) && recent.length
        ? `<ul class="list">${recent
            .slice(0, 5)
            .map(
              (t) =>
                `<li class="list-item" style="cursor:pointer" data-open-calc="${esc(t.id)}"><div class="body"><div class="title">${esc(t.name)}</div><div class="meta"><span class="tag cyan">${esc(t.category || 'Tool')}</span><span class="mono">${esc(timeAgo(t.usedAt))}</span></div></div></li>`,
            )
            .join('')}</ul>`
        : '<div class="empty">Chưa có lịch sử mở công cụ.</div>';
  }

  // Projects, Todos, Calc History, Repairs from IndexedDB
  try {
    const [projects, notes, calcHist, repairs] = await Promise.all([
      repos.projects.list(),
      repos.notes.list(),
      repos.calcHistory.list(),
      repos.repairs.list(),
    ]);

    const prjEl = $('#widget-projects-body');
    if (prjEl) {
      const active = projects
        .filter((p) => p.status !== 'archived' && p.status !== 'completed')
        .slice(0, 4);
      prjEl.innerHTML = active.length
        ? `<ul class="list">${active
            .map(
              (p) =>
                `<li class="list-item" style="cursor:pointer" data-goto="projects"><div class="body"><div class="title">${esc(p.name)}</div><div class="meta"><span class="tag green">${esc(p.status || 'active')}</span><span class="mono">${Math.round(p.progress || 0)}%</span>${p.deadline ? `<span class="mono">Hạn: ${esc(p.deadline)}</span>` : ''}</div></div></li>`,
            )
            .join('')}</ul>`
        : '<div class="empty">Chưa có dự án đang chạy. <button class="btn sm primary" data-goto="projects" style="margin-top:8px">＋ Tạo dự án mới</button></div>';
    }

    const todoEl = $('#widget-todos-body');
    if (todoEl) {
      const openNotes = notes.filter((n) => !n.done).slice(0, 5);
      todoEl.innerHTML = openNotes.length
        ? `<ul class="list">${openNotes
            .map(
              (n) =>
                `<li class="list-item" data-goto="notes" style="cursor:pointer"><div class="body"><div class="title">${esc(n.text)}</div><div class="meta"><span class="tag cyan">${esc(n.tag || '#Note')}</span></div></div></li>`,
            )
            .join('')}</ul>`
        : '<div class="empty">Không có công việc tồn đọng.</div>';
    }

    const histEl = $('#widget-calcHistory-body');
    if (histEl) {
      histEl.innerHTML = calcHist.length
        ? `<ul class="list">${calcHist
            .slice(0, 5)
            .map(
              (h) =>
                `<li class="list-item" style="cursor:pointer" data-open-calc="${esc(h.calcId)}"><div class="body"><div class="title">${esc(h.calcName || h.calcId)}</div><div class="meta"><span class="mono">${esc(h.summary || '')}</span><span>${esc(timeAgo(h.updatedAt))}</span></div></div></li>`,
            )
            .join('')}</ul>`
        : '<div class="empty">Chưa có lịch sử tính toán được lưu.</div>';
    }

    const repEl = $('#widget-repairs-body');
    if (repEl) {
      repEl.innerHTML = repairs.length
        ? `<ul class="list">${repairs
            .slice(0, 4)
            .map(
              (r) =>
                `<li class="list-item" style="cursor:pointer" data-goto="repair"><div class="body"><div class="title">${esc(r.device)}</div><div class="meta"><span class="tag ${r.delivered ? 'green' : 'amber'}">${r.delivered ? 'Đã giao' : 'Đang sửa'}</span><span class="mono">${esc(timeAgo(r.updatedAt))}</span></div></div></li>`,
            )
            .join('')}</ul>`
        : '<div class="empty">Chưa có hồ sơ sửa chữa nào.</div>';
    }

    const syncEl = $('#widget-syncStatus-body');
    if (syncEl) {
      const lastSync = store.get('lastCloudSync', null);
      syncEl.innerHTML = `
        <div class="metric-grid" style="grid-template-columns:repeat(2,1fr)">
          <div class="metric"><div class="lbl">Dự án / Ghi chú</div><div class="val mono">${projects.length} / ${notes.length}</div></div>
          <div class="metric"><div class="lbl">Sửa chữa / Tính toán</div><div class="val mono">${repairs.length} / ${calcHist.length}</div></div>
        </div>
        <div class="small muted" style="margin-top:8px">Đồng bộ gần nhất: <b>${lastSync ? esc(timeAgo(lastSync)) : 'Chưa đồng bộ Cloud (chỉ lưu local IndexedDB)'}</b></div>`;
    }
  } catch (_) {
    /* DB fallback */
  }
}

export function openDashboardCustomizer() {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';

  const draw = () => {
    const layout = getDashboardLayout();
    const byId = Object.fromEntries(DASHBOARD_WIDGETS.map((w) => [w.id, w]));
    wrap.innerHTML = `
      <div class="sheet" style="max-height:84vh;display:flex;flex-direction:column" role="dialog" aria-modal="true" aria-label="Tùy biến Dashboard">
        <div class="grab"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
          <h3 style="margin:0">Tùy biến Widget Dashboard</h3>
          <button class="btn sm ghost" data-dash-reset>Khôi phục mặc định</button>
        </div>
        <p class="small muted" style="margin:0 0 10px">Chọn các widget bạn cần xem hằng ngày và sắp xếp thứ tự hiển thị.</p>
        <div style="overflow-y:auto;flex:1">
          <ul class="list">
            ${layout.order
              .map((id, idx) => {
                const w = byId[id];
                if (!w) return '';
                return `
                  <li class="list-item">
                    <label class="switch" aria-label="Bật/tắt ${esc(w.title)}">
                      <input type="checkbox" data-dash-vis="${esc(id)}" ${layout.visible[id] ? 'checked' : ''}>
                      <span></span>
                    </label>
                    <div class="body"><div class="title">${esc(w.title)}</div></div>
                    <div style="display:flex;gap:4px">
                      <button class="btn sm ghost" data-dash-up="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="Đưa lên">↑</button>
                      <button class="btn sm ghost" data-dash-down="${idx}" ${idx === layout.order.length - 1 ? 'disabled' : ''} aria-label="Đưa xuống">↓</button>
                    </div>
                  </li>`;
              })
              .join('')}
          </ul>
        </div>
        <button class="btn primary block" data-close style="margin-top:10px">Xong</button>
      </div>`;
  };

  draw();
  wrap.addEventListener('change', (e) => {
    const id = e.target.dataset?.dashVis;
    if (!id) return;
    const layout = getDashboardLayout();
    layout.visible[id] = e.target.checked;
    saveDashboardLayout(layout);
  });
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) {
      wrap.remove();
      return;
    }
    if (e.target.closest('[data-dash-reset]')) {
      resetDashboardLayout();
      draw();
      toast('Đã khôi phục bố cục Dashboard mặc định');
      return;
    }
    const up = e.target.closest('[data-dash-up]');
    if (up) {
      const idx = Number(up.dataset.dashUp);
      const layout = getDashboardLayout();
      if (idx > 0) {
        [layout.order[idx - 1], layout.order[idx]] = [layout.order[idx], layout.order[idx - 1]];
        saveDashboardLayout(layout);
        draw();
      }
      return;
    }
    const down = e.target.closest('[data-dash-down]');
    if (down) {
      const idx = Number(down.dataset.dashDown);
      const layout = getDashboardLayout();
      if (idx < layout.order.length - 1) {
        [layout.order[idx + 1], layout.order[idx]] = [layout.order[idx], layout.order[idx + 1]];
        saveDashboardLayout(layout);
        draw();
      }
    }
  });
  document.body.appendChild(wrap);
}

export function initDashboard() {
  applyDashboardLayout();
  renderDynamicWidgets();
  $('#btn-customize-dash')?.addEventListener('click', openDashboardCustomizer);
  window.addEventListener('mechahub:data-changed', () => renderDynamicWidgets());
}
