// js/core/sync-engine.js — Đồng bộ E2EE AES-256-GCM với Tombstone, Conflict Detection, Clock Skew Guard & Exponential Backoff
import { getDB } from './db.js';
import { getDeviceId, normalizeMetadata, SYNCABLE_STORES } from './repositories.js';

export const MIN_SYNC_CODE_LEN = 12;
export const CLOCK_SKEW_WARN_MS = 5 * 60 * 1000; // 5 phút
export const MAX_FUTURE_SKEW_MS = 10 * 60 * 1000; // Kẹp thời gian tương lai quá 10 phút
export const TOMBSTONE_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90 ngày

function bytesToBase64(bytes) {
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  return Buffer.from(bytes).toString('base64');
}

function base64ToBytes(b64) {
  const str = String(b64 || '').trim();
  if (!str || !/^[A-Za-z0-9+/]+={0,2}$/.test(str)) {
    throw new Error('Base64 không hợp lệ');
  }
  if (typeof atob === 'function') {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(str, 'base64'));
}

function getSubtleCrypto() {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (!c || !c.subtle) {
    throw new Error('Trình duyệt cần HTTPS / Web Crypto API để đồng bộ mã hóa E2EE');
  }
  return c;
}

/** Kiểm tra nghiêm ngặt cấu trúc gói mã hóa E2EE v2 (chặn payload plaintext) */
export function isValidEncryptedEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) return false;
  if (envelope.v !== 2 || envelope.alg !== 'AES-256-GCM') return false;
  if (typeof envelope.iv !== 'string' || typeof envelope.ct !== 'string') return false;
  if (envelope.iv.length < 16 || envelope.iv.length > 32) return false;
  if (envelope.ct.length < 24 || envelope.ct.length > 10 * 1024 * 1024) return false;
  try {
    const ivBytes = base64ToBytes(envelope.iv);
    const ctBytes = base64ToBytes(envelope.ct);
    return ivBytes.byteLength === 12 && ctBytes.byteLength >= 16;
  } catch (_) {
    return false;
  }
}

/** Dẫn xuất tách biệt authToken và AES-256-GCM key bằng PBKDF2-HMAC-SHA256 (100.000 vòng) */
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

export async function encryptSyncPayload(
  snapshot,
  secretOrKey,
  { rev = 1, deviceId = getDeviceId() } = {},
) {
  const c = getSubtleCrypto();
  const encKey =
    typeof secretOrKey === 'string' ? (await deriveSyncKeys(secretOrKey)).encKey : secretOrKey;
  const iv = new Uint8Array(12);
  c.getRandomValues(iv); // Luôn sinh nonce 96-bit mới CSPRNG cho mỗi lần mã hóa
  const plainBytes = new TextEncoder().encode(JSON.stringify(snapshot));
  const cipherBuf = await c.subtle.encrypt({ name: 'AES-GCM', iv }, encKey, plainBytes);
  return {
    v: 2,
    alg: 'AES-256-GCM',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuf)),
    rev: Number.isInteger(rev) && rev >= 1 ? rev : 1,
    deviceId: String(deviceId || '').slice(0, 64),
  };
}

export async function decryptSyncPayload(envelope, secretOrKey) {
  if (!isValidEncryptedEnvelope(envelope)) {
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
    if (envelope.rev) decoded.rev = envelope.rev;
    return decoded;
  } catch (_) {
    throw new Error('Giải mã đồng bộ thất bại — dữ liệu bị thay đổi hoặc sai mã đồng bộ bí mật');
  }
}

/** Kiểm soát lệch đồng hồ (Clock Skew) */
export function checkClockSkew(serverTimeMs, localNowMs = Date.now()) {
  if (!Number.isFinite(serverTimeMs) || serverTimeMs <= 0) {
    return { skewMs: 0, warning: false };
  }
  const skewMs = localNowMs - serverTimeMs;
  return {
    skewMs,
    warning: Math.abs(skewMs) > CLOCK_SKEW_WARN_MS,
  };
}

export function clampTimestamp(ts, referenceNow = Date.now()) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return referenceNow;
  if (n > referenceNow + MAX_FUTURE_SKEW_MS) return referenceNow;
  return n;
}

/** So sánh nội dung nghiệp vụ (bỏ qua metadata sync) để phát hiện xung đột thật sự */
function contentFingerprint(rec) {
  if (!rec || typeof rec !== 'object') return '';
  const copy = {};
  const skip = new Set(['updatedAt', 'revision', 'deviceId', 'createdAt']);
  for (const k of Object.keys(rec).sort()) {
    if (!skip.has(k)) copy[k] = rec[k];
  }
  return JSON.stringify(copy);
}

/**
 * Hợp nhất xác định (Deterministic Merge) theo bản ghi có Tombstone & Conflict Detection.
 * Quy tắc:
 * 1. Mỗi bản ghi được chuẩn hóa metadata {id, createdAt, updatedAt, deletedAt, revision, deviceId}.
 * 2. Thời gian vượt quá tương lai (clock skew) được kẹp về `now`.
 * 3. Nếu cùng `id` có cả local & remote:
 *    - Nếu nội dung & trạng thái `deletedAt` giống nhau -> giữ bản có revision/updatedAt cao hơn (không xung đột).
 *    - Nếu khác nội dung và đến từ 2 thiết bị khác nhau (hoặc cùng revision khác nội dung, hoặc xóa vs sửa đồng thời):
 *      ghi nhận một đối tượng `conflict` (không âm thầm vứt bỏ), đồng thời chọn winner xác định:
 *      ưu tiên `revision` cao hơn -> nếu bằng nhau ưu tiên `updatedAt` mới hơn -> nếu bằng nhau ưu tiên tombstone (`deletedAt != null`) -> tie-break theo `deviceId` (thứ tự từ điển, hoàn toàn xác định trên mọi thiết bị).
 */
export function mergeRecordLists(
  localList = [],
  remoteList = [],
  { storeName = 'notes', now = Date.now() } = {},
) {
  const localMap = new Map();
  const remoteMap = new Map();
  for (const raw of Array.isArray(localList) ? localList : []) {
    if (!raw || typeof raw !== 'object') continue;
    const norm = normalizeMetadata(raw, { now });
    norm.updatedAt = clampTimestamp(norm.updatedAt, now);
    if (norm.deletedAt != null) norm.deletedAt = clampTimestamp(norm.deletedAt, now);
    localMap.set(norm.id, norm);
  }
  for (const raw of Array.isArray(remoteList) ? remoteList : []) {
    if (!raw || typeof raw !== 'object') continue;
    const norm = normalizeMetadata(raw, { now });
    norm.updatedAt = clampTimestamp(norm.updatedAt, now);
    if (norm.deletedAt != null) norm.deletedAt = clampTimestamp(norm.deletedAt, now);
    remoteMap.set(norm.id, norm);
  }

  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);
  const merged = [];
  const conflicts = [];

  for (const id of allIds) {
    const loc = localMap.get(id);
    const rem = remoteMap.get(id);

    if (loc && !rem) {
      merged.push(loc);
      continue;
    }
    if (!loc && rem) {
      merged.push(rem);
      continue;
    }

    // Cả hai bên đều có bản ghi cùng ID
    const sameContent = contentFingerprint(loc) === contentFingerprint(rem);
    const locRev = Number(loc.revision) || 1;
    const remRev = Number(rem.revision) || 1;
    const locUpd = Number(loc.updatedAt) || 0;
    const remUpd = Number(rem.updatedAt) || 0;

    // Xác định winner xác định (commutative & associative -> 2 thiết bị luôn hội tụ cùng 1 trạng thái)
    let winner;
    if (locRev !== remRev) {
      winner = locRev > remRev ? loc : rem;
    } else if (locUpd !== remUpd) {
      winner = locUpd > remUpd ? loc : rem;
    } else if ((loc.deletedAt != null) !== (rem.deletedAt != null)) {
      // Cùng revision & cùng timestamp: xóa thắng để tránh hồi sinh
      winner = loc.deletedAt != null ? loc : rem;
    } else {
      const cmp = String(loc.deviceId || '').localeCompare(String(rem.deviceId || ''));
      winner = cmp >= 0 ? loc : rem;
    }

    // Phát hiện xung đột thật sự: nội dung khác nhau & sửa đồng thời từ 2 thiết bị khác nhau
    const isConcurrentDivergence =
      !sameContent &&
      loc.deviceId !== rem.deviceId &&
      (locRev === remRev || Math.abs(locUpd - remUpd) < 60 * 60 * 1000);

    if (isConcurrentDivergence) {
      conflicts.push({
        id: `conf_${storeName}_${id}_${now}`,
        storeName,
        recordId: id,
        createdAt: now,
        resolved: false,
        winnerDeviceId: winner.deviceId,
        local: loc,
        remote: rem,
      });
    }

    merged.push(winner);
  }

  merged.sort(
    (a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0),
  );
  return { merged, conflicts };
}

/** Hợp nhất toàn bộ snapshot v2 (IndexedDB stores + read + readStats + settings không secret) */
export function mergeFullSnapshots(localData = {}, remoteData = {}, { now = Date.now() } = {}) {
  const merged = {};
  const allConflicts = [];

  for (const storeName of SYNCABLE_STORES) {
    // Tương thích ngược tên key v1: labLog -> notes, pans -> panWiki
    const legacyKey = storeName === 'notes' ? 'labLog' : storeName === 'panWiki' ? 'pans' : null;
    const localList = Array.isArray(localData[storeName])
      ? localData[storeName]
      : legacyKey && Array.isArray(localData[legacyKey])
        ? localData[legacyKey]
        : [];
    const remoteList = Array.isArray(remoteData[storeName])
      ? remoteData[storeName]
      : legacyKey && Array.isArray(remoteData[legacyKey])
        ? remoteData[legacyKey]
        : [];

    const { merged: list, conflicts } = mergeRecordLists(localList, remoteList, {
      storeName,
      now,
    });
    merged[storeName] = list;
    allConflicts.push(...conflicts);
  }

  // Giữ tương thích ngược read & readStats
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
      geminiKey: '',
      groqKey: '',
      azureSpeechKey: '',
      fptKey: '',
      syncCode: '',
    };
  }

  return { data: merged, conflicts: allConflicts };
}

/** Retry với Exponential Backoff + Jitter */
export async function withExponentialBackoff(
  fn,
  { maxAttempts = 3, baseDelayMs = 400, shouldRetry = () => true, sleepFn = null } = {},
) {
  const sleep = sleepFn || ((ms) => new Promise((r) => setTimeout(r, ms)));
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !shouldRetry(err, attempt)) throw err;
      const base = baseDelayMs * Math.pow(2, attempt - 1);
      const jitter = Math.floor(Math.random() * Math.max(1, Math.min(150, base * 0.35)));
      const delay = base + jitter;
      await sleep(delay);
    }
  }
  throw lastError;
}

/** Đọc snapshot tất cả dữ liệu từ IndexedDB để đồng bộ */
export async function readDbSnapshot(db = getDB()) {
  const data = {};
  for (const s of SYNCABLE_STORES) {
    data[s] = await db.getAll(s);
  }
  return data;
}

/** Ghi snapshot đã hợp nhất vào IndexedDB trong 1 transaction nguyên tử + lưu xung đột nếu có */
export async function applyMergedSnapshotToDb(mergedData, conflicts = [], db = getDB()) {
  const stores = [...SYNCABLE_STORES, 'syncConflicts'];
  await db.runTransaction(stores, 'readwrite', async (tx) => {
    for (const s of SYNCABLE_STORES) {
      if (!Array.isArray(mergedData[s])) continue;
      await tx.putMany(s, mergedData[s]);
    }
    if (conflicts.length) {
      await tx.putMany('syncConflicts', conflicts);
    }
  });
}

/** Đánh dấu có thay đổi cần đẩy khi online trở lại */
export async function markPendingSync(db = getDB()) {
  await db.put('syncMeta', { key: 'pendingPush', pending: true, updatedAt: Date.now() });
}

export async function clearPendingSync(rev, db = getDB()) {
  await db.put('syncMeta', { key: 'pendingPush', pending: false, updatedAt: Date.now() });
  if (Number.isInteger(rev) && rev >= 1) {
    await db.put('syncMeta', { key: 'remoteRevision', rev, updatedAt: Date.now() });
  }
}

export async function getSyncConflicts(db = getDB()) {
  const all = await db.getAll('syncConflicts');
  return all.filter((c) => !c.resolved);
}

export async function resolveSyncConflict(conflictId, choice = 'local', db = getDB()) {
  const conf = await db.get('syncConflicts', conflictId);
  if (!conf) return null;
  const chosen = choice === 'remote' ? conf.remote : conf.local;
  const updated = {
    ...chosen,
    updatedAt: Date.now(),
    revision: Math.max(Number(conf.local?.revision) || 1, Number(conf.remote?.revision) || 1) + 1,
    deviceId: getDeviceId(),
  };
  await db.runTransaction([conf.storeName, 'syncConflicts'], 'readwrite', async (tx) => {
    await tx.put(conf.storeName, updated);
    await tx.put('syncConflicts', { ...conf, resolved: true, resolvedAt: Date.now(), choice });
  });
  return updated;
}

/** Dọn tombstone đã cũ hơn retentionMs trên toàn bộ các store */
export async function gcTombstones(
  db = getDB(),
  retentionMs = TOMBSTONE_RETENTION_MS,
  now = Date.now(),
) {
  let totalPurged = 0;
  for (const s of SYNCABLE_STORES) {
    const all = await db.getAll(s);
    for (const rec of all) {
      if (rec.deletedAt != null && now - Number(rec.deletedAt) > retentionMs) {
        await db.delete(s, rec.id);
        totalPurged++;
      }
    }
  }
  return totalPurged;
}
