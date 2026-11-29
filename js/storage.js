// storage.js — localStorage, cache Stale-While-Revalidate, cài đặt, Export/Import, trạng thái đồng bộ
const PREFIX = 'mmh:';
export const APP_ID = 'mechatronics-morning-hub';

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
  useGPS: true,
  radar: ['STM32', 'ESP32', 'ROS2', 'FOC', 'PID', 'PLC'],
  feeds: DEFAULT_FEEDS,
  gnewsEnabled: true,
  gnewsTerms: ['tự động hóa', 'PLC', 'bán dẫn', 'robot', 'vi điều khiển'],
  githubEnabled: true,
  githubTopics: ['esp32', 'stm32', 'ros2', 'robotics', 'embedded'],
  theme: 'dark', // dark | light | system
  geminiKey: '',
  groqKey: '', // Dự phòng siêu nhanh miễn phí từ console.groq.com (chỉ lưu cục bộ)
  aiPriority: 'groq', // 'groq' (siêu tốc < 1 giây) | 'gemini'
  workerUrl: isLocalHost ? '' : 'https://mecha-hub-api.hieuminh0945.workers.dev',
  techOnly: true, // Lọc tin tiêu dùng rác ở nguồn VN tổng hợp
  saveData4G: false, // Tiết kiệm 4G: chỉ tải mạng khi chủ động bấm nút ↻
  syncCode: '', // Mã bí mật đồng bộ 2 chiều iPhone <-> Máy tính qua Cloudflare Worker KV
  ttsRate: 0.95,
  ttsVoice: '',
};

const clone = (o) => JSON.parse(JSON.stringify(o));

export function getSettings() {
  const s = store.get('settings', {}) || {};
  const merged = { ...clone(DEFAULT_SETTINGS), ...s };
  merged.location = { ...DEFAULT_LOCATION, ...(s.location || {}) };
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

/* ---------- Sao lưu & khôi phục ---------- */
export function exportAll({ includeKey = false } = {}) {
  const data = {};
  for (const k of store.keys()) data[k] = store.get(k);
  if (data.settings && !includeKey)
    data.settings = { ...data.settings, geminiKey: '', groqKey: '' };
  return { app: APP_ID, version: 1, exportedAt: new Date().toISOString(), data };
}

export function importAll(obj) {
  if (!obj || obj.app !== APP_ID || typeof obj.data !== 'object' || obj.data === null) {
    throw new Error('Tệp không đúng định dạng sao lưu Mechatronics Morning Hub');
  }
  const cur = getSettings();
  let n = 0;
  for (const [k, v] of Object.entries(obj.data)) {
    let val = v;
    if (k === 'settings' && val) {
      val = {
        ...val,
        geminiKey: val.geminiKey || cur.geminiKey || '',
        groqKey: val.groqKey || cur.groqKey || '',
      };
    }
    if (store.set(k, val)) n++;
  }
  return n;
}

/* ---------- Đồng bộ 2 chiều qua Cloudflare Worker KV (Gộp thông minh không mất dữ liệu) ---------- */
const SYNC_ARRAY_KEYS = ['logs', 'repairs', 'pans', 'bookmarks'];

function mergeById(localArr = [], remoteArr = []) {
  const map = new Map();
  for (const item of [
    ...(Array.isArray(remoteArr) ? remoteArr : []),
    ...(Array.isArray(localArr) ? localArr : []),
  ]) {
    if (!item || typeof item !== 'object') continue;
    const id = item.id || `${item.title || item.text || item.dev || item.sym}:${item.ts || 0}`;
    const prev = map.get(id);
    const prevTs = Number(prev?.updatedAt || prev?.ts || 0);
    const curTs = Number(item.updatedAt || item.ts || 0);
    if (!prev || curTs >= prevTs) map.set(id, item);
  }
  return [...map.values()].sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0));
}

export function mergeSyncPayloads(localData = {}, remoteData = {}) {
  const merged = { ...remoteData, ...localData };
  for (const k of SYNC_ARRAY_KEYS) {
    merged[k] = mergeById(localData[k], remoteData[k]);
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
      geminiKey: lset.geminiKey || rset.geminiKey || '',
      groqKey: lset.groqKey || rset.groqKey || '',
    };
  }
  return merged;
}

export async function hashSyncCode(secret) {
  const clean = String(secret || '').trim();
  if (clean.length < 4) throw new Error('Mã đồng bộ cần tối thiểu 4 ký tự');
  const text = `mmh-sync-v1:${clean}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic 32-char hex cho môi trường không có subtle
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}${(h1 ^ h2).toString(16).padStart(8, '0')}${((h1 + h2) >>> 0).toString(16).padStart(8, '0')}`;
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
  return { app: APP_ID, version: 1, exportedAt: full.exportedAt, data: keep };
}

export async function cloudSync(mode = 'merge', secretCode = getSettings().syncCode) {
  const code = await hashSyncCode(secretCode);
  const url = syncEndpoint();

  const fetchRemote = async () => {
    const r = await fetch(`${url}?code=${encodeURIComponent(code)}`, { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j.empty ? null : j.payload;
  };

  const pushPayload = async (payload) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, payload }),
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
    importAll(remote);
    syncedAt = remote.syncedAt || Date.now();
  } else {
    const remote = await fetchRemote();
    const mergedData = remote?.data
      ? mergeSyncPayloads(localSnap.data, remote.data)
      : localSnap.data;
    const mergedSnap = {
      app: APP_ID,
      version: 1,
      exportedAt: new Date().toISOString(),
      data: mergedData,
    };
    importAll(mergedSnap);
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
