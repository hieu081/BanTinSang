// storage.js — Facade tương thích ngược + IndexedDB + Migration + Tombstone E2EE Sync + Secrets Session-Only + Backup/Restore
import { safeHttpUrl } from './utils.js';
import { getDB } from './core/db.js';
import { getDeviceId, normalizeMetadata, repos } from './core/repositories.js';
import { migrateLegacyStorage } from './core/migration.js';
import {
  SECRET_KEYS,
  getSecret,
  setSecret,
  getSecretStorageMode,
  setSecretStorageMode,
  clearAllSecrets,
  sanitizeObjectSecrets,
} from './core/secrets.js';
import {
  MIN_SYNC_CODE_LEN as ENGINE_MIN_SYNC_LEN,
  deriveSyncKeys as engineDeriveSyncKeys,
  encryptSyncPayload as engineEncryptSyncPayload,
  decryptSyncPayload as engineDecryptSyncPayload,
  isValidEncryptedEnvelope,
  mergeRecordLists,
  mergeFullSnapshots,
  withExponentialBackoff,
  checkClockSkew,
  readDbSnapshot,
  applyMergedSnapshotToDb,
  markPendingSync,
  clearPendingSync,
  getSyncConflicts,
  resolveSyncConflict,
  gcTombstones,
} from './core/sync-engine.js';
import { createBackup, previewBackup, restoreBackup } from './core/backup.js';

export {
  getDB,
  getDeviceId,
  repos,
  migrateLegacyStorage,
  getSecret,
  setSecret,
  getSecretStorageMode,
  setSecretStorageMode,
  clearAllSecrets,
  isValidEncryptedEnvelope,
  mergeRecordLists,
  mergeFullSnapshots,
  getSyncConflicts,
  resolveSyncConflict,
  gcTombstones,
  createBackup,
  previewBackup,
  restoreBackup,
};

const PREFIX = 'mmh:';
export const APP_ID = 'mechatronics-morning-hub';
export const MECHAHUB_APP_ID = 'mechahub';
export const MIN_SYNC_CODE_LEN = ENGINE_MIN_SYNC_LEN;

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
  const now = Date.now();
  const baseMeta = normalizeMetadata(
    {
      ...item,
      id: sanitizeId(item.id, key.slice(0, 3)),
    },
    { prefix: key.slice(0, 3), now },
  );
  const meta = {
    id: baseMeta.id,
    createdAt: baseMeta.createdAt,
    updatedAt: baseMeta.updatedAt,
    deletedAt: baseMeta.deletedAt,
    revision: baseMeta.revision,
    deviceId: baseMeta.deviceId,
  };
  if (key === 'bookmarks') {
    const link = safeHttpUrl(item.link);
    if (!link) return null;
    return {
      ...meta,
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
      savedAt: Number(item.savedAt) || meta.createdAt,
      kind: item.kind === 'repo' ? 'repo' : 'rss',
    };
  }
  if (key === 'labLog' || key === 'notes') {
    const text = String(item.text || '')
      .trim()
      .slice(0, 4000);
    if (!text) return null;
    const entry = {
      ...meta,
      text,
      tag: String(item.tag || '#Ý_tưởng').slice(0, 40),
      done: Boolean(item.done),
      ts: Number(item.ts) || meta.createdAt,
    };
    const q = Number(item.qty);
    const p = Number(item.price);
    if (Number.isFinite(q) && q > 0 && q <= 1e7) entry.qty = q;
    if (Number.isFinite(p) && p >= 0 && p <= 1e12) entry.price = p;
    if (item.projectId) entry.projectId = String(item.projectId).slice(0, 128);
    return entry;
  }
  if (key === 'repairs') {
    const device = String(item.device || item.dev || '')
      .trim()
      .slice(0, 300);
    if (!device) return null;
    const price = Number(item.price);
    const warrantyM = Number(item.warrantyM);
    return {
      ...meta,
      device,
      desc: String(item.desc || '')
        .trim()
        .slice(0, 2000),
      price: Number.isFinite(price) && price >= 0 ? price : 0,
      warrantyM: Number.isFinite(warrantyM) && warrantyM >= 0 && warrantyM <= 120 ? warrantyM : 0,
      delivered: Boolean(item.delivered),
      status: String(item.status || (item.delivered ? 'delivered' : 'repairing')).slice(0, 32),
      ts: Number(item.ts) || meta.createdAt,
      deliveredAt: item.deliveredAt ? Number(item.deliveredAt) || null : null,
    };
  }
  if (key === 'panWiki') {
    const symptom = String(item.symptom || item.sym || '')
      .trim()
      .slice(0, 500);
    const fix = String(item.fix || '')
      .trim()
      .slice(0, 2000);
    if (!symptom && !fix) return null;
    return {
      ...meta,
      cat: String(item.cat || 'Khác').slice(0, 60),
      symptom,
      fix,
      ts: Number(item.ts) || meta.createdAt,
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
  // Nạp khóa bí mật theo đúng chế độ lưu (session-only hoặc local)
  for (const k of SECRET_KEYS) {
    const sec = getSecret(k);
    merged[k] = sec || (getSecretStorageMode() === 'session' ? '' : merged[k] || '');
  }
  return merged;
}

export function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  // Lưu các khóa nhạy cảm qua tầng secrets.js (hỗ trợ Session-only không ghi vào localStorage)
  for (const k of SECRET_KEYS) {
    if (k in patch) setSecret(k, patch[k]);
  }
  const toPersist =
    getSecretStorageMode() === 'session' ? sanitizeObjectSecrets(next) : next;
  store.set('settings', toPersist);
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
    (obj.app !== APP_ID && obj.app !== MECHAHUB_APP_ID) ||
    typeof obj.data !== 'object' ||
    obj.data === null ||
    Array.isArray(obj.data)
  ) {
    throw new Error('Tệp không đúng định dạng sao lưu MechaHub / Mechatronics Morning Hub');
  }
  const cur = getSettings();
  let n = 0;
  for (const [rawKey, rawVal] of Object.entries(obj.data)) {
    if (FORBIDDEN_KEYS.has(rawKey)) continue;
    // Hỗ trợ tương thích ngược tên key cũ logs/notes -> labLog, pans -> panWiki
    const k =
      rawKey === 'logs' || rawKey === 'notes'
        ? 'labLog'
        : rawKey === 'pans'
          ? 'panWiki'
          : rawKey;
    if (!ALLOWED_IMPORT_KEYS.has(k)) continue;

    let val;
    if (k === 'settings') {
      val = sanitizeSettings(rawVal, cur, { fromRemote });
    } else if (k === 'read') {
      val = Array.isArray(rawVal)
        ? rawVal
            .map((x) => String(x || '').trim())
            .filter((x) => SAFE_ID_RE.test(x))
            .slice(-1000)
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
      // Không cắt giới hạn 500 bản ghi — bảo toàn toàn bộ bản ghi hợp lệ & metadata updatedAt/deletedAt
      val = rawVal.map((item) => sanitizeArrayItem(k, item)).filter(Boolean);
    } else {
      continue;
    }

    if (store.set(k, val)) n++;
  }
  return n;
}

/* ---------- Đồng bộ 2 chiều E2EE (Tombstone + Revision + Conflict Detection + Backoff) ---------- */
const SYNC_ARRAY_KEYS = ['labLog', 'repairs', 'panWiki', 'bookmarks'];

export function mergeSyncPayloads(localData = {}, remoteData = {}, { now = Date.now() } = {}) {
  const merged = {};
  const conflicts = [];
  for (const k of SYNC_ARRAY_KEYS) {
    const legacyKey = k === 'labLog' ? 'logs' : k === 'panWiki' ? 'pans' : null;
    const altKey = k === 'labLog' ? 'notes' : null;
    const localList = Array.isArray(localData[k])
      ? localData[k]
      : altKey && Array.isArray(localData[altKey])
        ? localData[altKey]
        : legacyKey && Array.isArray(localData[legacyKey])
          ? localData[legacyKey]
          : [];
    const remoteList = Array.isArray(remoteData[k])
      ? remoteData[k]
      : altKey && Array.isArray(remoteData[altKey])
        ? remoteData[altKey]
        : legacyKey && Array.isArray(remoteData[legacyKey])
          ? remoteData[legacyKey]
          : [];
    const res = mergeRecordLists(localList, remoteList, { storeName: k, now });
    merged[k] = res.merged;
    conflicts.push(...res.conflicts);
  }
  for (const extraStore of ['projects', 'boms', 'calcHistory', 'knowledgeProgress']) {
    if (Array.isArray(localData[extraStore]) || Array.isArray(remoteData[extraStore])) {
      const res = mergeRecordLists(localData[extraStore] || [], remoteData[extraStore] || [], {
        storeName: extraStore,
        now,
      });
      merged[extraStore] = res.merged;
      conflicts.push(...res.conflicts);
    }
  }
  const readUnion = new Set([
    ...(Array.isArray(remoteData.read) ? remoteData.read : []),
    ...(Array.isArray(localData.read) ? localData.read : []),
  ]);
  merged.read = [...readUnion].slice(-1000);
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
      workerUrl: lset.workerUrl ?? '',
      geminiKey: lset.geminiKey || '',
      groqKey: lset.groqKey || '',
      azureSpeechKey: lset.azureSpeechKey || '',
      fptKey: lset.fptKey || '',
      syncCode: '',
    };
  }
  merged._conflicts = conflicts;
  return merged;
}

export const deriveSyncKeys = engineDeriveSyncKeys;

export async function hashSyncCode(secret) {
  const { authToken } = await engineDeriveSyncKeys(secret);
  return authToken;
}

export const encryptSyncPayload = engineEncryptSyncPayload;
export const decryptSyncPayload = engineDecryptSyncPayload;

function syncEndpoint() {
  const base = (getSettings().workerUrl || '').trim().replace(/\/+$/, '');
  return `${base}/api/sync`;
}

async function buildSyncSnapshot(db = getDB()) {
  const full = exportAll({ includeKey: false });
  const dbSnap = await readDbSnapshot(db);
  const keep = { ...dbSnap };
  // Đồng bộ chéo với legacy keys để giữ tương thích v1 <-> v2
  if (Array.isArray(dbSnap.notes) && dbSnap.notes.length) keep.labLog = dbSnap.notes;
  else if (full.data.labLog) keep.notes = full.data.labLog;

  for (const k of ['read', 'readStats', 'settings']) {
    if (full.data[k] !== undefined) keep[k] = full.data[k];
  }
  if (keep.settings) {
    keep.settings = {
      ...sanitizeObjectSecrets(keep.settings),
      workerUrl: '',
    };
  }
  return { app: MECHAHUB_APP_ID, version: 3, exportedAt: full.exportedAt, data: keep };
}

export async function cloudSync(mode = 'merge', secretCode = getSettings().syncCode) {
  const { authToken, encKey } = await deriveSyncKeys(secretCode);
  const url = syncEndpoint();
  const db = getDB();
  let lastClockSkewWarning = false;

  const fetchRemote = async () =>
    withExponentialBackoff(
      async () => {
        const r = await fetch(url, {
          method: 'GET',
          cache: 'no-store',
          headers: { 'X-Sync-Token': authToken },
        });
        const j = await r.json().catch(() => ({}));
        if (j.serverTime) {
          const skew = checkClockSkew(j.serverTime);
          if (skew.warning) lastClockSkewWarning = true;
        }
        if (!r.ok) {
          const err = new Error(j.error || `HTTP ${r.status}`);
          err.status = r.status;
          throw err;
        }
        if (j.empty || !j.payload) return { remote: null, revision: 0 };
        const remote = await decryptSyncPayload(j.payload, encKey);
        return { remote, revision: Number(j.revision ?? j.payload?.rev) || 1 };
      },
      { shouldRetry: (err) => !err.status || err.status >= 500 || err.status === 429 },
    );

  const pushPayload = async (snapshot, expectedRevision = null) =>
    withExponentialBackoff(
      async () => {
        const encrypted = await encryptSyncPayload(snapshot, encKey, {
          rev: (expectedRevision ?? 0) + 1,
          deviceId: getDeviceId(),
        });
        const bodyObj = { payload: encrypted };
        if (expectedRevision !== null && expectedRevision !== undefined) {
          bodyObj.expectedRevision = expectedRevision;
        }
        const r = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Sync-Token': authToken },
          body: JSON.stringify(bodyObj),
        });
        const j = await r.json().catch(() => ({}));
        if (r.status === 409) {
          const err = new Error(j.error || 'Xung đột phiên bản đồng bộ');
          err.status = 409;
          err.remoteEnvelope = j.payload || null;
          err.revision = Number(j.revision) || 0;
          throw err;
        }
        if (!r.ok) {
          const err = new Error(j.error || `HTTP ${r.status}`);
          err.status = r.status;
          throw err;
        }
        return { syncedAt: j.syncedAt || Date.now(), revision: Number(j.revision) || 1 };
      },
      { shouldRetry: (err) => !err.status || err.status >= 500 || err.status === 429 },
    );

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await markPendingSync(db);
    throw new Error('Đang ngoại tuyến — thay đổi đã được xếp hàng đồng bộ khi có mạng');
  }

  let syncedAt = Date.now();
  let finalRevision = 1;

  if (mode === 'push') {
    const localSnap = await buildSyncSnapshot(db);
    const res = await pushPayload(localSnap, null);
    syncedAt = res.syncedAt;
    finalRevision = res.revision;
  } else if (mode === 'pull') {
    const { remote, revision } = await fetchRemote();
    if (!remote?.data) throw new Error('Chưa có bản đồng bộ nào trên Cloud cho mã này');
    const normalized = mergeFullSnapshots({}, remote.data);
    await applyMergedSnapshotToDb(normalized.data, [], db);
    importAll(remote, { fromRemote: true });
    syncedAt = remote.syncedAt || Date.now();
    finalRevision = revision;
  } else {
    // Merge 2 chiều kèm tự động xử lý 409 Conflict (tối đa 3 vòng)
    for (let round = 0; round < 3; round++) {
      const localSnap = await buildSyncSnapshot(db);
      const { remote, revision } = await fetchRemote();
      const { data: mergedDbData, conflicts } = remote?.data
        ? mergeFullSnapshots(localSnap.data, remote.data)
        : { data: localSnap.data, conflicts: [] };
      const mergedSnap = {
        app: MECHAHUB_APP_ID,
        version: 3,
        exportedAt: new Date().toISOString(),
        data: mergedDbData,
      };
      await applyMergedSnapshotToDb(mergedDbData, conflicts, db);
      // Giữ đồng bộ các khóa read/readStats/settings nhẹ
      importAll(mergedSnap, { fromRemote: true });
      try {
        const res = await pushPayload(mergedSnap, revision);
        syncedAt = res.syncedAt;
        finalRevision = res.revision;
        break;
      } catch (err) {
        if (err.status === 409 && round < 2) continue;
        throw err;
      }
    }
  }

  await clearPendingSync(finalRevision, db);
  store.set('lastCloudSync', syncedAt);
  if (lastClockSkewWarning && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mechahub:clock-skew'));
  }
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
