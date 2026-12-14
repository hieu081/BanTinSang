// app.js — MechaHub v2.0.0: Điều phối 8 không gian làm việc, Sidebar, Dashboard, Command Palette (Ctrl+K), Safe SW Update
import { store, sync, getSettings, saveSettings, migrateLegacyStorage } from './storage.js';
import { $, $$, esc, toast } from './utils.js';
import * as telemetry from './telemetry.js';
import * as feeds from './feeds.js';
import * as tts from './tts.js';
import { SPARKS, dailySparkIndex } from './data/sparks.js';
import {
  initCommandPalette,
  openCommandPalette,
  registerSearchCalculators,
} from './core/search.js';
import { CALCULATOR_CATALOG } from './calculators/registry.js';
import { initDashboard } from './modules/dashboard.js';

const VALID_ROUTES = [
  'today',
  'news',
  'tools',
  'projects',
  'repair',
  'knowledge',
  'notes',
  'settings',
];

let toolsReady = null;
let notesReady = null;
let settingsReady = null;
let projectsReady = null;
let repairReady = null;
let knowledgeReady = null;

function ensureTools(payload = {}) {
  if (!toolsReady) {
    toolsReady = import('./tools.js')
      .then((m) => {
        m.init();
        return m;
      })
      .catch((err) => {
        toolsReady = null;
        console.error('[tools] load error:', err);
      });
  }
  return toolsReady.then((m) => {
    if (m && payload && (payload.calcId || payload.toolSection)) {
      m.openFromSearch?.(payload);
    }
    return m;
  });
}

function ensureSettings() {
  if (!settingsReady) {
    settingsReady = import('./settings.js')
      .then((s) => {
        s.init();
        return s;
      })
      .catch((err) => {
        settingsReady = null;
        console.error('[settings] load error:', err);
      });
  }
  return settingsReady;
}

function ensureNotes(payload = {}) {
  if (!notesReady) {
    notesReady = Promise.all([import('./notes.js'), ensureSettings()])
      .then(([n, s]) => {
        n.init();
        return { n, s };
      })
      .catch((err) => {
        notesReady = null;
        console.error('[notes] load error:', err);
      });
  }
  return notesReady.then((res) => {
    if (payload?.pane) {
      const btn = $(`#notes-seg button[data-pane="${payload.pane}"]`);
      btn?.click();
    }
    return res;
  });
}

function ensureProjects(payload = {}) {
  if (!projectsReady) {
    projectsReady = import('./modules/projects.js')
      .then((m) => {
        m.init();
        return m;
      })
      .catch(() => {
        // Fallback trước Phase 4: dẫn sang Lab Log & BOM hiện có
        const root = $('#projects-root');
        if (root && !root.dataset.fallback) {
          root.dataset.fallback = '1';
          root.innerHTML = `<div class="card"><div class="card-head"><div class="card-title">📁 Project Workspace &amp; BOM</div></div><p class="small muted">Đang chuẩn bị không gian quản lý dự án &amp; BOM. Bạn có thể quản lý nhanh tại Lab Log &amp; BOM.</p><button class="btn primary" data-goto="notes" type="button">Mở Lab Log &amp; BOM</button></div>`;
        }
        projectsReady = null;
      });
  }
  return projectsReady?.then((m) => {
    if (m && payload?.projectId) m.selectProject?.(payload.projectId);
    return m;
  });
}

function ensureRepair(payload = {}) {
  if (!repairReady) {
    repairReady = import('./modules/repair-studio.js')
      .then((m) => {
        m.init();
        return m;
      })
      .catch(() => {
        const root = $('#repair-root');
        if (root && !root.dataset.fallback) {
          root.dataset.fallback = '1';
          root.innerHTML = `<div class="card"><div class="card-head"><div class="card-title">🔧 Repair Studio</div></div><p class="small muted">Mở nhanh sổ sửa máy, pan bệnh hoặc tra mã lỗi E0–E8.</p><div class="btn-row"><button class="btn primary" data-goto="notes" type="button">Mở Sổ sửa máy</button><button class="btn" data-goto="tools" type="button">Tra mã lỗi &amp; VOM</button></div></div>`;
        }
        repairReady = null;
      });
  }
  return repairReady?.then((m) => {
    if (m && payload && (payload.repairId || payload.query)) m.openFromSearch?.(payload);
    return m;
  });
}

function ensureKnowledge(payload = {}) {
  if (!knowledgeReady) {
    knowledgeReady = import('./modules/knowledge.js')
      .then((m) => {
        m.init();
        return m;
      })
      .catch(() => {
        // Hiển thị danh sách tra cứu 75 thẻ ngay lập tức trong Phase 2
        const root = $('#knowledge-root');
        if (root && !root.dataset.fallback) {
          root.dataset.fallback = '1';
          root.innerHTML = `
            <div class="card">
              <div class="card-head"><div class="card-title">📚 Thư viện ${SPARKS.length} thẻ kiến thức Cơ điện tử</div><span class="tag cyan">100% Offline</span></div>
              <input class="input" id="kb-quick-search" type="search" placeholder="Tìm nhanh kiến thức (VD: PID, MOSFET, STM32, Encoder, FOC…)" style="margin-bottom:10px" aria-label="Tìm kiếm kiến thức">
              <ul class="list" id="kb-quick-list">${SPARKS.slice(0, 20)
                .map(
                  (sp) =>
                    `<li class="list-item"><div class="body"><div class="title">#${sp.id} · ${esc(sp.title)}</div><div class="small muted" style="margin-top:2px">${esc(sp.body)}</div><div class="meta"><span class="tag cyan">${esc(sp.group)}</span>${sp.formula ? `<span class="tag mono">${esc(sp.formula)}</span>` : ''}</div></div></li>`,
                )
                .join('')}</ul>
            </div>`;
          $('#kb-quick-search')?.addEventListener('input', (e) => {
            const q = e.target.value.trim().toLowerCase();
            const matched = q
              ? SPARKS.filter((x) =>
                  `${x.title} ${x.group} ${x.body} ${x.formula || ''}`.toLowerCase().includes(q),
                )
              : SPARKS.slice(0, 20);
            $('#kb-quick-list').innerHTML = matched.length
              ? matched
                  .slice(0, 40)
                  .map(
                    (sp) =>
                      `<li class="list-item"><div class="body"><div class="title">#${sp.id} · ${esc(sp.title)}</div><div class="small muted" style="margin-top:2px">${esc(sp.body)}</div><div class="meta"><span class="tag cyan">${esc(sp.group)}</span>${sp.formula ? `<span class="tag mono">${esc(sp.formula)}</span>` : ''}</div></div></li>`,
                  )
                  .join('')
              : '<div class="empty">Không tìm thấy bài kiến thức khớp.</div>';
          });
        }
        knowledgeReady = null;
      });
  }
  return knowledgeReady?.then((m) => {
    if (m && payload?.sparkId) m.openSpark?.(payload.sparkId);
    return m;
  });
}

/* ---------- Đồng hồ & Lời chào trung lập (không hardcode tên cá nhân) ---------- */
function greetingInfo(d = new Date()) {
  const h = d.getHours();
  if (h < 11)
    return {
      title: 'Chào buổi sáng!',
      sub: 'Kiểm tra telemetry môi trường, dự án & điểm tin Cơ điện tử.',
    };
  if (h < 14)
    return {
      title: 'Chào buổi trưa!',
      sub: 'Cập nhật nhanh bản tin kỹ thuật & trạng thái phòng Lab.',
    };
  if (h < 18)
    return {
      title: 'Chào buổi chiều!',
      sub: 'Tiếp tục dự án — tra cứu nhanh Lab Tools Pro & Radar tin.',
    };
  return {
    title: 'Chào buổi tối!',
    sub: 'Tổng kết nhật ký kỹ thuật & ôn tập kiến thức Cơ điện tử.',
  };
}

function updateClock() {
  const d = new Date();
  const days = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const p = (n) => String(n).padStart(2, '0');
  const clockEl = $('#clock');
  if (clockEl) {
    clockEl.textContent = `${days[d.getDay()]} ${p(d.getDate())}/${p(d.getMonth() + 1)} · ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  const g = greetingInfo(d);
  const gs = $('#greet-sub');
  if (gs) gs.textContent = `${g.title} · ${g.sub}`;
}

/* ---------- Đèn LED trạng thái đồng bộ & Online/Offline ---------- */
function updateSyncLED(state = sync.state()) {
  const led = $('#sync-led');
  const lbl = $('#sync-label');
  const btn = $('#refresh-btn');
  if (!led || !lbl || !btn) return;
  led.className = 'led';
  if (state === 'sync') {
    led.classList.add('sync');
    lbl.textContent = 'Đang đồng bộ';
    btn.classList.add('spinning');
  } else if (state === 'offline') {
    led.classList.add('off');
    lbl.textContent = navigator.onLine ? 'Dữ liệu cũ' : 'Ngoại tuyến';
    btn.classList.remove('spinning');
  } else {
    led.classList.add('ok');
    lbl.textContent = 'Trực tuyến';
    btn.classList.remove('spinning');
  }
}

/* ---------- Thẻ "Kiến thức trong ngày" (Offline) ---------- */
let sparkIdx = dailySparkIndex();

function renderSpark(isDaily = true) {
  const sp = SPARKS[sparkIdx];
  const idxEl = $('#spark-index');
  const hintEl = $('#spark-hint');
  const bodyEl = $('#spark-body');
  if (!sp || !bodyEl) return;
  if (idxEl) idxEl.textContent = `#${sp.id}/${SPARKS.length}`;
  if (hintEl) {
    hintEl.textContent = isDaily
      ? 'Thẻ cố định hôm nay · 100% Offline'
      : 'Thẻ ôn ngẫu nhiên · 100% Offline';
  }
  const advBadge = sp.level === 'advanced' ? ' <span class="tag amber">🔥 Nâng cao</span>' : '';
  bodyEl.innerHTML = `
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      <span class="tag cyan spark-group">${esc(sp.group)}</span>${advBadge}
    </div>
    <div class="spark-title">${esc(sp.title)}</div>
    <p class="spark-body">${esc(sp.body)}</p>
    ${sp.formula ? `<div class="spark-formula">${esc(sp.formula)}</div>` : ''}
    ${sp.detail ? `<div class="result" style="margin-top:8px;font-family:var(--font);font-size:13.5px;line-height:1.5"><b style="color:var(--cyan);display:block;margin-bottom:3px;font-size:12px;text-transform:uppercase;letter-spacing:.04em">📌 Chi tiết & Thực chiến</b>${esc(sp.detail)}</div>` : ''}
    ${sp.tip ? `<div class="spark-tip">💡 ${esc(sp.tip)}</div>` : ''}`;
}

function openSparkSearch() {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `
    <div class="sheet" style="max-height:82vh;display:flex;flex-direction:column" role="dialog" aria-modal="true" aria-label="Tra cứu ${SPARKS.length} thẻ ôn kỹ thuật">
      <div class="grab"></div>
      <h3>🔍 Tra nhanh ${SPARKS.length} thẻ ôn Cơ điện tử</h3>
      <input class="input" id="sp-q" placeholder="Tìm: PID, MOSFET, I2C, Encoder, FOC, Vitme…" autocomplete="off" style="margin-bottom:8px">
      <div id="sp-res" style="overflow-y:auto;flex:1;min-height:180px"></div>
      <button class="btn ghost block" data-close style="margin-top:8px">Đóng</button>
    </div>`;
  const renderList = (q = '') => {
    const s = q.trim().toLowerCase();
    const list = s
      ? SPARKS.filter((x) =>
          `${x.title} ${x.group} ${x.body} ${x.detail || ''} ${x.formula || ''}`
            .toLowerCase()
            .includes(s),
        )
      : SPARKS;
    const box = wrap.querySelector('#sp-res');
    box.innerHTML = list.length
      ? `<ul class="list">${list
          .map(
            (sp) => `
          <li class="list-item" style="cursor:pointer" data-pick-sp="${sp.id}">
            <div class="body">
              <div class="title">#${sp.id} · ${esc(sp.title)}</div>
              <div class="meta"><span class="tag cyan">${esc(sp.group)}</span>${sp.level === 'advanced' ? '<span class="tag amber">🔥 Nâng cao</span>' : ''}</div>
            </div>
          </li>`,
          )
          .join('')}</ul>`
      : '<div class="empty">Không tìm thấy thẻ nào khớp.</div>';
  };
  renderList();
  wrap.querySelector('#sp-q').addEventListener('input', (e) => renderList(e.target.value));
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) {
      wrap.remove();
      return;
    }
    const pick = e.target.closest('[data-pick-sp]');
    if (pick) {
      const id = Number(pick.dataset.pickSp);
      const found = SPARKS.findIndex((x) => x.id === id);
      if (found >= 0) {
        sparkIdx = found;
        renderSpark(false);
      }
      wrap.remove();
    }
  });
  document.body.appendChild(wrap);
  setTimeout(() => wrap.querySelector('#sp-q')?.focus(), 50);
}

function sparkToSpeech(sp) {
  return [
    `Kiến thức Cơ điện tử số ${sp.id}, nhóm ${sp.group}: ${sp.title}.`,
    sp.body,
    sp.detail ? `Chi tiết thực chiến: ${sp.detail}` : '',
    sp.tip ? `Mẹo nhớ nhanh: ${sp.tip}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

async function askAISparkExample() {
  if (!feeds.hasAIKey()) {
    toast('Cần nhập Gemini hoặc Groq API Key trong Cài đặt');
    return;
  }
  const key = getSettings().geminiKey;
  const sp = SPARKS[sparkIdx];
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `
    <div class="sheet" style="max-height:84vh;display:flex;flex-direction:column" role="dialog" aria-modal="true" aria-label="AI Ví dụ thực chiến">
      <div class="grab"></div>
      <h3>💬 Ví dụ thực chiến: ${esc(sp.title)}</h3>
      <div id="spai-body" style="overflow-y:auto;flex:1;min-height:120px">
        <div class="skel skel-line"></div><div class="skel skel-line" style="width:85%"></div><div class="skel skel-line" style="width:70%"></div>
      </div>
      <button class="btn ghost block" data-close style="margin-top:10px">Đóng</button>
    </div>`;
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) wrap.remove();
  });
  document.body.appendChild(wrap);
  try {
    const prompt = `Bạn là kỹ sư Cơ điện tử hướng dẫn thực hành. Với chủ đề "${sp.title}" (${sp.body}), hãy đưa ra 1 ví dụ thực chiến cực ngắn gọn bằng tiếng Việt gồm:
1) Tình huống áp dụng thực tế (2 câu).
2) 1 đoạn code C/STM32/Arduino hoặc thông số linh kiện/đấu nối mẫu thật súc tích.
3) 1 lỗi hay gặp nhất cần tránh.`;
    const text = await feeds.callGemini(key, prompt);
    wrap.querySelector('#spai-body').innerHTML =
      `<div class="result" style="font-family:var(--font);font-size:13.5px;line-height:1.55;white-space:pre-wrap">${esc(text)}</div>`;
  } catch (e) {
    wrap.querySelector('#spai-body').innerHTML =
      `<p class="small" style="color:var(--red)">Lỗi AI: ${esc(e.message)}</p>`;
  }
}

function initSpark() {
  renderSpark(true);
  const syncSparkAI = () => {
    const b = $('#spark-ai-ask');
    if (b) b.hidden = !feeds.hasAIKey();
  };
  syncSparkAI();
  window.addEventListener('settings-changed', (e) => {
    if (e.detail.keys.includes('geminiKey') || e.detail.keys.includes('groqKey')) syncSparkAI();
  });
  $('#spark-speak')?.addEventListener('click', () => {
    const sp = SPARKS[sparkIdx];
    tts.playCustom([
      { text: sparkToSpeech(sp), display: `#${sp.id} · ${sp.title}`, sel: '#spark-card' },
    ]);
    toast(`🎧 Đang đọc thẻ #${sp.id}`);
  });
  $('#spark-speak5')?.addEventListener('click', () => {
    const segs = [];
    for (let i = 0; i < 5; i++) {
      const sp = SPARKS[(sparkIdx + i) % SPARKS.length];
      segs.push({
        text: sparkToSpeech(sp),
        display: `Ôn thẻ ${i + 1}/5: ${sp.title}`,
        sel: '#spark-card',
      });
    }
    tts.playCustom(segs);
    toast('🎧 Đang đọc nối tiếp 5 thẻ ôn Cơ điện tử…');
  });
  $('#spark-ai-ask')?.addEventListener('click', askAISparkExample);
  $('#spark-search')?.addEventListener('click', openSparkSearch);
  $('#spark-today')?.addEventListener('click', () => {
    sparkIdx = dailySparkIndex();
    renderSpark(true);
  });
  $('#spark-next')?.addEventListener('click', () => {
    let next = sparkIdx;
    while (next === sparkIdx && SPARKS.length > 1) {
      next = Math.floor(Math.random() * SPARKS.length);
    }
    sparkIdx = next;
    renderSpark(false);
  });
}

/* ---------- Điều hướng 8 không gian làm việc (Lazy-load từng module) ---------- */
export function switchTab(name, payload = {}) {
  const target = VALID_ROUTES.includes(name) ? name : 'today';
  $$('.tab').forEach((s) => s.classList.toggle('active', s.dataset.tab === target));
  $$('#sidebar-nav button[data-tab], #tabbar button[data-tab]').forEach((b) =>
    b.classList.toggle('active', b.dataset.tab === target),
  );
  store.set('activeTab', target);

  if (target === 'news') feeds.onTabVisible?.();
  if (target === 'tools') ensureTools(payload);
  if (target === 'projects') ensureProjects(payload);
  if (target === 'repair') ensureRepair(payload);
  if (target === 'knowledge') ensureKnowledge(payload);
  if (target === 'notes') ensureNotes(payload);
  if (target === 'settings') ensureSettings();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function openMobileMoreMenu() {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Menu chức năng mở rộng">
      <div class="grab"></div>
      <h3>Không gian làm việc</h3>
      <div class="quick-tool-grid" style="margin-bottom:12px">
        <button type="button" class="quick-tool-btn" data-more-tab="repair"><b>🔧 Repair Studio</b><span class="tiny muted">Sổ sửa chữa &amp; Pan bệnh</span></button>
        <button type="button" class="quick-tool-btn" data-more-tab="knowledge"><b>📚 Knowledge Base</b><span class="tiny muted">Kho kiến thức Cơ điện tử</span></button>
        <button type="button" class="quick-tool-btn" data-more-tab="notes"><b>📝 Notes &amp; Bookmarks</b><span class="tiny muted">Lab Log &amp; Đã lưu</span></button>
        <button type="button" class="quick-tool-btn" data-more-tab="settings"><b>⚙ Cài đặt</b><span class="tiny muted">Theme, Sync, Backup</span></button>
      </div>
      <button type="button" class="btn ghost block" data-close>Đóng</button>
    </div>`;
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) {
      wrap.remove();
      return;
    }
    const b = e.target.closest('[data-more-tab]');
    if (b) {
      switchTab(b.dataset.moreTab);
      wrap.remove();
    }
  });
  document.body.appendChild(wrap);
}

function initNavigation() {
  $('#sidebar-nav')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (b) switchTab(b.dataset.tab);
  });

  $('#tabbar')?.addEventListener('click', (e) => {
    if (e.target.closest('#mobile-more-btn')) {
      openMobileMoreMenu();
      return;
    }
    const b = e.target.closest('button[data-tab]');
    if (b) switchTab(b.dataset.tab);
  });

  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-goto]');
    if (g) {
      switchTab(g.dataset.goto);
      return;
    }
    const calcBtn = e.target.closest('[data-open-calc]');
    if (calcBtn) {
      switchTab('tools', { calcId: calcBtn.dataset.openCalc });
    }
  });

  // Sub-tabs trong Notes (chuyển Cài đặt sang view settings chuyên biệt để không trùng DOM ID)
  $('#notes-seg')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pane]');
    if (!b) return;
    if (b.dataset.pane === 'settings') {
      switchTab('settings');
      return;
    }
    $$('#notes-seg button').forEach((x) => x.classList.toggle('active', x === b));
    $$('.notes-pane').forEach((p) => {
      p.hidden = p.dataset.pane !== b.dataset.pane;
    });
  });

  // Collapsible Sidebar + ghi nhớ bố cục
  const shell = $('#app-shell');
  const toggleBtn = $('#sidebar-toggle');
  if (shell && store.get('sidebarCollapsed', false)) {
    shell.classList.add('sidebar-collapsed');
    toggleBtn?.setAttribute('aria-expanded', 'false');
  }
  toggleBtn?.addEventListener('click', () => {
    const collapsed = shell.classList.toggle('sidebar-collapsed');
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    store.set('sidebarCollapsed', collapsed);
  });

  // Quick Theme Toggle trên Topbar
  $('#theme-quick-btn')?.addEventListener('click', () => {
    const curResolved = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = curResolved === 'dark' ? 'light' : 'dark';
    saveSettings({ theme: next });
    document.documentElement.setAttribute('data-theme', next);
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'light' ? '#EEF2F7' : '#0b111e');
    toast(
      next === 'light' ? '☀️ Đã chuyển sang giao diện Sáng' : '🌙 Đã chuyển sang giao diện Tối',
    );
  });

  // Global Search button
  $('#global-search-btn')?.addEventListener('click', () => openCommandPalette());

  // Phím tắt Alt+1..8 điều hướng nhanh trên Desktop
  document.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      const n = Number(e.key);
      if (n >= 1 && n <= VALID_ROUTES.length) {
        e.preventDefault();
        switchTab(VALID_ROUTES[n - 1]);
      }
    }
  });
}

/* ---------- Banner cài đặt iOS Safari ---------- */
function initIOSBanner() {
  const dismissed = store.get('iosBannerDismissed', false);
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
  const isStandalone =
    window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const banner = $('#ios-banner');
  if (isIOS && isSafari && !isStandalone && !dismissed && banner) {
    banner.hidden = false;
  }
  $('#ios-banner-close')?.addEventListener('click', () => {
    if (banner) banner.hidden = true;
    store.set('iosBannerDismissed', true);
  });
}

/* ---------- Vòng đời Service Worker an toàn (không reload đột ngột mất dữ liệu đang nhập) ---------- */
function initServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  let waitingWorker = null;
  let userApprovedUpdate = false;
  const banner = $('#sw-update-banner');

  const showUpdateBanner = (worker) => {
    waitingWorker = worker;
    if (banner) banner.hidden = false;
  };

  $('#sw-update-apply')?.addEventListener('click', () => {
    if (waitingWorker) {
      userApprovedUpdate = true;
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    }
  });
  $('#sw-update-later')?.addEventListener('click', () => {
    if (banner) banner.hidden = true;
  });

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!userApprovedUpdate || refreshing) return;
    refreshing = true;
    location.reload();
  });

  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) {
        showUpdateBanner(reg.waiting);
      }
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(nw);
          }
        });
      });
    })
    .catch((err) => {
      console.warn('[sw] Không đăng ký được Service Worker:', err.message);
    });
}

/* ---------- Tạo danh sách đọc TTS ---------- */
function buildTTSQueue() {
  const g = greetingInfo();
  const q = [];
  const wxSegs = telemetry.speech();
  if (Array.isArray(wxSegs) && wxSegs.length) {
    q.push({ text: `${g.title} ${wxSegs[0].text}`, display: wxSegs[0].text, sel: wxSegs[0].sel });
    for (let i = 1; i < wxSegs.length; i++) {
      q.push({ ...wxSegs[i], display: wxSegs[i].text });
    }
  } else {
    q.push({ text: g.title, display: g.title, sel: '#greet' });
  }
  const top = feeds.topHeadlines(5);
  top.forEach((it, i) => {
    const title = it.titleVi || it.title;
    q.push({
      text: `Tin ${i + 1}: ${title}.`,
      display: `${i + 1}. ${title}`,
      sel: `[data-nid="${it.id}"]`,
    });
  });
  return q;
}

/* ---------- Làm mới toàn bộ ---------- */
async function refreshAll(force = false) {
  await Promise.allSettled([telemetry.refresh(force), feeds.refresh(force)]);
}

/* ---------- Khởi chạy ---------- */
function boot() {
  migrateLegacyStorage().catch((err) => {
    console.warn('[migration] Lỗi migration IndexedDB:', err);
  });

  updateClock();
  setInterval(updateClock, 30000);

  sync.on(updateSyncLED);
  window.addEventListener('online', () => {
    updateSyncLED();
    refreshAll(false);
  });
  window.addEventListener('offline', () => updateSyncLED());

  initNavigation();
  registerSearchCalculators(CALCULATOR_CATALOG);
  initCommandPalette({ onNavigate: (route, payload) => switchTab(route, payload) });
  initDashboard();
  initSpark();
  telemetry.init();
  feeds.init();
  tts.init({ build: buildTTSQueue });
  initIOSBanner();

  $('#refresh-btn')?.addEventListener('click', () => {
    refreshAll(true);
    toast('Đang đồng bộ thời tiết & bản tin…');
  });

  const podBtn = $('#tts-podcast-ai');
  const syncPodBtn = () => {
    if (podBtn) podBtn.hidden = !feeds.hasAIKey();
  };
  syncPodBtn();
  podBtn?.addEventListener('click', async () => {
    podBtn.disabled = true;
    const oldTxt = podBtn.textContent;
    podBtn.textContent = '✨ Đang biên tập bản tin hôm nay…';
    try {
      const wxText = (telemetry.speech() || []).map((s) => s.text).join(' ');
      const segs = await feeds.buildAIPodcast(wxText, false);
      tts.playCustom(segs);
      toast('🎙️ Đang phát Podcast AI Sáng nay!');
    } catch (e) {
      toast(`Lỗi Podcast AI: ${e.message}`);
    } finally {
      podBtn.disabled = false;
      podBtn.textContent = oldTxt;
    }
  });

  window.addEventListener('force-refresh', () => refreshAll(true));
  window.addEventListener('settings-changed', (e) => {
    if (e.detail.keys.some((k) => ['location', 'useGPS'].includes(k))) telemetry.refresh(true);
    if (e.detail.keys.includes('geminiKey') || e.detail.keys.includes('groqKey')) syncPodBtn();
  });

  if (!getSettings().saveData4G) {
    setTimeout(() => {
      telemetry.refresh(false);
    }, 250);
    setTimeout(() => feeds.refresh(false), 1800);
    // Chỉ warm-up TTS khi người dùng hover/focus nút phát để tiết kiệm băng thông & socket khởi động
    const warmOnce = () => tts.warmUp();
    $('#tts-play')?.addEventListener('pointerenter', warmOnce, { once: true });
    $('#tts-play')?.addEventListener('focus', warmOnce, { once: true });
  } else {
    updateSyncLED();
    toast('📶 Đang bật Tiết kiệm 4G — bấm ↻ khi muốn tải tin mới');
  }

  initServiceWorker();
  document.documentElement.dataset.appReady = '1';
}

boot();
