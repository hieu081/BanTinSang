// cloudflare/worker.js — Cloudflare Worker bảo mật (100.000 req/ngày miễn phí)
// Hỗ trợ: 5 giọng Microsoft Edge Neural, Google TTS dự phòng, /api/rss, /api/article, /api/translate, /api/sync (KV E2EE)
// Triển khai khuyến nghị qua Wrangler với cloudflare/wrangler.jsonc.

const DEFAULT_ALLOWED_ORIGINS = [
  'https://hieu081.github.io',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:8765',
  'http://localhost:8765',
];

const DEFAULT_RSS_DOMAINS = [
  'vnexpress.net',
  'tinhte.vn',
  'hackaday.com',
  'cnx-software.com',
  'spectrum.ieee.org',
  'arxiv.org',
  'bing.com',
  'news.google.com',
];

const MAX_RSS_BYTES = 2 * 1024 * 1024;
const MAX_ARTICLE_BYTES = 512 * 1024;
const MAX_TRANSLATE_BYTES = 128 * 1024;
const MAX_SYNC_BYTES = 524288;
const MAX_TTS_TEXT_LEN = 1500;
const MAX_TRANSLATE_LEN = 1000;
const MAX_REDIRECTS = 3;

const BASE_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  Vary: 'Origin',
};

const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const EDGE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';
// Mã định danh client công khai của Microsoft Edge Read Aloud (không phải secret cá nhân)
const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const SEC_MS_GEC_VERSION = '2-143.0.3650.75';
const EDGE_BASE_URL = 'https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1';

const CLOUD_VOICES = [
  { id: 'edge:vi-VN-HoaiMyNeural', label: '★ Hoài My Neural (Nữ VN — Tự nhiên)' },
  { id: 'edge:en-US-AndrewMultilingualNeural', label: '★ Andrew Neural (Nam — Song ngữ Việt/Anh)' },
  { id: 'edge:en-US-AvaMultilingualNeural', label: '★ Ava Neural (Nữ — Song ngữ Việt/Anh)' },
  { id: 'edge:en-US-BrianMultilingualNeural', label: '★ Brian Neural (Nam — Phát thanh viên)' },
  { id: 'edge:en-US-EmmaMultilingualNeural', label: '★ Emma Neural (Nữ — Dịu dàng, rõ chữ)' },
  { id: 'google:vi', label: '★ Google Tiếng Việt (Dự phòng)' },
];
const ALLOWED_VOICE_IDS = new Set(CLOUD_VOICES.map((v) => v.id));

function getAllowedOrigins(env) {
  const extra = String(env?.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
}

function resolveCors(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return { allowed: true, headers: { ...BASE_SECURITY_HEADERS } };
  const allowSet = getAllowedOrigins(env);
  if (!allowSet.has(origin)) {
    return { allowed: false, headers: { ...BASE_SECURITY_HEADERS } };
  }
  return {
    allowed: true,
    headers: {
      ...BASE_SECURITY_HEADERS,
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Sync-Token',
      'Access-Control-Expose-Headers': 'X-TTS-Source',
    },
  };
}

function jsonRes(obj, status = 200, corsHeaders = BASE_SECURITY_HEADERS, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'",
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

function logError(route, err) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(JSON.stringify({ level: 'error', route, error: msg.slice(0, 200) }));
}

function isIpLiteral(host) {
  if (!host) return true;
  if (host.startsWith('[') || host.includes(':')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) return true;
  return false;
}

function matchesDomainAllowlist(host, domains) {
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

export function validateTargetUrl(raw, { requireRssAllowlist = false, env = null } = {}) {
  const str = String(raw || '').trim();
  if (!str || str.length > 2048) throw new Error('URL không hợp lệ');
  let u;
  try {
    u = new URL(str);
  } catch (_) {
    throw new Error('URL không hợp lệ');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error('Chỉ hỗ trợ giao thức http/https');
  }
  if (u.username || u.password) {
    throw new Error('Không hỗ trợ thông tin xác thực trong URL');
  }
  if (u.port && u.port !== '80' && u.port !== '443') {
    throw new Error('Cổng kết nối không được phép');
  }
  const host = u.hostname.toLowerCase().replace(/\.+$/, '');
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.arpa') ||
    isIpLiteral(host)
  ) {
    throw new Error('Tên miền không được phép');
  }
  if (requireRssAllowlist) {
    const extra = String(env?.EXTRA_RSS_HOSTS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const allowed = [...DEFAULT_RSS_DOMAINS, ...extra];
    if (!matchesDomainAllowlist(host, allowed)) {
      throw new Error('Nguồn RSS không nằm trong danh sách tên miền được phép');
    }
  }
  return u.href;
}

async function readStreamLimited(stream, maxBytes) {
  if (!stream) return new Uint8Array(0);
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error('Dữ liệu vượt quá giới hạn kích thước');
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

async function safeFetchUpstream(target, fetchOpts, { maxBytes, requireRssAllowlist = false, env = null }) {
  let currentUrl = validateTargetUrl(target, { requireRssAllowlist, env });
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(currentUrl, { ...fetchOpts, redirect: 'manual' });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('Location');
      if (res.body) await res.body.cancel().catch(() => {});
      if (!loc) throw new Error('Redirect thiếu Location');
      currentUrl = validateTargetUrl(new URL(loc, currentUrl).href, { requireRssAllowlist, env });
      continue;
    }
    const contentLength = Number(res.headers.get('Content-Length') || '0');
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      if (res.body) await res.body.cancel().catch(() => {});
      throw new Error('Phản hồi vượt quá giới hạn kích thước');
    }
    const bytes = await readStreamLimited(res.body, maxBytes);
    return { status: res.status, ok: res.ok, headers: res.headers, bytes };
  }
  throw new Error('Quá nhiều lần chuyển hướng');
}

function looksLikeFeedXml(bytes) {
  const head = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(0, 2048))
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase();
  return (
    head.includes('<?xml') ||
    head.includes('<rss') ||
    head.includes('<feed') ||
    head.includes('<rdf:rdf') ||
    head.includes('<channel')
  );
}

const SKIP_HTML_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'svg',
  'iframe',
  'nav',
  'footer',
  'aside',
  'form',
]);

/** Trích xuất text bài báo tuyến tính O(n) chống ReDoS */
export function extractArticleText(html, limit = 6500) {
  const src = String(html || '');
  const n = src.length;
  const out = [];
  let skipTag = null;
  let i = 0;
  let outLen = 0;

  while (i < n && outLen < limit + 1024) {
    const lt = src.indexOf('<', i);
    if (lt === -1) {
      if (!skipTag) {
        const chunk = src.slice(i);
        out.push(chunk);
        outLen += chunk.length;
      }
      break;
    }
    if (!skipTag && lt > i) {
      const chunk = src.slice(i, lt);
      out.push(chunk);
      outLen += chunk.length;
    }
    const gt = src.indexOf('>', lt + 1);
    if (gt === -1) break;
    const rawTag = src.slice(lt + 1, gt).trim();
    const isClose = rawTag.startsWith('/');
    const nameMatch = rawTag.match(/^\/?\s*([a-zA-Z0-9:-]+)/);
    const tagName = nameMatch ? nameMatch[1].toLowerCase() : '';
    const isSelfClose = rawTag.endsWith('/');

    if (!skipTag) {
      if (!isClose && !isSelfClose && SKIP_HTML_TAGS.has(tagName)) {
        skipTag = tagName;
      } else {
        out.push(' ');
        outLen += 1;
      }
    } else if (isClose && tagName === skipTag) {
      skipTag = null;
      out.push(' ');
      outLen += 1;
    }
    i = gt + 1;
  }

  return out
    .join('')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}

/* ==========================================================================
   Microsoft Edge Neural TTS — Sec-MS-GEC v2 (Port chính xác từ edge-tts DRM)
   ========================================================================== */
const SHA256_INIT = [0x6A09E667, 0xBB67AE85, 0x3C6EF372, 0xA54FF53A, 0x510E527F, 0x9B05688C, 0x1F83D9AB, 0x5BE0CD19];
const SHA256_ST = [0xFD9FBEA2, 0x91243CE7, 0xBE499094, 0xCD2E1E0A, 0x6C006F49, 0x04BD35AB, 0xFEB0A7E4, 0x03EFFBD2];
const SHA256_SCH = [0xEB24BF9E, 0x1558691F, 0xA0C09EE2, 0x0CFA32BA, 0xA622EE8C, 0xD1DD9491, 0xC0DD25A0, 0xF9E70AB6, 0xF0C31573, 0x7058CE4E, 0x7188E606, 0x00E5AB33, 0xD258B060, 0x72766564];
const SHA256_K = [
  0x428A2F98, 0x71374491, 0xB5C0FBCF, 0xE9B5DBA5, 0x3956C25B, 0x59F111F1, 0x923F82A4, 0xAB1C5ED5,
  0xD807AA98, 0x12835B01, 0x243185BE, 0x550C7DC3, 0x72BE5D74, 0x80DEB1FE, 0x9BDC06A7, 0xC19BF174,
  0xE49B69C1, 0xEFBE4786, 0x0FC19DC6, 0x240CA1CC, 0x2DE92C6F, 0x4A7484AA, 0x5CB0A9DC, 0x76F988DA,
  0x983E5152, 0xA831C66D, 0xB00327C8, 0xBF597FC7, 0xC6E00BF3, 0xD5A79147, 0x06CA6351, 0x14292967,
  0x27B70A85, 0x2E1B2138, 0x4D2C6DFC, 0x53380D13, 0x650A7354, 0x766A0ABB, 0x81C2C92E, 0x92722C85,
  0xA2BFE8A1, 0xA81A664B, 0xC24B8B70, 0xC76C51A3, 0xD192E819, 0xD6990624, 0xF40E3585, 0x106AA070,
  0x19A4C116, 0x1E376C08, 0x2748774C, 0x34B0BCB5, 0x391C0CB3, 0x4ED8AA4A, 0x5B9CCA4F, 0x682E6FF3,
  0x748F82EE, 0x78A5636F, 0x84C87814, 0x8CC70208, 0x90BEFFFA, 0xA4506CEB, 0xBEF9A3F7, 0xC67178F2,
];
const SHA256_ADJ = 0xC9DC06A7;
const SHA256_BK = [...SHA256_K.slice(0, 14), SHA256_ADJ, ...SHA256_K.slice(15)];
const CS64_COEFF = [
  [0xE82E91B1, 0xB32700D0], [0x44DE24C6, 0x88DFF51D], [0x3BEB65BC, 0x29514038], [0xC89C5933, 0xB328CBDF],
  [0x8D1EC211, 0xD405B4D5], [0x314EF5D5, 0x26E55F3C], [0xE92491B1, 0x607801C6], [0xF0A5B9D5, 0x82B2C1FB],
  [0x06064CF3, 0xFA51A3DA], [0xDA79FA60, 0x207CC464], [0xBED20560, 0x3C3C74F3], [0x89F9C9F8, 0xD2D14B61],
  [0x35FA38C6, 0xBB04A2C1], [0xCB49E3C6, 0xC5626167],
];

const rotr = (v, n) => ((v >>> n) | (v << (32 - n))) >>> 0;
const rol16 = (v) => (((v << 16) | (v >>> 16)) >>> 0);
const sig0 = (v) => (rotr(v, 7) ^ rotr(v, 18) ^ (v >>> 3)) >>> 0;
const sig1 = (v) => (rotr(v, 17) ^ rotr(v, 19) ^ (v >>> 10)) >>> 0;

function sha256Rounds(state, words, first = 0) {
  let [a, b, c, d, e, f, g, h] = state;
  const K = first === 14 ? SHA256_BK : SHA256_K;
  for (let i = first; i < 64; i++) {
    const s1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
    const ch = (g ^ (e & (f ^ g))) >>> 0;
    const t1 = (h + s1 + ch + K[i] + words[i]) >>> 0;
    const s0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
    const maj = ((a & b) | (c & (a | b))) >>> 0;
    const t2 = (s0 + maj) >>> 0;
    h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
  }
  return [a, b, c, d, e, f, g, h];
}

function expandSchedule(words, from = 16) {
  for (let i = from; i < 64; i++) {
    words[i] = (sig1(words[i - 2]) + words[i - 7] + sig0(words[i - 15]) + words[i - 16]) >>> 0;
  }
}

function sha256TokenDigest(bytes) {
  const w0 = new Array(14).fill(0);
  w0.push(((bytes[0] << 16) | (bytes[1] << 8) | bytes[2]) >>> 0);
  w0.push(((bytes[3] << 24) | (bytes[4] << 16) | (bytes[5] << 8) | bytes[6]) >>> 0);
  for (let i = 16; i < 30; i++) {
    let v = SHA256_SCH[i - 16];
    if (i - 2 >= 14) v = (v + (i === 16 ? ((sig1(w0[i - 2]) ^ 0x000B92C0) >>> 0) : sig1(w0[i - 2]))) >>> 0;
    if (i - 7 >= 14) v = (v + w0[i - 7]) >>> 0;
    if (i - 15 >= 14) v = (v + (i === 29 ? ((sig0(w0[i - 15]) ^ 0x059C0B80) >>> 0) : sig0(w0[i - 15]))) >>> 0;
    w0.push(v);
  }
  w0.push((sig1(w0[28]) + w0[23] + sig0(w0[15]) + w0[14] + SHA256_ADJ - SHA256_K[14]) >>> 0);
  expandSchedule(w0, 31);
  const work0 = sha256Rounds(SHA256_ST, w0, 14);
  let st = SHA256_INIT.map((x, i) => (x + work0[i]) >>> 0);

  const totalLen = 57 + bytes.length;
  const rem = bytes.slice(7);
  const padZero = (55 - (totalLen % 64) + 64) % 64;
  const padded = new Uint8Array(rem.length + 1 + padZero + 8);
  padded.set(rem, 0);
  padded[rem.length] = 0x80;
  const dv = new DataView(padded.buffer);
  const bitLen = BigInt(totalLen) * 8n;
  dv.setUint32(padded.length - 8, Number(bitLen >> 32n), false);
  dv.setUint32(padded.length - 4, Number(bitLen & 0xFFFFFFFFn), false);

  for (let off = 0; off < padded.length; off += 64) {
    const ws = new Array(64);
    for (let j = 0; j < 16; j++) ws[j] = dv.getUint32(off + j * 4, false);
    expandSchedule(ws, 16);
    const wk = sha256Rounds(st, ws, 0);
    st = st.map((x, i) => (x + wk[i]) >>> 0);
  }
  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  st.forEach((x, i) => odv.setUint32(i * 4, x, false));
  return out;
}

function cs64TokenDigest(bytes, digest) {
  const ddv = new DataView(digest.buffer);
  const keyA = (ddv.getUint32(0, true) | 1) >>> 0;
  const keyB = (ddv.getUint32(4, true) | 1) >>> 0;
  const fac = [Math.imul(keyA, 0x82893933) >>> 0, Math.imul(keyB, 0x82893933) >>> 0];
  const terms = CS64_COEFF.map(([c], i) => Math.imul(c, fac[i % 2]) >>> 0);
  const offsets = CS64_COEFF.map(([, o]) => o >>> 0);

  const pref = new Uint8Array(1 + bytes.length);
  pref.set(bytes, 1);
  const padLen = (4 - (pref.length % 4)) % 4;
  const buf = new Uint8Array(pref.length + padLen);
  buf.set(pref, 0);
  const bdv = new DataView(buf.buffer);
  const words = [];
  for (let i = 0; i < buf.length; i += 4) words.push(bdv.getUint32(i, true));
  if (words.length % 2) words.push(0);

  words.forEach((w, i) => {
    let term = Math.imul(w, i % 2 === 0 ? keyA : keyB) >>> 0;
    let off = Math.imul(rol16(w), i % 2 === 0 ? 0xEF0569FB : 0xC31713DB) >>> 0;
    if (i === 0) {
      term = (term + (Math.imul(0xF2F90B1A, fac[0]) >>> 0)) >>> 0;
      off = (off + 0x0B1A0000) >>> 0;
    }
    terms.push(term);
    offsets.push(off);
  });

  let swapAcc = 0, swapLast = 0, state = 0, acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1];
    let t = rol16((offsets[i] + x) >>> 0);
    let q = Math.imul(t, 0x76F50F34) >>> 0;
    swapAcc = (swapAcc + ((Math.imul(rol16(q), 0xC3EFEA97) + q) >>> 0)) >>> 0;
    t = rol16((offsets[i + 1] + y) >>> 0);
    q = Math.imul(t, 0x1881CE3C) >>> 0;
    swapLast = (Math.imul(rol16(q), 0x35BD1EC9) + q) >>> 0;
    swapAcc = (swapAcc + swapLast) >>> 0;

    state = (Math.imul(state, keyA) + x) >>> 0;
    state = Math.imul(rol16(state), 0xCF98B111) >>> 0;
    state = Math.imul(rol16(state), 0x87085B9F) >>> 0;
    state = Math.imul(rol16(state), 0x12CEB96D) >>> 0;
    state = Math.imul(rol16(state), 0x257E1D83) >>> 0;
    acc = (acc + state) >>> 0;
    t = (Math.imul(state, keyB) + y) >>> 0;
    t = Math.imul(rol16(t), 0xA27416F5) >>> 0;
    t = Math.imul(rol16(t), 0xD38396FF) >>> 0;
    state = Math.imul(rol16(Math.imul(rol16(t), 0x7C932B89) >>> 0), 0xBFA49F69) >>> 0;
    acc = (acc + state) >>> 0;
  }
  const out = new Uint8Array(8);
  const odv = new DataView(out.buffer);
  odv.setUint32(0, (swapLast ^ state) >>> 0, true);
  odv.setUint32(4, (swapAcc ^ acc) >>> 0, true);
  return out;
}

const toHexUpper = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();

function generateSecMsGecV2(unixSec = Date.now() / 1000) {
  let ticks = Math.floor(unixSec) + 11644473600;
  ticks -= ticks % 300;
  const ticks100ns = BigInt(ticks) * 10000000n;
  const str = `${ticks100ns.toString()}${TRUSTED_CLIENT_TOKEN}`;
  const bytes = new TextEncoder().encode(str);
  const sha = sha256TokenDigest(bytes);
  const cs = cs64TokenDigest(bytes, sha);
  return `${toHexUpper(cs)}-${toHexUpper(sha)}`;
}

function randomHex(nBytes) {
  const a = new Uint8Array(nBytes);
  crypto.getRandomValues(a);
  return toHexUpper(a);
}

export const escXml = (s) =>
  String(s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function formatEdgeVoice(v) {
  const m = String(v || '').match(/^([a-z]{2,})-([A-Z]{2,})-([A-Za-z0-9-]+Neural)$/);
  if (!m) throw new Error('Giọng Edge Neural không hợp lệ');
  let [, lang, region, name] = m;
  const dash = name.indexOf('-');
  if (dash !== -1) {
    region = `${region}-${name.slice(0, dash)}`;
    name = name.slice(dash + 1);
  }
  return `Microsoft Server Speech Text to Speech Voice (${lang}-${region}, ${name})`;
}

function edgeDateString() {
  const d = new Date();
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n) => String(n).padStart(2, '0');
  return `${days[d.getUTCDay()]} ${months[d.getUTCMonth()]} ${pad(d.getUTCDate())} ${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} GMT+0000 (Coordinated Universal Time)`;
}

async function synthEdgeNeural(text, voiceName, rateNum = 1.0) {
  const connId = randomHex(16).toLowerCase();
  const reqId = randomHex(16).toLowerCase();
  const gec = generateSecMsGecV2();
  const wsUrl = `${EDGE_BASE_URL}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&ConnectionId=${connId}&Sec-MS-GEC=${gec}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;
  const resp = await fetch(wsUrl, {
    headers: {
      'Upgrade': 'websocket',
      'User-Agent': EDGE_UA,
      'Origin': 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
      'Accept-Language': 'en-US,en;q=0.9',
      'Pragma': 'no-cache',
      'Cache-Control': 'no-cache',
      'Cookie': `muid=${randomHex(16)};`,
    },
  });
  const ws = resp.webSocket;
  if (!ws) throw new Error(`Edge WS handshake failed (${resp.status})`);
  ws.accept();

  const ratePct = Math.max(-40, Math.min(50, Math.round((rateNum - 1.0) * 100)));
  const rateStr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`;
  const ts = edgeDateString();
  const fullVoice = escXml(formatEdgeVoice(voiceName));
  const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${fullVoice}'><prosody pitch='+0Hz' rate='${rateStr}' volume='+0%'>${escXml(text)}</prosody></voice></speak>`;

  return new Promise((resolve, reject) => {
    const chunks = [];
    let settled = false;
    const timer = setTimeout(() => finish(new Error('Edge TTS timeout')), 14000);
    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch (_) {}
      if (err) return reject(err);
      const total = chunks.reduce((s, b) => s + b.length, 0);
      if (!total) return reject(new Error('Edge TTS empty audio'));
      const merged = new Uint8Array(total);
      let off = 0;
      for (const b of chunks) { merged.set(b, off); off += b.length; }
      resolve(merged);
    };

    ws.addEventListener('message', (ev) => {
      if (typeof ev.data === 'string') {
        if (ev.data.includes('Path:turn.end')) finish(null);
      } else if (ev.data instanceof ArrayBuffer || ArrayBuffer.isView(ev.data)) {
        const u8 = ev.data instanceof ArrayBuffer
          ? new Uint8Array(ev.data)
          : new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength);
        if (u8.length > 2) {
          const hdrLen = (u8[0] << 8) | u8[1];
          const bodyStart = 2 + hdrLen;
          if (bodyStart < u8.length) {
            const hdr = new TextDecoder().decode(u8.subarray(2, bodyStart));
            if (hdr.includes('Path:audio')) chunks.push(u8.subarray(bodyStart));
          }
        }
      }
    });
    ws.addEventListener('error', () => finish(new Error('Edge WS error')));
    ws.addEventListener('close', () => { if (chunks.length) finish(null); else finish(new Error('Edge WS closed early')); });

    const cfg = `X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`;
    const msg = `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${ts}Z\r\nPath:ssml\r\n\r\n${ssml}`;
    ws.send(cfg);
    ws.send(msg);
  });
}

/* ---------- Google TTS dự phòng ---------- */
function splitChunks(text, maxLen = 170) {
  const chunks = [];
  let cur = '';
  for (const s of text.replace(/;/g, '.').split(/(?<=[.!?])\s+/)) {
    const part = s.trim();
    if (!part) continue;
    if ((cur + ' ' + part).trim().length <= maxLen) cur = (cur ? cur + ' ' : '') + part;
    else {
      if (cur) chunks.push(cur);
      if (part.length <= maxLen) cur = part;
      else {
        let buf = '';
        for (const w of part.split(/\s+/)) {
          if ((buf + ' ' + w).trim().length <= maxLen) buf = (buf ? buf + ' ' : '') + w;
          else { if (buf) chunks.push(buf); buf = w; }
        }
        cur = buf;
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks.slice(0, 6);
}

async function synthGoogleTTS(text) {
  const chunks = splitChunks(text, 170);
  const buffers = await Promise.all(chunks.map(async (c) => {
    const gUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=${encodeURIComponent(c)}`;
    const r = await fetch(gUrl, { headers: { 'User-Agent': CHROME_UA } });
    if (!r.ok) throw new Error(`Google TTS HTTP ${r.status}`);
    return readStreamLimited(r.body, 512 * 1024);
  }));
  const total = buffers.reduce((s, b) => s + b.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const b of buffers) { merged.set(b, offset); offset += b.length; }
  return merged;
}

export default {
  async fetch(request, env) {
    const cors = resolveCors(request, env);
    if (request.method === 'OPTIONS') {
      if (!cors.allowed) return new Response(null, { status: 403, headers: BASE_SECURITY_HEADERS });
      return new Response(null, { status: 204, headers: cors.headers });
    }
    const reqUrl = new URL(request.url);

    if (reqUrl.pathname.startsWith('/api/') && !cors.allowed) {
      return jsonRes({ error: 'Origin không được phép' }, 403, BASE_SECURITY_HEADERS);
    }

    if (reqUrl.pathname === '/api/capabilities') {
      return jsonRes({
        rssProxy: true,
        translateProxy: true,
        articleProxy: true,
        edgeNeural: true,
        cloudSync: Boolean(env?.SYNC_KV),
        cloudVoices: CLOUD_VOICES,
      }, 200, cors.headers);
    }

    if (reqUrl.pathname === '/api/sync') {
      if (!env?.SYNC_KV) {
        return jsonRes(
          { error: 'Worker chưa gắn KV Namespace tên SYNC_KV.' },
          501,
          cors.headers,
          { 'Cache-Control': 'no-store' },
        );
      }
      if (reqUrl.searchParams.has('code')) {
        return jsonRes(
          { error: 'Vui lòng truyền token đồng bộ qua header X-Sync-Token' },
          400,
          cors.headers,
          { 'Cache-Control': 'no-store' },
        );
      }
      const token = (request.headers.get('X-Sync-Token') || '').trim().toLowerCase();
      if (!/^[a-f0-9]{32,64}$/.test(token)) {
        return jsonRes({ error: 'Token đồng bộ không hợp lệ' }, 400, cors.headers, { 'Cache-Control': 'no-store' });
      }
      if (request.method === 'GET') {
        const raw = await env.SYNC_KV.get(`sync:${token}`);
        if (!raw) return jsonRes({ ok: true, empty: true }, 200, cors.headers, { 'Cache-Control': 'no-store' });
        return jsonRes({ ok: true, payload: JSON.parse(raw) }, 200, cors.headers, { 'Cache-Control': 'no-store' });
      }
      if (request.method === 'POST') {
        const ctype = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
        if (ctype !== 'application/json') {
          return jsonRes({ error: 'Yêu cầu Content-Type: application/json' }, 415, cors.headers, { 'Cache-Control': 'no-store' });
        }
        const clen = Number(request.headers.get('Content-Length') || '0');
        if (Number.isFinite(clen) && clen > MAX_SYNC_BYTES) {
          return jsonRes({ error: 'Gói đồng bộ vượt quá giới hạn 512 KB' }, 413, cors.headers, { 'Cache-Control': 'no-store' });
        }
        let rawBytes;
        try {
          rawBytes = await readStreamLimited(request.body, MAX_SYNC_BYTES);
        } catch (_) {
          return jsonRes({ error: 'Gói đồng bộ vượt quá giới hạn 512 KB' }, 413, cors.headers, { 'Cache-Control': 'no-store' });
        }
        let body;
        try {
          body = JSON.parse(new TextDecoder().decode(rawBytes));
        } catch (_) {
          return jsonRes({ error: 'JSON không hợp lệ' }, 400, cors.headers, { 'Cache-Control': 'no-store' });
        }
        if (!body?.payload || typeof body.payload !== 'object' || Array.isArray(body.payload)) {
          return jsonRes({ error: 'Thiếu dữ liệu payload' }, 400, cors.headers, { 'Cache-Control': 'no-store' });
        }
        const saved = { ...body.payload, syncedAt: Date.now() };
        await env.SYNC_KV.put(`sync:${token}`, JSON.stringify(saved));
        return jsonRes({ ok: true, syncedAt: saved.syncedAt }, 200, cors.headers, { 'Cache-Control': 'no-store' });
      }
      return jsonRes({ error: 'Method not allowed' }, 405, cors.headers, { 'Cache-Control': 'no-store' });
    }

    if (reqUrl.pathname === '/api/article') {
      const target = (reqUrl.searchParams.get('url') || '').trim();
      try {
        validateTargetUrl(target, { requireRssAllowlist: false, env });
      } catch (ve) {
        return jsonRes({ error: ve.message }, 400, cors.headers);
      }
      try {
        const res = await safeFetchUpstream(
          target,
          {
            headers: { 'User-Agent': CHROME_UA, 'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8' },
            cf: { cacheTtl: 600, cacheEverything: true },
          },
          { maxBytes: MAX_ARTICLE_BYTES, requireRssAllowlist: false, env },
        );
        if (!res.ok) return jsonRes({ error: 'Không tải được nội dung bài viết' }, 502, cors.headers);
        const html = new TextDecoder('utf-8', { fatal: false }).decode(res.bytes);
        const cleaned = extractArticleText(html, 6500);
        return jsonRes({ ok: true, text: cleaned }, 200, cors.headers);
      } catch (e) {
        logError('/api/article', e);
        return jsonRes({ error: 'Không tải được nội dung bài viết' }, 502, cors.headers);
      }
    }

    if (reqUrl.pathname === '/api/rss') {
      const target = (reqUrl.searchParams.get('url') || '').trim();
      try {
        validateTargetUrl(target, { requireRssAllowlist: true, env });
      } catch (ve) {
        return jsonRes({ error: ve.message }, 400, cors.headers);
      }
      try {
        const res = await safeFetchUpstream(
          target,
          {
            headers: {
              'User-Agent': CHROME_UA,
              Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.5',
              'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
            },
            cf: { cacheTtl: 300, cacheEverything: true },
          },
          { maxBytes: MAX_RSS_BYTES, requireRssAllowlist: true, env },
        );
        if (!res.ok) return jsonRes({ error: 'Nguồn RSS trả lỗi' }, 502, cors.headers);
        if (!looksLikeFeedXml(res.bytes)) {
          return jsonRes({ error: 'Nội dung trả về không phải RSS/XML hợp lệ' }, 415, cors.headers);
        }
        return new Response(res.bytes, {
          status: 200,
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Content-Security-Policy': "default-src 'none'; sandbox",
            'Cache-Control': 'public, max-age=300',
            ...cors.headers,
          },
        });
      } catch (e) {
        logError('/api/rss', e);
        return jsonRes({ error: 'Không tải được nguồn RSS' }, 502, cors.headers);
      }
    }

    if (reqUrl.pathname === '/api/translate') {
      const q = (reqUrl.searchParams.get('q') || '').trim();
      if (!q || q.length > MAX_TRANSLATE_LEN) {
        return jsonRes({ error: 'Nội dung q trống hoặc vượt giới hạn' }, 400, cors.headers);
      }
      const tUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=${encodeURIComponent(q)}`;
      try {
        const res = await fetch(tUrl, { headers: { 'User-Agent': CHROME_UA } });
        if (!res.ok) return jsonRes({ error: 'Không dịch được nội dung' }, 502, cors.headers);
        const bytes = await readStreamLimited(res.body, MAX_TRANSLATE_BYTES);
        return new Response(bytes, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Security-Policy': "default-src 'none'",
            'Cache-Control': 'public, max-age=86400',
            ...cors.headers,
          },
        });
      } catch (e) {
        logError('/api/translate', e);
        return jsonRes({ error: 'Không dịch được nội dung' }, 502, cors.headers);
      }
    }

    if (reqUrl.pathname === '/api/tts') {
      const text = (reqUrl.searchParams.get('text') || '').trim();
      const voice = (reqUrl.searchParams.get('voice') || 'edge:vi-VN-HoaiMyNeural').trim();
      const rate = Number(reqUrl.searchParams.get('rate') || '1.0') || 1.0;
      if (!ALLOWED_VOICE_IDS.has(voice)) {
        return jsonRes({ error: 'Giọng đọc không hợp lệ' }, 400, cors.headers);
      }
      if (!text || text.length > MAX_TTS_TEXT_LEN) {
        return jsonRes({ error: 'Nội dung text trống hoặc vượt giới hạn' }, 400, cors.headers);
      }
      try {
        let mp3;
        let ttsSource = 'google';
        if (voice.startsWith('edge:')) {
          const vname = voice.slice(5);
          try {
            mp3 = await synthEdgeNeural(text, vname, rate);
            ttsSource = `edge:${vname}`;
          } catch (edgeErr) {
            logError('/api/tts:edge-fallback', edgeErr);
            mp3 = await synthGoogleTTS(text);
            ttsSource = 'google-fallback';
          }
        } else {
          mp3 = await synthGoogleTTS(text);
        }
        return new Response(mp3, {
          status: 200,
          headers: {
            'Content-Type': 'audio/mpeg',
            'Content-Security-Policy': "default-src 'none'",
            'Cache-Control': 'public, max-age=3600',
            'X-TTS-Source': ttsSource,
            ...cors.headers,
          },
        });
      } catch (e) {
        logError('/api/tts', e);
        return jsonRes({ error: 'Không tạo được âm thanh TTS' }, 502, cors.headers);
      }
    }

    return jsonRes(
      { ok: true, service: 'Mechatronics Morning Hub Worker v3 (Hardened)', voices: CLOUD_VOICES.length },
      200,
      cors.headers,
    );
  },
};
