// js/modules/knowledge.js — Engineering Knowledge Base (Phase 4.4): 18 chủ đề chuẩn hóa, 75 thẻ đã xác minh, Bookmark, Mastered, Spaced Repetition
import { $, esc, normalizeVi, toast } from '../utils.js';
import { repos } from '../storage.js';
import { SPARKS } from '../data/sparks.js';

export const KB_CATEGORIES = [
  'Điện tử cơ bản',
  'Điện tử công suất',
  'Vi điều khiển',
  'STM32',
  'ESP32',
  'PLC',
  'Automation',
  'Servo',
  'Robotics',
  'ROS 2',
  'MuJoCo',
  'Cơ khí',
  'CNC',
  'Điều khiển tự động',
  'Truyền thông công nghiệp',
  'Đo lường',
  'Sửa chữa điện tử',
  'Phương pháp nghiên cứu khoa học',
];

const SR_INTERVALS_DAYS = [1, 3, 7, 14, 30];

/** Ánh xạ xác định 75 thẻ đã kiểm chứng sang đúng 18 chủ đề chuẩn hóa */
export function classifySparkCategory(sp) {
  const hay = normalizeVi(`${sp.group} ${sp.title} ${sp.body}`);
  if (/\bmujoco\b/.test(hay)) return 'MuJoCo';
  if (/\bros\s?2\b/.test(hay)) return 'ROS 2';
  if (/\bstm32\b/.test(hay)) return 'STM32';
  if (/\besp32\b/.test(hay)) return 'ESP32';
  if (/\bplc\b|\bladder\b|\bscada\b/.test(hay)) return 'PLC';
  if (/\bservo\b|\bencoder\b|\bfoc\b|\bbldc\b/.test(hay)) return 'Servo';
  if (/\brobot\b|\bscara\b|\bkinematic\b|\bjacobian\b|\bslam\b/.test(hay)) return 'Robotics';
  if (/\bcnc\b|\bg-code\b|\bvitme\b/.test(hay)) return 'CNC';
  if (/\bpid\b|\bkalman\b|\bdieu khien\b|\blqr\b|\bcontrol\b/.test(hay))
    return 'Điều khiển tự động';
  if (/\bmodbus\b|\brs-?485\b|\bcan\b|\bethercat\b|\bi2c\b|\bspi\b|\buart\b/.test(hay))
    return 'Truyền thông công nghiệp';
  if (
    /\bigbt\b|\bmosfet\b|\bnguon xung\b|\bbuck\b|\bboost\b|\bbien tan\b|\bvfd\b|\bcong suat\b/.test(
      hay,
    )
  )
    return 'Điện tử công suất';
  if (/\bsua chua\b|\bbep tu\b|\bmay han\b|\bpan\b|\bdong ho\b/.test(hay))
    return 'Sửa chữa điện tử';
  if (/\bcam bien\b|\bdo luong\b|\badc\b|\bshunt\b|\bnhieu\b|\bfilter\b/.test(hay))
    return 'Đo lường';
  if (/\bco khi\b|\btruyen dong\b|\bkhop\b|\bmo-men\b|\bkhi nen\b|\bin 3d\b/.test(hay))
    return 'Cơ khí';
  if (/\bvi dieu khien\b|\bmcu\b|\bngat\b|\bdma\b|\btimer\b|\bpwm\b/.test(hay))
    return 'Vi điều khiển';
  if (/\btu dong hoa\b|\bcam bien tiem can\b|\brelay\b/.test(hay)) return 'Automation';
  if (/\bnghien cuu\b|\bthong ke\b|\brmse\b/.test(hay)) return 'Phương pháp nghiên cứu khoa học';
  return 'Điện tử cơ bản';
}

/** Tính lịch ôn tập ngắt quãng cơ bản (Spaced Repetition) */
export function computeNextReview(reviewCount = 0, now = Date.now()) {
  const idx = Math.max(0, Math.min(SR_INTERVALS_DAYS.length - 1, Number(reviewCount) || 0));
  const days = SR_INTERVALS_DAYS[idx];
  return now + days * 24 * 60 * 60 * 1000;
}

let progressMap = new Map();
let activeCat = 'all';
let activeLevel = 'all';
let activeFilter = 'all'; // all | bookmarked | mastered | due
let searchQ = '';
let selectedSparkId = SPARKS[0]?.id || 1;

async function refreshProgress() {
  const rows = await repos.knowledgeProgress.list();
  progressMap = new Map(rows.map((r) => [String(r.sparkId || r.id), r]));
}

function getProg(sparkId) {
  return (
    progressMap.get(String(sparkId)) || {
      bookmarked: false,
      mastered: false,
      reviewCount: 0,
      lastReviewedAt: null,
      nextReviewAt: null,
    }
  );
}

async function upsertProgress(sparkId, patch) {
  const key = `spark_${sparkId}`;
  const existing = await repos.knowledgeProgress.getById(key);
  if (existing) {
    await repos.knowledgeProgress.update(key, patch);
  } else {
    await repos.knowledgeProgress.create({
      id: key,
      sparkId,
      bookmarked: false,
      mastered: false,
      reviewCount: 0,
      lastReviewedAt: null,
      nextReviewAt: null,
      ...patch,
    });
  }
  await refreshProgress();
}

function renderDetail(sp) {
  if (!sp)
    return '<div class="card"><div class="empty">Chọn một bài kiến thức để đọc chi tiết.</div></div>';
  const cat = classifySparkCategory(sp);
  const prog = getProg(sp.id);
  const due = prog.nextReviewAt && prog.nextReviewAt <= Date.now();

  return `
    <div class="card">
      <div class="card-head">
        <div>
          <div class="meta" style="margin-bottom:6px">
            <span class="tag cyan">${esc(cat)}</span>
            <span class="tag ${sp.level === 'advanced' ? 'amber' : 'green'}">${sp.level === 'advanced' ? 'Nâng cao' : 'Cơ bản'}</span>
            <span class="tag mono">#${sp.id}/${SPARKS.length}</span>
            ${prog.mastered ? '<span class="tag green">✓ Đã học</span>' : ''}
            ${due ? '<span class="tag amber">⏰ Đến hạn ôn</span>' : ''}
          </div>
          <div class="card-title" style="font-size:18px">${esc(sp.title)}</div>
        </div>
        <div class="btn-row">
          <button type="button" class="btn sm ${prog.bookmarked ? 'primary' : ''}" data-kb-bm="${sp.id}">${prog.bookmarked ? '🔖 Đã lưu' : '🔖 Lưu'}</button>
          <button type="button" class="btn sm ${prog.mastered ? 'success' : ''}" data-kb-master="${sp.id}">${prog.mastered ? '✓ Đã thuộc' : '✓ Đánh dấu đã học'}</button>
          <button type="button" class="btn sm" data-kb-review="${sp.id}">🔁 Ôn xong (${prog.reviewCount || 0})</button>
        </div>
      </div>

      <div class="small muted" style="margin-bottom:8px"><b>Mục tiêu học tập:</b> Hiểu bản chất kỹ thuật, điều kiện áp dụng và lỗi thường gặp của chủ đề "${esc(sp.title)}".</div>

      <p style="margin:0 0 10px;line-height:1.6">${esc(sp.body)}</p>

      ${sp.formula ? `<div class="formula-box" style="margin-bottom:10px">${esc(sp.formula)}</div>` : ''}

      ${
        sp.detail
          ? `<div class="result" style="font-family:var(--font);font-size:13.5px;line-height:1.55;margin-bottom:10px">
              <b style="color:var(--cyan);display:block;margin-bottom:4px">📌 Ví dụ thực chiến &amp; Phân tích</b>
              ${esc(sp.detail)}
            </div>`
          : ''
      }

      ${sp.tip ? `<div class="warn-banner" style="margin-top:0"><b>💡 Lỗi thường gặp &amp; Mẹo nhớ nhanh:</b> ${esc(sp.tip)}</div>` : ''}

      <div class="small muted" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border)">
        <div><b>Câu hỏi tự kiểm tra:</b> Trong tình huống thiết kế thực tế, thông số giới hạn nào cần kiểm tra trước khi áp dụng "${esc(sp.title)}"?</div>
        <div style="margin-top:4px"><b>Nguồn tham chiếu:</b> MechaHub Verified Knowledge Base · Nhóm gốc: ${esc(sp.group)} · ${prog.nextReviewAt ? `Lịch ôn tiếp theo: ${new Date(prog.nextReviewAt).toLocaleDateString('vi-VN')}` : 'Chưa lập lịch ôn tập'}</div>
      </div>
    </div>`;
}

function renderAll() {
  const root = $('#knowledge-root');
  if (!root) return;
  const now = Date.now();
  const qNorm = normalizeVi(searchQ);

  const enriched = SPARKS.map((sp) => ({
    ...sp,
    kbCat: classifySparkCategory(sp),
    prog: getProg(sp.id),
  }));

  const masteredCount = enriched.filter((x) => x.prog.mastered).length;
  const dueCount = enriched.filter((x) => x.prog.nextReviewAt && x.prog.nextReviewAt <= now).length;
  const bmCount = enriched.filter((x) => x.prog.bookmarked).length;

  const filtered = enriched.filter((x) => {
    if (activeCat !== 'all' && x.kbCat !== activeCat) return false;
    if (activeLevel !== 'all' && (x.level || 'basic') !== activeLevel) return false;
    if (activeFilter === 'bookmarked' && !x.prog.bookmarked) return false;
    if (activeFilter === 'mastered' && !x.prog.mastered) return false;
    if (activeFilter === 'due' && !(x.prog.nextReviewAt && x.prog.nextReviewAt <= now))
      return false;
    if (
      qNorm &&
      !normalizeVi(
        `${x.title} ${x.kbCat} ${x.group} ${x.body} ${x.formula || ''} ${x.detail || ''}`,
      ).includes(qNorm)
    ) {
      return false;
    }
    return true;
  });

  const current = enriched.find((x) => x.id === selectedSparkId) || filtered[0] || null;

  root.innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <div class="card-head">
        <div class="card-title">📚 Tiến độ học tập (75 bài đã xác minh · 18 chủ đề)</div>
        <div class="meta">
          <span class="tag green">Đã học: ${masteredCount}/${SPARKS.length}</span>
          <span class="tag cyan">Đã lưu: ${bmCount}</span>
          <span class="tag amber">Đến hạn ôn: ${dueCount}</span>
        </div>
      </div>
      <div class="grid-2" style="margin-bottom:8px">
        <input class="input" id="kb-search" type="search" value="${esc(searchQ)}" placeholder="Tìm kiến thức (có dấu / không dấu): PID, IGBT, STM32, SCARA…" aria-label="Tìm kiến thức">
        <div style="display:flex;gap:6px">
          <select class="input" id="kb-cat-sel" aria-label="Lọc theo chủ đề">
            <option value="all">Tất cả 18 chủ đề</option>
            ${KB_CATEGORIES.map((c) => {
              const cnt = enriched.filter((x) => x.kbCat === c).length;
              return `<option value="${esc(c)}"${activeCat === c ? ' selected' : ''}>${esc(c)} (${cnt})</option>`;
            }).join('')}
          </select>
          <select class="input" id="kb-lvl-sel" aria-label="Lọc độ khó" style="max-width:140px">
            <option value="all"${activeLevel === 'all' ? ' selected' : ''}>Mọi mức độ</option>
            <option value="basic"${activeLevel === 'basic' ? ' selected' : ''}>Cơ bản</option>
            <option value="advanced"${activeLevel === 'advanced' ? ' selected' : ''}>Nâng cao</option>
          </select>
        </div>
      </div>
      <div class="chip-scroll">
        <button type="button" class="chip${activeFilter === 'all' ? ' active' : ''}" data-kbf="all">Tất cả (${SPARKS.length})</button>
        <button type="button" class="chip${activeFilter === 'bookmarked' ? ' active' : ''}" data-kbf="bookmarked">🔖 Đã lưu (${bmCount})</button>
        <button type="button" class="chip${activeFilter === 'mastered' ? ' active' : ''}" data-kbf="mastered">✓ Đã học (${masteredCount})</button>
        <button type="button" class="chip${activeFilter === 'due' ? ' active' : ''}" data-kbf="due">⏰ Cần ôn tập (${dueCount})</button>
      </div>
    </div>

    <div class="workspace-cols sidebar-split">
      <div class="card" style="max-height:70vh;overflow-y:auto" tabindex="0" role="region" aria-label="Danh sách bài học kiến thức">
        ${
          filtered.length
            ? `<ul class="list">${filtered
                .map(
                  (sp) => `
                <li class="list-item" style="cursor:pointer;${current && sp.id === current.id ? 'border-color:var(--cyan);background:var(--cyan-soft)' : ''}" data-kb-sel="${sp.id}">
                  <div class="body">
                    <div class="title">#${sp.id} · ${esc(sp.title)}</div>
                    <div class="meta">
                      <span class="tag cyan">${esc(sp.kbCat)}</span>
                      ${sp.prog.mastered ? '<span class="tag green">✓</span>' : ''}
                      ${sp.prog.bookmarked ? '<span class="tag amber">🔖</span>' : ''}
                    </div>
                  </div>
                </li>`,
                )
                .join('')}</ul>`
            : '<div class="empty">Không có bài kiến thức nào khớp bộ lọc.</div>'
        }
      </div>
      <div>${renderDetail(current)}</div>
    </div>`;
}

export async function openSpark(sparkId) {
  selectedSparkId = Number(sparkId) || selectedSparkId;
  await refreshProgress();
  renderAll();
}

export async function init() {
  const root = $('#knowledge-root');
  if (!root) return;
  await refreshProgress();
  renderAll();
  if (root.dataset.bound) return;
  root.dataset.bound = '1';

  root.addEventListener('input', (e) => {
    if (e.target.id === 'kb-search') {
      searchQ = e.target.value;
      const pos = e.target.selectionStart;
      renderAll();
      const inp = $('#kb-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(pos, pos);
      }
    }
  });

  root.addEventListener('change', (e) => {
    if (e.target.id === 'kb-cat-sel') {
      activeCat = e.target.value;
      renderAll();
    } else if (e.target.id === 'kb-lvl-sel') {
      activeLevel = e.target.value;
      renderAll();
    }
  });

  root.addEventListener('click', async (e) => {
    const f = e.target.closest('[data-kbf]');
    if (f) {
      activeFilter = f.dataset.kbf;
      renderAll();
      return;
    }
    const sel = e.target.closest('[data-kb-sel]');
    if (sel) {
      selectedSparkId = Number(sel.dataset.kbSel);
      renderAll();
      return;
    }
    const bm = e.target.closest('[data-kb-bm]');
    if (bm) {
      const id = Number(bm.dataset.kbBm);
      const cur = getProg(id);
      await upsertProgress(id, { bookmarked: !cur.bookmarked });
      renderAll();
      toast(!cur.bookmarked ? '🔖 Đã lưu bài kiến thức' : 'Đã bỏ lưu');
      return;
    }
    const ms = e.target.closest('[data-kb-master]');
    if (ms) {
      const id = Number(ms.dataset.kbMaster);
      const cur = getProg(id);
      const nextM = !cur.mastered;
      await upsertProgress(id, {
        mastered: nextM,
        lastReviewedAt: Date.now(),
        nextReviewAt: nextM ? computeNextReview(cur.reviewCount || 0) : null,
      });
      renderAll();
      toast(nextM ? '✓ Đã đánh dấu đã học & hẹn lịch ôn ngắt quãng' : 'Đã bỏ đánh dấu');
      return;
    }
    const rev = e.target.closest('[data-kb-review]');
    if (rev) {
      const id = Number(rev.dataset.kbReview);
      const cur = getProg(id);
      const nextCount = (Number(cur.reviewCount) || 0) + 1;
      await upsertProgress(id, {
        mastered: true,
        reviewCount: nextCount,
        lastReviewedAt: Date.now(),
        nextReviewAt: computeNextReview(nextCount),
      });
      renderAll();
      toast(`🔁 Đã hoàn thành lần ôn #${nextCount} — tự động giãn lịch ôn tập!`);
    }
  });
}
