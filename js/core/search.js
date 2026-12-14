// js/core/search.js — Global Search & Command Palette (Ctrl+K) hỗ trợ tiếng Việt có dấu & không dấu
import { $, esc, normalizeVi } from '../utils.js';
import { store, repos } from '../storage.js';

let staticDataPromise = null;
function loadStaticSearchData() {
  if (!staticDataPromise) {
    staticDataPromise = Promise.all([
      import('../data/sparks.js'),
      import('../data/parts.js'),
      import('../data/pinouts.js'),
      import('../data/repair.js'),
    ]).then(([sparksMod, partsMod, pinoutsMod, repairMod]) => ({
      SPARKS: sparksMod.SPARKS || [],
      PARTS: partsMod.PARTS || [],
      BOARDS: pinoutsMod.BOARDS || {},
      CONNECTORS: pinoutsMod.CONNECTORS || [],
      INDUCTION_ERRORS: repairMod.INDUCTION_ERRORS || [],
      WELDER_FAULTS: repairMod.WELDER_FAULTS || [],
    }));
  }
  return staticDataPromise;
}

const USAGE_KEY = 'searchUsage';

const MODULE_PRIORITY = {
  tool: 100,
  formula: 95,
  project: 90,
  repair: 88,
  bom: 85,
  note: 82,
  part: 80,
  pinout: 78,
  knowledge: 75,
  bookmark: 70,
  nav: 65,
};

const MODULE_LABELS = {
  tool: 'Lab Tools',
  formula: 'Công thức',
  project: 'Dự án',
  repair: 'Sửa chữa',
  bom: 'BOM',
  note: 'Ghi chú',
  part: 'Linh kiện',
  pinout: 'Pinout',
  knowledge: 'Kiến thức',
  bookmark: 'Đã lưu',
  nav: 'Điều hướng',
};

const NAV_COMMANDS = [
  {
    id: 'nav:today',
    type: 'nav',
    title: 'Dashboard — Bàn làm việc',
    sub: 'Trang tổng quan & Widget cá nhân',
    keywords: 'dashboard sang nay trang chu',
    route: 'today',
  },
  {
    id: 'nav:news',
    type: 'nav',
    title: 'Tin kỹ thuật & Podcast',
    sub: 'Bản tin RSS, GitHub Trending, AI tóm tắt',
    keywords: 'news tin tuc rss github podcast',
    route: 'news',
  },
  {
    id: 'nav:tools',
    type: 'nav',
    title: 'Lab Tools Pro',
    sub: 'Bộ công cụ tính toán Cơ điện tử offline',
    keywords: 'tools cong cu tinh toan calculator',
    route: 'tools',
  },
  {
    id: 'nav:projects',
    type: 'nav',
    title: 'Project Workspace & BOM',
    sub: 'Quản lý đồ án kỹ thuật, task và BOM',
    keywords: 'du an project do an bom linh kien',
    route: 'projects',
  },
  {
    id: 'nav:repair',
    type: 'nav',
    title: 'Repair Studio — Sổ sửa chữa',
    sub: 'Quy trình 11 bước, bảo hành, pan bệnh, mã lỗi',
    keywords: 'sua chua repair pan benh bao hanh bep tu may han',
    route: 'repair',
  },
  {
    id: 'nav:knowledge',
    type: 'nav',
    title: 'Engineering Knowledge Base',
    sub: 'Thư viện kiến thức Cơ điện tử & ôn tập ngắt quãng',
    keywords: 'kien thuc knowledge spark on tap',
    route: 'knowledge',
  },
  {
    id: 'nav:notes',
    type: 'nav',
    title: 'Ghi chú & Bookmarks',
    sub: 'Lab Log nhanh & bài viết đã lưu',
    keywords: 'ghi chu note lab log bookmark da luu',
    route: 'notes',
  },
  {
    id: 'nav:settings',
    type: 'nav',
    title: 'Cài đặt hệ thống',
    sub: 'Giao diện, API Key, Đồng bộ E2EE, Sao lưu SHA-256',
    keywords: 'cai dat settings theme sync backup export import',
    route: 'settings',
  },
];

let registeredCalculators = [];

export function registerSearchCalculators(list = []) {
  registeredCalculators = Array.isArray(list) ? list : [];
}

function getUsageCounts() {
  return store.get(USAGE_KEY, {}) || {};
}

export function recordSearchUsage(itemId) {
  if (!itemId) return;
  const usage = getUsageCounts();
  usage[itemId] = (Number(usage[itemId]) || 0) + 1;
  store.set(USAGE_KEY, usage);
}

/** Tính điểm phù hợp (hỗ trợ tiếng Việt có dấu & không dấu) */
export function scoreEntry(queryNorm, rawQueryLower, entry, usageMap = {}) {
  const titleNorm = normalizeVi(entry.title);
  const subNorm = normalizeVi(entry.sub || '');
  const kwNorm = normalizeVi(entry.keywords || '');
  const titleRaw = String(entry.title || '').toLowerCase();

  if (!queryNorm) {
    return (MODULE_PRIORITY[entry.type] || 50) + Math.min(40, (usageMap[entry.id] || 0) * 6);
  }

  const tokens = queryNorm.split(/\s+/).filter(Boolean);
  const haystack = `${titleNorm} ${subNorm} ${kwNorm}`;
  for (const tok of tokens) {
    if (!haystack.includes(tok)) return 0;
  }

  let score = MODULE_PRIORITY[entry.type] || 50;
  if (titleNorm === queryNorm || titleRaw === rawQueryLower) score += 120;
  else if (titleNorm.startsWith(queryNorm)) score += 80;
  else if (titleNorm.includes(queryNorm)) score += 50;
  else if (kwNorm.includes(queryNorm)) score += 35;
  else score += 20;

  // Ưu tiên khớp chính xác dấu nếu người dùng gõ có dấu
  if (rawQueryLower && titleRaw.includes(rawQueryLower)) score += 12;

  // Lịch sử sử dụng
  score += Math.min(45, (usageMap[entry.id] || 0) * 8);
  return score;
}

/** Thu thập toàn bộ chỉ mục tìm kiếm xuyên suốt mọi module */
export async function buildSearchCorpus() {
  const { SPARKS, PARTS, BOARDS, CONNECTORS, INDUCTION_ERRORS, WELDER_FAULTS } =
    await loadStaticSearchData();
  const entries = [...NAV_COMMANDS];

  for (const c of registeredCalculators) {
    entries.push({
      id: `tool:${c.id}`,
      type: 'tool',
      title: c.name,
      sub: `${c.categoryLabel || c.category || ''} · ${c.formula || c.description || ''}`,
      keywords: `${c.id} ${c.category || ''} ${(c.tags || []).join(' ')} ${c.formula || ''}`,
      route: 'tools',
      payload: { calcId: c.id },
    });
  }

  // Pinout boards & connectors
  for (const [bid, board] of Object.entries(BOARDS)) {
    entries.push({
      id: `pinout:${bid}`,
      type: 'pinout',
      title: `Pinout ${board.name}`,
      sub: `${board.chipLabel || ''} · ${board.summary || ''}`,
      keywords: `${bid} pinout chan gpio ${board.chipLabel || ''}`,
      route: 'tools',
      payload: { toolSection: 'pinout', boardId: bid },
    });
  }
  for (const conn of CONNECTORS) {
    entries.push({
      id: `pinout:conn:${conn.name}`,
      type: 'pinout',
      title: `Cổng ${conn.name}`,
      sub: conn.desc || '',
      keywords: `pinout connector cong ${conn.name}`,
      route: 'tools',
      payload: { toolSection: 'pinout' },
    });
  }

  // Linh kiện
  for (const p of PARTS) {
    entries.push({
      id: `part:${p.name}`,
      type: 'part',
      title: p.name,
      sub: `${p.type} · ${p.pkg} · ${p.spec || ''}`,
      keywords: `${p.name} ${p.type} ${p.equiv || ''} ${p.pkg || ''}`,
      route: 'tools',
      payload: { toolSection: 'parts', query: p.name },
    });
  }

  // Mã lỗi sửa chữa
  for (const e of INDUCTION_ERRORS) {
    entries.push({
      id: `repair:ind:${e.code}`,
      type: 'repair',
      title: `Bếp từ ${e.code} — ${e.title}`,
      sub: e.cause || '',
      keywords: `bep tu ma loi ${e.code} ${e.title}`,
      route: 'repair',
      payload: { query: e.code },
    });
  }
  for (const w of WELDER_FAULTS) {
    entries.push({
      id: `repair:wld:${w.code}`,
      type: 'repair',
      title: `Máy hàn ${w.code} — ${w.title}`,
      sub: w.cause || '',
      keywords: `may han ma loi ${w.code} ${w.title}`,
      route: 'repair',
      payload: { query: w.code },
    });
  }

  // Kiến thức (Sparks)
  for (const sp of SPARKS) {
    entries.push({
      id: `knowledge:${sp.id}`,
      type: 'knowledge',
      title: `#${sp.id} · ${sp.title}`,
      sub: `${sp.group} · ${sp.formula || sp.body.slice(0, 80)}`,
      keywords: `${sp.group} ${sp.formula || ''} ${sp.body.slice(0, 120)}`,
      route: 'knowledge',
      payload: { sparkId: sp.id },
    });
  }

  // Dữ liệu người dùng từ IndexedDB
  try {
    const [notes, projects, boms, repairs, bookmarks] = await Promise.all([
      repos.notes.list(),
      repos.projects.list(),
      repos.boms.list(),
      repos.repairs.list(),
      repos.bookmarks.list(),
    ]);

    for (const n of notes.slice(0, 300)) {
      entries.push({
        id: `note:${n.id}`,
        type: 'note',
        title: n.text.slice(0, 100),
        sub: `${n.tag || 'Ghi chú'}`,
        keywords: `${n.tag || ''} ${n.text}`,
        route: 'notes',
        payload: { id: n.id },
      });
    }
    for (const pr of projects.slice(0, 200)) {
      entries.push({
        id: `project:${pr.id}`,
        type: 'project',
        title: pr.name,
        sub: `${pr.status || 'active'} · ${(pr.tags || []).join(', ')}`,
        keywords: `${pr.description || ''} ${(pr.tags || []).join(' ')}`,
        route: 'projects',
        payload: { projectId: pr.id },
      });
    }
    for (const b of boms.slice(0, 300)) {
      entries.push({
        id: `bom:${b.id}`,
        type: 'bom',
        title: `BOM: ${b.partNumber}`,
        sub: `${b.description || ''} · SL ${b.quantity}`,
        keywords: `${b.partNumber} ${b.supplier || ''} ${b.alternativePart || ''}`,
        route: 'projects',
        payload: { bomId: b.id, projectId: b.projectId },
      });
    }
    for (const r of repairs.slice(0, 300)) {
      entries.push({
        id: `repair:${r.id}`,
        type: 'repair',
        title: r.device,
        sub: `${r.errorCode ? `[${r.errorCode}] ` : ''}${r.desc || r.symptom || ''}`,
        keywords: `${r.brand || ''} ${r.model || ''} ${r.errorCode || ''} ${r.desc || ''}`,
        route: 'repair',
        payload: { repairId: r.id },
      });
    }
    for (const bm of bookmarks.slice(0, 300)) {
      entries.push({
        id: `bookmark:${bm.id}`,
        type: 'bookmark',
        title: bm.title,
        sub: `${bm.source || ''} · ${bm.tag || ''}`,
        keywords: `${bm.source || ''} ${bm.tag || ''}`,
        route: 'notes',
        payload: { pane: 'bookmarks', id: bm.id },
      });
    }
  } catch (_) {
    /* ignore if DB not ready */
  }

  return entries;
}

export async function searchAll(query, { limit = 20, corpus = null } = {}) {
  const all = corpus || (await buildSearchCorpus());
  const qNorm = normalizeVi(query);
  const qLower = String(query || '')
    .trim()
    .toLowerCase();
  const usage = getUsageCounts();

  const scored = [];
  for (const entry of all) {
    const score = scoreEntry(qNorm, qLower, entry, usage);
    if (score > 0) scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.entry);
}

/* ---------- Command Palette UI (Ctrl+K) ---------- */
let paletteEl = null;
let onNavigateCb = null;

export function initCommandPalette({ onNavigate }) {
  onNavigateCb = onNavigate;
  if (document.getElementById('cmd-palette')) return;

  paletteEl = document.createElement('div');
  paletteEl.id = 'cmd-palette';
  paletteEl.className = 'cmd-backdrop';
  paletteEl.hidden = true;
  paletteEl.innerHTML = `
    <div class="cmd-dialog" role="dialog" aria-modal="true" aria-label="Tìm kiếm toàn bộ MechaHub">
      <div class="cmd-head">
        <svg class="cmd-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
        </svg>
        <input id="cmd-input" class="cmd-input" type="search" placeholder="Tìm công cụ, công thức, linh kiện, pinout, dự án, sửa chữa, kiến thức…" autocomplete="off" aria-label="Từ khóa tìm kiếm toàn cục">
        <kbd class="kbd">ESC</kbd>
      </div>
      <div id="cmd-results" class="cmd-results" role="listbox" aria-label="Kết quả tìm kiếm"></div>
      <div class="cmd-foot">
        <span><kbd class="kbd">↑</kbd> <kbd class="kbd">↓</kbd> Di chuyển</span>
        <span><kbd class="kbd">Enter</kbd> Mở</span>
        <span>Hỗ trợ tiếng Việt có dấu &amp; không dấu</span>
      </div>
    </div>`;
  document.body.appendChild(paletteEl);

  let results = [];
  let activeIdx = 0;
  let cachedCorpus = null;

  const renderResults = () => {
    const box = $('#cmd-results', paletteEl);
    if (!results.length) {
      box.innerHTML =
        '<div class="cmd-empty">Không tìm thấy kết quả phù hợp. Thử từ khóa khác (VD: ohm, stm32, scara, modbus, H20R1203).</div>';
      return;
    }
    box.innerHTML = results
      .map(
        (r, i) => `
      <button type="button" class="cmd-item${i === activeIdx ? ' active' : ''}" role="option" aria-selected="${i === activeIdx}" data-cmd-idx="${i}">
        <span class="tag ${r.type === 'tool' ? 'cyan' : r.type === 'repair' ? 'amber' : r.type === 'project' ? 'green' : ''}">${esc(MODULE_LABELS[r.type] || r.type)}</span>
        <span class="cmd-item-body">
          <span class="cmd-item-title">${esc(r.title)}</span>
          ${r.sub ? `<span class="cmd-item-sub">${esc(r.sub)}</span>` : ''}
        </span>
      </button>`,
      )
      .join('');
  };

  const runQuery = async (q) => {
    if (!cachedCorpus) cachedCorpus = await buildSearchCorpus();
    results = await searchAll(q, { limit: 16, corpus: cachedCorpus });
    activeIdx = 0;
    renderResults();
  };

  const selectResult = (idx) => {
    const item = results[idx];
    if (!item) return;
    recordSearchUsage(item.id);
    closeCommandPalette();
    onNavigateCb?.(item.route, item.payload || {});
  };

  const input = $('#cmd-input', paletteEl);
  input.addEventListener('input', () => runQuery(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length) {
        activeIdx = (activeIdx + 1) % results.length;
        renderResults();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length) {
        activeIdx = (activeIdx - 1 + results.length) % results.length;
        renderResults();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      selectResult(activeIdx);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette();
    }
  });

  paletteEl.addEventListener('click', (e) => {
    if (e.target === paletteEl) {
      closeCommandPalette();
      return;
    }
    const btn = e.target.closest('[data-cmd-idx]');
    if (btn) selectResult(Number(btn.dataset.cmdIdx));
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (paletteEl.hidden) openCommandPalette();
      else closeCommandPalette();
    } else if (e.key === 'Escape' && !paletteEl.hidden) {
      closeCommandPalette();
    }
  });

  paletteEl._refresh = () => {
    cachedCorpus = null;
    input.value = '';
    runQuery('');
    setTimeout(() => input.focus(), 20);
  };
}

export function openCommandPalette() {
  if (!paletteEl) return;
  paletteEl.hidden = false;
  paletteEl._refresh?.();
}

export function closeCommandPalette() {
  if (!paletteEl) return;
  paletteEl.hidden = true;
}
