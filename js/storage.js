// storage.js — localStorage, cache Stale-While-Revalidate, cài đặt, Export/Import có kiểm tra schema, Cloud Sync E2EE
import { safeHttpUrl } from './utils.js';

const PREFIX = 'mmh:';
export const APP_ID = 'mechatronics-morning-hub';
export const MIN_SYNC_CODE_LEN = 12;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_IMPORT_KEYS = new Set([
  'settings',
  'labLog',
  'repairs',
  'panWiki',
  'bookmarks',
  'read',
  'readStats',
]);
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export const store = {
  get(key, def = null) {
    try {
      const v = localStorage.getItem(PREFIX + key);
      return v === null ? def : JSON.parse(v);
    } catch (_) {
      return def;
    }
  },
  set(key, val) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(val));
      return true;
    } catch (e) {
      console.warn('[storage] Không ghi được (đầy bộ nhớ?)', key, e);
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch (_) {
      /* ignore */
    }
  },
  keys() {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
    }
    return out;
  },
};

/* ---------- Cache SWR ---------- */
export const cacheGet = (key) => store.get(`cache:${key}`, null);
export const cacheSet = (key, data) => store.set(`cache:${key}`, { ts: Date.now(), data });
export const isFresh = (entry, ttlMs) => !!entry && Date.now() - entry.ts < ttlMs;
export function clearCache() {
  store
    .keys()
    .filter((k) => k.startsWith('cache:') || k.startsWith('geo:'))
    .forEach((k) => store.remove(k));
}

/* ---------- Cài đặt ---------- */
export const DEFAULT_LOCATION = { name: 'Hưng Yên', lat: 20.94, lon: 105.97 };

export const DEFAULT_FEEDS = [
  {
    id: 'vne-sohoa',
    name: 'VnExpress Số hóa',
    url: 'https://vnexpress.net/rss/so-hoa.rss',
    group: 'vn',
    lang: 'vi',
    enabled: true,
  },
  {
    id: 'vne-khoahoc',
    name: 'VnExpress Khoa học',
    url: 'https://vnexpress.net/rss/khoa-hoc.rss',
    group: 'vn',
    lang: 'vi',
    enabled: true,
  },
  {
    id: 'tinhte',
    name: 'Tinh tế',
    url: 'https://tinhte.vn/rss',
    group: 'vn',
    lang: 'vi',
    enabled: true,
  },
  {
    id: 'hackaday',
    name: 'Hackaday',
    url: 'https://hackaday.com/feed/',
    group: 'embedded',
    lang: 'en',
    enabled: true,
  },
  {
    id: 'cnx',
    name: 'CNX Software',
    url: 'https://www.cnx-software.com/feed/',
    group: 'embedded',
    lang: 'en',
    enabled: true,
  },
  {
    id: 'ieee-robotics',
    name: 'IEEE Spectrum Robotics',
    url: 'https://spectrum.ieee.org/feeds/topic/robotics.rss',
    group: 'robotics',
    lang: 'en',
    enabled: true,
  },
  {
    id: 'arxiv-ro',
    name: 'arXiv cs.RO',
    url: 'https://rss.arxiv.org/rss/cs.RO',
    group: 'robotics',
    lang: 'en',
    enabled: true,
  },
];

const isLocalHost =
  typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/i.test(location.hostname);

export const DEFAULT_SETTINGS = {
  location: DEFAULT_LOCATION,
  useGPS: false, // Tắt mặc định để tôn trọng quyền riêng tư; chỉ bật khi người dùng chủ động chọn
  radar: ['STM32', 'ESP32', 'ROS2', 'FOC', 'PID', 'PLC'],
  feeds: DEFAULT_FEEDS,
  gnewsEnabled: true,
  gnewsTerms: ['tự động hóa', 'PLC', 'bán dẫn', 'robot', 'vi điều khiển'],
  githubEnabled: true,
  githubTopics: ['esp32', 'stm32', 'ros2', 'robotics', 'embedded'],
  theme: 'dark', // dark | light | system
  geminiKey: '',
  groqKey: '', // Dự phòng siêu nhanh miễn phí từ console.groq.com (chỉ lưu cục bộ)
  azureSpeechKey: '', // Microsoft Azure Speech F0 miễn phí 500k ký tự/tháng (chỉ lưu cục bộ)
  azureSpeechRegion: 'southeastasia', // Region gần VN nhất (~250ms)
  fptKey: '', // FPT.AI Speech v5 giọng 3 miền VN (chỉ lưu cục bộ)
  aiPriority: 'groq', // 'groq' (siêu tốc < 1 giây) | 'gemini'
  workerUrl: isLocalHost ? '' : 'https://mecha-hub-api.hieuminh0945.workers.dev',
  allowPublicProxies: false, // Không gửi nguồn RSS qua proxy công cộng bên thứ ba trừ khi bật thủ công
  techOnly: true, // Lọc tin tiêu dùng rác ở nguồn VN tổng hợp
  saveData4G: false, // Tiết kiệm 4G: chỉ tải mạng khi chủ động bấm nút ↻
  syncCode: '', // Mã bí mật đồng bộ 2 chiều E2EE (tối thiểu 12 ký tự, không export/sync ra ngoài)
  ttsRate: 0.95,
  ttsVoice: '',
};

const clone = (o) => JSON.parse(JSON.stringify(o));

export function isValidAzureRegion(raw) {
  return /^[a-z0-9-]{2,32}$/.test(
    String(raw || '')
      .trim()
      .toLowerCase(),
  );
}

export function isValidWorkerUrl(raw) {
  const s = String(raw || '')
    .trim()
    .replace(/\/+$/, '');
  if (!s) return true;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:') return true;
    if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
      return true;
    }
  } catch (_) {
    /* ignore */
  }
  return false;
}

function sanitizeId(raw, prefix = 'id') {
  const s = String(raw || '').trim();
  if (SAFE_ID_RE.test(s)) return s;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeLocation(loc) {
  const lat = Number(loc?.lat);
  const lon = Number(loc?.lon);
  const name =
    typeof loc?.name === 'string' && loc.name.trim()
      ? loc.name.trim().slice(0, 80)
      : DEFAULT_LOCATION.name;
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return { ...DEFAULT_LOCATION };
  }
  return { name, lat: +lat.toFixed(4), lon: +lon.toFixed(4) };
}

function sanitizeFeeds(feeds) {
  if (!Array.isArray(feeds)) return clone(DEFAULT_FEEDS);
  const allowedGroups = new Set(['vn', 'embedded', 'robotics']);
  const out = [];
  for (const f of feeds.slice(0, 40)) {
    if (!f || typeof f !== 'object') continue;
    const url = safeHttpUrl(f.url);
    const name = typeof f.name === 'string' ? f.name.trim().slice(0, 80) : '';
    if (!url || !name) continue;
    const group = allowedGroups.has(f.group) ? f.group : 'embedded';
    out.push({
      id: sanitizeId(f.id, 'feed'),
      name,
      url,
      group,
      lang: f.lang === 'vi' || group === 'vn' ? 'vi' : 'en',
      enabled: f.enabled !== false,
    });
  }
  return out.length ? out : clone(DEFAULT_FEEDS);
}

function sanitizeSettings(raw, cur = DEFAULT_SETTINGS, { fromRemote = false } = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const next = { ...clone(DEFAULT_SETTINGS), ...cur };
  next.location = sanitizeLocation(src.location ?? cur.location);
  if (typeof src.useGPS === 'boolean') next.useGPS = src.useGPS;
  if (Array.isArray(src.radar)) {
    next.radar = src.radar
      .map((x) =>
        String(x || '')
          .trim()
          .slice(0, 64),
      )
      .filter(Boolean)
      .slice(0, 50);
  }
  if (Array.isArray(src.feeds)) next.feeds = sanitizeFeeds(src.feeds);
  if (typeof src.gnewsEnabled === 'boolean') next.gnewsEnabled = src.gnewsEnabled;
  if (Array.isArray(src.gnewsTerms)) {
    next.gnewsTerms = src.gnewsTerms
      .map((x) =>
        String(x || '')
          .trim()
          .slice(0, 64),
      )
      .filter(Boolean)
      .slice(0, 20);
  }
  if (typeof src.githubEnabled === 'boolean') next.githubEnabled = src.githubEnabled;
  if (Array.isArray(src.githubTopics)) {
    next.githubTopics = src.githubTopics
      .map((x) =>
        String(x || '')
          .trim()
          .slice(0, 40),
      )
      .filter(Boolean)
      .slice(0, 20);
  }
  if (['dark', 'light', 'system'].includes(src.theme)) next.theme = src.theme;
  if (['groq', 'gemini'].includes(src.aiPriority)) next.aiPriority = src.aiPriority;
  if (typeof src.techOnly === 'boolean') next.techOnly = src.techOnly;
  if (typeof src.saveData4G === 'boolean') next.saveData4G = src.saveData4G;
  if (typeof src.allowPublicProxies === 'boolean') next.allowPublicProxies = src.allowPublicProxies;
  if (typeof src.ttsRate === 'number' && Number.isFinite(src.ttsRate)) next.ttsRate = src.ttsRate;
  if (typeof src.ttsVoice === 'string') next.ttsVoice = src.ttsVoice.slice(0, 100);
  if (typeof src.azureSpeechRegion === 'string' && isValidAzureRegion(src.azureSpeechRegion)) {
    next.azureSpeechRegion = src.azureSpeechRegion.trim().toLowerCase();
  }

  // Không bao giờ cho phép remote sync ghi đè workerUrl, API keys hay syncCode
  if (!fromRemote) {
    if (typeof src.workerUrl === 'string' && isValidWorkerUrl(src.workerUrl)) {
      next.workerUrl = src.workerUrl.trim().replace(/\/+$/, '');
    }
    next.geminiKey =
      typeof src.geminiKey === 'string' && src.geminiKey ? src.geminiKey : cur.geminiKey || '';
    next.groqKey = typeof src.groqKey === 'string' && src.groqKey ? src.groqKey : cur.groqKey || '';
    next.azureSpeechKey =
      typeof src.azureSpeechKey === 'string' && src.azureSpeechKey
        ? src.azureSpeechKey
        : cur.azureSpeechKey || '';
    next.fptKey = typeof src.fptKey === 'string' && src.fptKey ? src.fptKey : cur.fptKey || '';
    next.syncCode = cur.syncCode || '';
  } else {
    next.workerUrl = cur.workerUrl || '';
    next.geminiKey = cur.geminiKey || '';
    next.groqKey = cur.groqKey || '';
    next.azureSpeechKey = cur.azureSpeechKey || '';
    next.fptKey = cur.fptKey || '';
    next.syncCode = cur.syncCode || '';
  }
  return next;
}

function sanitizeArrayItem(key, item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const clean = { id: sanitizeId(item.id, key.slice(0, 3)) };
  if (key === 'bookmarks') {
    const link = safeHttpUrl(item.link);
    if (!link) return null;
    return {
      ...clean,
      title: String(item.title || '')
        .trim()
        .slice(0, 300),
      link,
      source: String(item.source || '')
        .trim()
        .slice(0, 80),
      desc: String(item.desc || '')
        .trim()
        .slice(0, 400),
      tag: String(item.tag || '#Nhúng').slice(0, 32),
      savedAt: Number(item.savedAt) || Date.now(),
      kind: item.kind === 'repo' ? 'repo' : 'rss',
    };
  }
  if (key === 'labLog') {
    const text = String(item.text || '')
      .trim()
      .slice(0, 600);
    if (!text) return null;
    const entry = {
      ...clean,
      text,
      tag: String(item.tag || '#Ý_tưởng').slice(0, 32),
      done: Boolean(item.done),
      ts: Number(item.ts) || Date.now(),
    };
    const q = Number(item.qty);
    const p = Number(item.price);
    if (Number.isFinite(q) && q > 0 && q <= 100000) entry.qty = q;
    if (Number.isFinite(p) && p >= 0 && p <= 1e10) entry.price = p;
    return entry;
  }
  if (key === 'repairs') {
    const device = String(item.device || item.dev || '')
      .trim()
      .slice(0, 200);
    if (!device) return null;
    const price = Number(item.price);
    const warrantyM = Number(item.warrantyM);
    return {
      ...clean,
      device,
      desc: String(item.desc || '')
        .trim()
        .slice(0, 600),
      price: Number.isFinite(price) && price >= 0 ? price : 0,
      warrantyM: Number.isFinite(warrantyM) && warrantyM >= 0 && warrantyM <= 60 ? warrantyM : 0,
      delivered: Boolean(item.delivered),
      ts: Number(item.ts) || Date.now(),
      deliveredAt: item.deliveredAt ? Number(item.deliveredAt) || null : null,
    };
  }
  if (key === 'panWiki') {
    const symptom = String(item.symptom || item.sym || '')
      .trim()
      .slice(0, 300);
    const fix = String(item.fix || '')
      .trim()
      .slice(0, 800);
    if (!symptom && !fix) return null;
    return {
      ...clean,
      cat: String(item.cat || 'Khác').slice(0, 40),
      symptom,
      fix,
      ts: Number(item.ts) || Date.now(),
    };
  }
  return null;
}

export function getSettings() {
  const s = store.get('settings', {}) || {};
  const merged = { ...clone(DEFAULT_SETTINGS), ...s };
  merged.location = sanitizeLocation(s.location || DEFAULT_LOCATION);
  if (!Array.isArray(merged.feeds)) merged.feeds = clone(DEFAULT_FEEDS);
  if (!Array.isArray(merged.radar)) merged.radar = clone(DEFAULT_SETTINGS.radar);
  return merged;
}

export function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  store.set('settings', next);
  window.dispatchEvent(
    new CustomEvent('settings-changed', { detail: { keys: Object.keys(patch), settings: next } }),
  );
  return next;
}

/* ---------- Sao lưu & khôi phục (có kiểm tra schema & không lộ khóa/syncCode) ---------- */
export function exportAll({ includeKey = false } = {}) {
  const data = {};
  for (const k of store.keys()) {
    if (ALLOWED_IMPORT_KEYS.has(k)) data[k] = store.get(k);
  }
  if (data.settings && !includeKey) {
    data.settings = {
      ...data.settings,
      geminiKey: '',
      groqKey: '',
      azureSpeechKey: '',
      fptKey: '',
      syncCode: '',
    };
  }
  return { app: APP_ID, version: 2, exportedAt: new Date().toISOString(), data };
}

export function importAll(obj, { fromRemote = false } = {}) {
  if (
    !obj ||
    obj.app !== APP_ID ||
    typeof obj.data !== 'object' ||
    obj.data === null ||
    Array.isArray(obj.data)
  ) {
    throw new Error('Tệp không đúng định dạng sao lưu Mechatronics Morning Hub');
  }
  const cur = getSettings();
  let n = 0;
  for (const [rawKey, rawVal] of Object.entries(obj.data)) {
    if (FORBIDDEN_KEYS.has(rawKey)) continue;
    // Hỗ trợ tương thích ngược tên key cũ logs -> labLog, pans -> panWiki
    const k = rawKey === 'logs' ? 'labLog' : rawKey === 'pans' ? 'panWiki' : rawKey;
    if (!ALLOWED_IMPORT_KEYS.has(k)) continue;

    let val;
    if (k === 'settings') {
      val = sanitizeSettings(rawVal, cur, { fromRemote });
    } else if (k === 'read') {
      val = Array.isArray(rawVal)
        ? rawVal
            .map((x) => String(x || '').trim())
            .filter((x) => SAFE_ID_RE.test(x))
            .slice(-600)
        : [];
    } else if (k === 'readStats') {
      val =
        rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)
          ? {
              day: String(rawVal.day || '').slice(0, 16),
              count: Math.max(0, Math.min(10000, Number(rawVal.count) || 0)),
              streak: Math.max(0, Math.min(10000, Number(rawVal.streak) || 0)),
            }
          : { day: '', count: 0, streak: 0 };
    } else if (Array.isArray(rawVal)) {
      val = rawVal
        .slice(0, 500)
        .map((item) => sanitizeArrayItem(k, item))
        .filter(Boolean);
    } else {
      continue;
    }

    if (store.set(k, val)) n++;
  }
  return n;
}

/* ---------- Đồng bộ 2 chiều E2EE qua Cloudflare Worker KV ---------- */
const SYNC_ARRAY_KEYS = ['labLog', 'repairs', 'panWiki', 'bookmarks'];

function mergeById(localArr = [], remoteArr = []) {
  const map = new Map();
  for (const item of [
    ...(Array.isArray(remoteArr) ? remoteArr : []),
    ...(Array.isArray(localArr) ? localArr : []),
  ]) {
    if (!item || typeof item !== 'object') continue;
    const id =
      item.id ||
      `${item.title || item.text || item.device || item.dev || item.symptom || item.sym}:${item.ts || 0}`;
    const prev = map.get(id);
    const prevTs = Number(prev?.updatedAt || prev?.ts || 0);
    const curTs = Number(item.updatedAt || item.ts || 0);
    if (!prev || curTs >= prevTs) map.set(id, item);
  }
  return [...map.values()].sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0));
}

export function mergeSyncPayloads(localData = {}, remoteData = {}) {
  const merged = {};
  for (const k of SYNC_ARRAY_KEYS) {
    const legacyKey = k === 'labLog' ? 'logs' : k === 'panWiki' ? 'pans' : null;
    const localList = Array.isArray(localData[k])
      ? localData[k]
      : legacyKey && Array.isArray(localData[legacyKey])
        ? localData[legacyKey]
        : [];
    const remoteList = Array.isArray(remoteData[k])
      ? remoteData[k]
      : legacyKey && Array.isArray(remoteData[legacyKey])
        ? remoteData[legacyKey]
        : [];
    merged[k] = mergeById(localList, remoteList);
  }
  const readUnion = new Set([
    ...(Array.isArray(remoteData.read) ? remoteData.read : []),
    ...(Array.isArray(localData.read) ? localData.read : []),
  ]);
  merged.read = [...readUnion].slice(-600);
  if (localData.readStats || remoteData.readStats) {
    const ls = localData.readStats || { day: '', count: 0, streak: 0 };
    const rs = remoteData.readStats || { day: '', count: 0, streak: 0 };
    merged.readStats =
      ls.day === rs.day
        ? {
            day: ls.day,
            count: Math.max(ls.count || 0, rs.count || 0),
            streak: Math.max(ls.streak || 0, rs.streak || 0),
          }
        : ls.day >= rs.day
          ? ls
          : rs;
  }
  if (localData.settings || remoteData.settings) {
    const lset = localData.settings || {};
    const rset = remoteData.settings || {};
    merged.settings = {
      ...rset,
      ...lset,
      // Luôn giữ khóa & workerUrl cục bộ, không ghi đè từ remote
      workerUrl: lset.workerUrl ?? '',
      geminiKey: lset.geminiKey || '',
      groqKey: lset.groqKey || '',
      azureSpeechKey: lset.azureSpeechKey || '',
      fptKey: lset.fptKey || '',
      syncCode: '',
    };
  }
  return merged;
}

function bytesToBase64(bytes) {
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  return Buffer.from(bytes).toString('base64');
}

function base64ToBytes(b64) {
  if (typeof atob === 'function') {
    const bin = atob(String(b64 || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(String(b64 || ''), 'base64'));
}

function getSubtleCrypto() {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (!c || !c.subtle) {
    throw new Error('Trình duyệt cần HTTPS / Web Crypto API để đồng bộ mã hóa E2EE');
  }
  return c;
}

/** Dẫn xuất tách biệt authToken (gửi header X-Sync-Token) và khóa AES-256-GCM bằng PBKDF2-HMAC-SHA256 */
export async function deriveSyncKeys(secret) {
  const clean = String(secret || '').trim();
  if (clean.length < MIN_SYNC_CODE_LEN) {
    throw new Error(`Mã đồng bộ cần tối thiểu ${MIN_SYNC_CODE_LEN} ký tự`);
  }
  const c = getSubtleCrypto();
  const enc = new TextEncoder();
  const baseKey = await c.subtle.importKey('raw', enc.encode(clean), 'PBKDF2', false, [
    'deriveBits',
    'deriveKey',
  ]);
  const [authBits, encKey] = await Promise.all([
    c.subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode('mmh-sync-auth-v2'), iterations: 100000, hash: 'SHA-256' },
      baseKey,
      256,
    ),
    c.subtle.deriveKey(
      { name: 'PBKDF2', salt: enc.encode('mmh-sync-enc-v2'), iterations: 100000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    ),
  ]);
  const authToken = Array.from(new Uint8Array(authBits), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  return { authToken, encKey };
}

export async function hashSyncCode(secret) {
  const { authToken } = await deriveSyncKeys(secret);
  return authToken;
}

export async function encryptSyncPayload(snapshot, secretOrKey) {
  const c = getSubtleCrypto();
  const encKey =
    typeof secretOrKey === 'string' ? (await deriveSyncKeys(secretOrKey)).encKey : secretOrKey;
  const iv = new Uint8Array(12);
  c.getRandomValues(iv);
  const plainBytes = new TextEncoder().encode(JSON.stringify(snapshot));
  const cipherBuf = await c.subtle.encrypt({ name: 'AES-GCM', iv }, encKey, plainBytes);
  return {
    v: 2,
    alg: 'AES-256-GCM',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptSyncPayload(envelope, secretOrKey) {
  if (
    !envelope ||
    envelope.v !== 2 ||
    envelope.alg !== 'AES-256-GCM' ||
    !envelope.iv ||
    !envelope.ct
  ) {
    throw new Error('Gói đồng bộ không đúng định dạng mã hóa E2EE v2');
  }
  const c = getSubtleCrypto();
  const encKey =
    typeof secretOrKey === 'string' ? (await deriveSyncKeys(secretOrKey)).encKey : secretOrKey;
  try {
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const plainBuf = await c.subtle.decrypt({ name: 'AES-GCM', iv }, encKey, ct);
    const decoded = JSON.parse(new TextDecoder().decode(plainBuf));
    if (envelope.syncedAt) decoded.syncedAt = envelope.syncedAt;
    return decoded;
  } catch (_) {
    throw new Error('Giải mã đồng bộ thất bại — kiểm tra lại mã đồng bộ bí mật');
  }
}

function syncEndpoint() {
  const base = (getSettings().workerUrl || '').trim().replace(/\/+$/, '');
  return `${base}/api/sync`;
}

function buildSyncSnapshot() {
  const full = exportAll({ includeKey: false });
  const keep = {};
  for (const k of [...SYNC_ARRAY_KEYS, 'read', 'readStats', 'settings']) {
    if (full.data[k] !== undefined) keep[k] = full.data[k];
  }
  if (keep.settings) {
    keep.settings = {
      ...keep.settings,
      workerUrl: '',
      geminiKey: '',
      groqKey: '',
      azureSpeechKey: '',
      fptKey: '',
      syncCode: '',
    };
  }
  return { app: APP_ID, version: 2, exportedAt: full.exportedAt, data: keep };
}

export async function cloudSync(mode = 'merge', secretCode = getSettings().syncCode) {
  const { authToken, encKey } = await deriveSyncKeys(secretCode);
  const url = syncEndpoint();

  const fetchRemote = async () => {
    const r = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { 'X-Sync-Token': authToken },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    if (j.empty || !j.payload) return null;
    return decryptSyncPayload(j.payload, encKey);
  };

  const pushPayload = async (snapshot) => {
    const encrypted = await encryptSyncPayload(snapshot, encKey);
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sync-Token': authToken },
      body: JSON.stringify({ payload: encrypted }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j.syncedAt || Date.now();
  };

  const localSnap = buildSyncSnapshot();
  let syncedAt = Date.now();

  if (mode === 'push') {
    syncedAt = await pushPayload(localSnap);
  } else if (mode === 'pull') {
    const remote = await fetchRemote();
    if (!remote?.data) throw new Error('Chưa có bản đồng bộ nào trên Cloud cho mã này');
    importAll(remote, { fromRemote: true });
    syncedAt = remote.syncedAt || Date.now();
  } else {
    const remote = await fetchRemote();
    const mergedData = remote?.data
      ? mergeSyncPayloads(localSnap.data, remote.data)
      : localSnap.data;
    const mergedSnap = {
      app: APP_ID,
      version: 2,
      exportedAt: new Date().toISOString(),
      data: mergedData,
    };
    importAll(mergedSnap, { fromRemote: true });
    syncedAt = await pushPayload(mergedSnap);
  }

  store.set('lastCloudSync', syncedAt);
  return syncedAt;
}

/* ---------- Trạng thái đồng bộ (đèn LED) ---------- */
const pending = new Set();
const failed = new Set();
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(sync.state()));

export const sync = {
  begin(name) {
    pending.add(name);
    emit();
  },
  end(name, ok = true) {
    pending.delete(name);
    if (ok) failed.delete(name);
    else failed.add(name);
    emit();
  },
  /** 'sync' (vàng nhấp nháy) | 'offline' (đỏ) | 'ok' (xanh) | 'idle' */
  state() {
    if (pending.size) return 'sync';
    if (!navigator.onLine || failed.size) return 'offline';
    return 'ok';
  },
  failedList: () => [...failed],
  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  ping: emit,
};
