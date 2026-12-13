// utils.js — tiện ích dùng chung (DOM, mạng, định dạng)
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Chỉ cho phép URL http:// hoặc https:// hợp lệ (chặn javascript:, data:, vbscript:) */
export function safeHttpUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
  } catch (_) {
    /* ignore */
  }
  return '';
}

/** fetch có timeout (AbortController) */
export async function fetchWithTimeout(url, opts = {}, ms = 12000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctl.signal });
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`Hết thời gian chờ (${Math.round(ms / 1000)}s)`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJSON(url, opts = {}, ms = 12000) {
  const r = await fetchWithTimeout(url, opts, ms);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export function timeAgo(ts) {
  const t = typeof ts === 'number' ? ts : Date.parse(ts);
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} ngày trước`;
  return new Date(t).toLocaleDateString('vi-VN');
}

export const fmtClock = (ts) =>
  new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });

export const fmtDateTime = (ts) => {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** djb2 hash → base36 (id ổn định cho bài viết) */
export function hash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

let toastTimer;
export function toast(msg, ms = 2200) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {
    /* fallback bên dưới */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {
    ok = false;
  }
  ta.remove();
  return ok;
}

export function downloadFile(name, content, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const HTML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
};

const STRIP_SKIP_TAGS = new Set(['script', 'style', 'noscript']);

/** Lọc sạch HTML rác → text thuần tuyến tính O(n), không backtracking ReDoS */
export function stripHTML(html = '') {
  if (!html) return '';
  const src = String(html).slice(0, 65536);
  const out = [];
  let skipTag = null;
  let i = 0;

  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt === -1) {
      if (!skipTag) out.push(src.slice(i));
      break;
    }
    if (!skipTag && lt > i) out.push(src.slice(i, lt));
    const gt = src.indexOf('>', lt + 1);
    if (gt === -1) break;
    const rawTag = src.slice(lt + 1, gt).trim();
    const isClose = rawTag.startsWith('/');
    const m = rawTag.match(/^\/?\s*([a-zA-Z0-9:-]+)/);
    const tagName = m ? m[1].toLowerCase() : '';
    const isSelfClose = rawTag.endsWith('/');
    if (!skipTag) {
      if (!isClose && !isSelfClose && STRIP_SKIP_TAGS.has(tagName)) skipTag = tagName;
      else out.push(' ');
    } else if (isClose && tagName === skipTag) {
      skipTag = null;
      out.push(' ');
    }
    i = gt + 1;
  }

  return out
    .join('')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
      if (code[0] === '#') {
        const cp =
          code[1] === 'x' || code[1] === 'X'
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      }
      return HTML_ENTITIES[code.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export const clip = (s = '', n = 200) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

export const debounce = (fn, ms = 250) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
};

/** Chuẩn hóa tiếng Việt (bỏ dấu + chữ thường) để tìm kiếm có dấu & không dấu */
export function normalizeVi(str = '') {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/** Parse số từ input (chấp nhận dấu phẩy thập phân kiểu VN) */
export function num(v) {
  if (typeof v === 'number') return v;
  const s = String(v ?? '')
    .trim()
    .replace(/\s/g, '')
    .replace(',', '.');
  if (s === '') return NaN;
  return Number(s);
}
