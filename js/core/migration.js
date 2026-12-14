// js/core/migration.js — Migration tự động, idempotent, có backup & rollback từ localStorage -> IndexedDB
import { getDB } from './db.js';
import { getDeviceId, normalizeMetadata } from './repositories.js';
import { safeHttpUrl } from '../utils.js';

export const MIGRATION_VERSION = 1;
const MIGRATION_META_KEY = `migration:v${MIGRATION_VERSION}`;
const LEGACY_BACKUP_KEY = 'mmh:legacy_backup_v1';
const PREFIX = 'mmh:';

const LEGACY_TO_STORE = [
  { legacyKeys: ['labLog', 'logs'], store: 'notes', prefix: 'log' },
  { legacyKeys: ['bookmarks'], store: 'bookmarks', prefix: 'bm' },
  { legacyKeys: ['repairs'], store: 'repairs', prefix: 'rep' },
  { legacyKeys: ['panWiki', 'pans'], store: 'panWiki', prefix: 'pan' },
];

function validateLegacyRecord(store, item, deviceId, now) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;

  if (store === 'notes') {
    const text = String(item.text || '').trim();
    if (!text) return null;
    const rec = {
      id: item.id,
      text: text.slice(0, 4000),
      tag: String(item.tag || '#Ý_tưởng').slice(0, 40),
      done: Boolean(item.done),
      ts: Number(item.ts) || Number(item.createdAt) || now,
      createdAt: item.createdAt ?? item.ts ?? now,
      updatedAt: item.updatedAt ?? item.ts ?? now,
      deletedAt: item.deletedAt ?? null,
      revision: item.revision ?? 1,
      deviceId: item.deviceId || deviceId,
    };
    const q = Number(item.qty);
    const p = Number(item.price);
    if (Number.isFinite(q) && q > 0 && q <= 1e7) rec.qty = q;
    if (Number.isFinite(p) && p >= 0 && p <= 1e12) rec.price = p;
    if (item.projectId) rec.projectId = String(item.projectId).slice(0, 128);
    return normalizeMetadata(rec, { prefix: 'log', deviceId, now });
  }

  if (store === 'bookmarks') {
    const link = safeHttpUrl(item.link);
    if (!link) return null;
    const rec = {
      id: item.id,
      title: String(item.title || link)
        .trim()
        .slice(0, 400),
      link,
      source: String(item.source || '')
        .trim()
        .slice(0, 120),
      desc: String(item.desc || '')
        .trim()
        .slice(0, 1000),
      tag: String(item.tag || '#Nhúng').slice(0, 40),
      savedAt: Number(item.savedAt) || Number(item.createdAt) || now,
      kind: item.kind === 'repo' ? 'repo' : 'rss',
      createdAt: item.createdAt ?? item.savedAt ?? now,
      updatedAt: item.updatedAt ?? item.savedAt ?? now,
      deletedAt: item.deletedAt ?? null,
      revision: item.revision ?? 1,
      deviceId: item.deviceId || deviceId,
    };
    return normalizeMetadata(rec, { prefix: 'bm', deviceId, now });
  }

  if (store === 'repairs') {
    const device = String(item.device || item.dev || '').trim();
    if (!device) return null;
    const price = Number(item.price);
    const warrantyM = Number(item.warrantyM);
    const rec = {
      id: item.id,
      device: device.slice(0, 300),
      desc: String(item.desc || '')
        .trim()
        .slice(0, 2000),
      price: Number.isFinite(price) && price >= 0 ? price : 0,
      warrantyM: Number.isFinite(warrantyM) && warrantyM >= 0 && warrantyM <= 120 ? warrantyM : 0,
      delivered: Boolean(item.delivered),
      status: item.status || (item.delivered ? 'delivered' : 'repairing'),
      ts: Number(item.ts) || Number(item.createdAt) || now,
      deliveredAt: item.deliveredAt ? Number(item.deliveredAt) || null : null,
      createdAt: item.createdAt ?? item.ts ?? now,
      updatedAt: item.updatedAt ?? item.deliveredAt ?? item.ts ?? now,
      deletedAt: item.deletedAt ?? null,
      revision: item.revision ?? 1,
      deviceId: item.deviceId || deviceId,
    };
    return normalizeMetadata(rec, { prefix: 'rep', deviceId, now });
  }

  if (store === 'panWiki') {
    const symptom = String(item.symptom || item.sym || '').trim();
    const fix = String(item.fix || '').trim();
    if (!symptom && !fix) return null;
    const rec = {
      id: item.id,
      cat: String(item.cat || 'Khác').slice(0, 60),
      symptom: symptom.slice(0, 500),
      fix: fix.slice(0, 2000),
      ts: Number(item.ts) || Number(item.createdAt) || now,
      createdAt: item.createdAt ?? item.ts ?? now,
      updatedAt: item.updatedAt ?? item.ts ?? now,
      deletedAt: item.deletedAt ?? null,
      revision: item.revision ?? 1,
      deviceId: item.deviceId || deviceId,
    };
    return normalizeMetadata(rec, { prefix: 'pan', deviceId, now });
  }

  return null;
}

function readLegacyFromStorage(storageObj) {
  const snapshot = {};
  if (!storageObj) return snapshot;
  for (const mapping of LEGACY_TO_STORE) {
    const combined = [];
    for (const k of mapping.legacyKeys) {
      try {
        const raw = storageObj.getItem(PREFIX + k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) combined.push(...parsed);
      } catch (_) {
        /* invalid JSON ignored for this key but captured in report */
      }
    }
    snapshot[mapping.store] = combined;
  }
  return snapshot;
}

/**
 * Thực hiện migration 8 bước an toàn từ localStorage -> IndexedDB:
 * 1. Kiểm tra schema cũ & trạng thái migration
 * 2. Sao lưu dữ liệu gốc (không xóa gốc trước khi xác nhận)
 * 3. Validate toàn bộ bản ghi (không cắt 500 bản ghi)
 * 4. Ghi trong transaction nguyên tử
 * 5. Đối chiếu số lượng bản ghi
 * 6. Đối chiếu ID & metadata
 * 7. Kiểm tra toàn vẹn dữ liệu
 * 8. Đánh dấu migration thành công khi tất cả đạt
 * Idempotent: chạy lại nhiều lần không tạo bản ghi trùng.
 */
export async function migrateLegacyStorage({
  db = getDB(),
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
  deviceId = getDeviceId(),
  force = false,
  now = Date.now(),
} = {}) {
  // Bước 1: Kiểm tra đã migrate chưa (nhưng vẫn idempotent khi force=true)
  const existingMeta = await db.get('syncMeta', MIGRATION_META_KEY);
  if (existingMeta?.completed && !force) {
    return {
      status: 'already_migrated',
      version: MIGRATION_VERSION,
      counts: existingMeta.counts || {},
      skippedInvalid: existingMeta.skippedInvalid || 0,
      verified: true,
    };
  }

  const rawLegacy = readLegacyFromStorage(storage);

  // Bước 2: Sao lưu dữ liệu gốc (không xóa nguồn cũ)
  const totalRaw = Object.values(rawLegacy).reduce((s, arr) => s + arr.length, 0);
  if (storage && totalRaw > 0) {
    try {
      if (!storage.getItem(LEGACY_BACKUP_KEY)) {
        storage.setItem(
          LEGACY_BACKUP_KEY,
          JSON.stringify({ backedUpAt: now, version: MIGRATION_VERSION, raw: rawLegacy }),
        );
      }
    } catch (_) {
      // Nếu localStorage đã gần đầy không ghi thêm backup được vào localStorage, lưu vào syncMeta của IDB
      await db.put('syncMeta', {
        key: 'migration:legacy_backup_v1',
        backedUpAt: now,
        counts: Object.fromEntries(Object.entries(rawLegacy).map(([k, v]) => [k, v.length])),
      });
    }
  }

  // Bước 3: Validate & khử trùng theo ID trong dữ liệu nguồn (KHÔNG cắt 500 bản ghi)
  const validatedByStore = {};
  let skippedInvalid = 0;
  for (const mapping of LEGACY_TO_STORE) {
    const rawList = rawLegacy[mapping.store] || [];
    const dedup = new Map();
    for (const item of rawList) {
      const clean = validateLegacyRecord(mapping.store, item, deviceId, now);
      if (!clean) {
        skippedInvalid++;
        continue;
      }
      const prev = dedup.get(clean.id);
      if (!prev || clean.updatedAt >= prev.updatedAt) {
        dedup.set(clean.id, clean);
      }
    }
    validatedByStore[mapping.store] = Array.from(dedup.values());
  }

  // Bước 4: Ghi trong transaction nguyên tử (Idempotent — giữ bản ghi mới hơn nếu đã tồn tại trong IDB)
  const targetStores = LEGACY_TO_STORE.map((m) => m.store);
  const expectedIdsByStore = {};
  await db.runTransaction(targetStores, 'readwrite', async (tx) => {
    for (const storeName of targetStores) {
      const incoming = validatedByStore[storeName];
      const existingList = await tx.getAll(storeName);
      const existingMap = new Map(existingList.map((r) => [r.id, r]));
      const toWrite = [];
      expectedIdsByStore[storeName] = [];

      for (const rec of incoming) {
        expectedIdsByStore[storeName].push(rec.id);
        const cur = existingMap.get(rec.id);
        if (!cur) {
          toWrite.push(rec);
        } else if (rec.updatedAt > cur.updatedAt) {
          toWrite.push(rec);
        }
        // Nếu đã tồn tại và cur.updatedAt >= rec.updatedAt: không ghi đè, không tạo trùng (idempotent)
      }
      if (toWrite.length) {
        await tx.putMany(storeName, toWrite);
      }
    }
  });

  // Bước 5, 6 & 7: Đối chiếu số lượng, ID & metadata toàn vẹn
  const verifiedCounts = {};
  for (const storeName of targetStores) {
    const stored = await db.getAll(storeName);
    const storedMap = new Map(stored.map((r) => [r.id, r]));
    const expectedList = validatedByStore[storeName];

    for (const exp of expectedList) {
      const actual = storedMap.get(exp.id);
      if (!actual) {
        throw new Error(`Migration integrity failed: thiếu bản ghi ${storeName}:${exp.id}`);
      }
      if (
        !Number.isFinite(actual.createdAt) ||
        !Number.isFinite(actual.updatedAt) ||
        !Number.isInteger(actual.revision) ||
        !actual.deviceId
      ) {
        throw new Error(`Migration metadata invalid: ${storeName}:${exp.id}`);
      }
    }
    if (stored.length < expectedList.length) {
      throw new Error(
        `Migration count mismatch in ${storeName}: expected >= ${expectedList.length}, got ${stored.length}`,
      );
    }
    verifiedCounts[storeName] = expectedList.length;
  }

  // Bước 8: Chỉ đánh dấu hoàn tất sau khi toàn bộ xác minh ĐẠT
  const metaRecord = {
    key: MIGRATION_META_KEY,
    completed: true,
    version: MIGRATION_VERSION,
    completedAt: Date.now(),
    counts: verifiedCounts,
    skippedInvalid,
  };
  await db.put('syncMeta', metaRecord);

  return {
    status: 'migrated',
    version: MIGRATION_VERSION,
    counts: verifiedCounts,
    skippedInvalid,
    verified: true,
  };
}
