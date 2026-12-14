// js/core/repositories.js — Repository Layer với metadata đồng bộ thống nhất, Tombstone & Revision
import { getDB } from './db.js';

export const SYNCABLE_STORES = [
  'notes',
  'bookmarks',
  'projects',
  'boms',
  'repairs',
  'panWiki',
  'calcHistory',
  'knowledgeProgress',
];

const DEVICE_ID_KEY = 'mmh:deviceId';
let cachedDeviceId = null;

function randomHex(nBytes = 8) {
  const bytes = new Uint8Array(nBytes);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < nBytes; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getDeviceId() {
  if (cachedDeviceId) return cachedDeviceId;
  try {
    if (typeof localStorage !== 'undefined') {
      const existing = localStorage.getItem(DEVICE_ID_KEY);
      if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
        cachedDeviceId = existing;
        return cachedDeviceId;
      }
      const fresh = `dev_${randomHex(8)}`;
      localStorage.setItem(DEVICE_ID_KEY, fresh);
      cachedDeviceId = fresh;
      return cachedDeviceId;
    }
  } catch (_) {
    /* ignore */
  }
  cachedDeviceId = `dev_${randomHex(8)}`;
  return cachedDeviceId;
}

export function generateId(prefix = 'rec') {
  return `${prefix}_${Date.now().toString(36)}_${randomHex(4)}`;
}

/** Chuẩn hóa metadata đồng bộ thống nhất cho mọi bản ghi nghiệp vụ */
export function normalizeMetadata(
  record,
  { prefix = 'rec', deviceId = getDeviceId(), now = Date.now() } = {},
) {
  const createdAt =
    Number.isFinite(Number(record?.createdAt)) && Number(record.createdAt) > 0
      ? Number(record.createdAt)
      : Number.isFinite(Number(record?.ts)) && Number(record.ts) > 0
        ? Number(record.ts)
        : Number.isFinite(Number(record?.savedAt)) && Number(record.savedAt) > 0
          ? Number(record.savedAt)
          : now;
  const updatedAt =
    Number.isFinite(Number(record?.updatedAt)) && Number(record.updatedAt) > 0
      ? Math.max(createdAt, Number(record.updatedAt))
      : createdAt;
  const deletedAt =
    record?.deletedAt === null || record?.deletedAt === undefined
      ? null
      : Number.isFinite(Number(record.deletedAt)) && Number(record.deletedAt) > 0
        ? Number(record.deletedAt)
        : null;
  const revision =
    Number.isInteger(Number(record?.revision)) && Number(record.revision) >= 1
      ? Number(record.revision)
      : 1;
  const devId =
    typeof record?.deviceId === 'string' && record.deviceId.trim()
      ? record.deviceId.trim().slice(0, 64)
      : deviceId;
  const id =
    typeof record?.id === 'string' && record.id.trim()
      ? record.id.trim().slice(0, 128)
      : generateId(prefix);

  return {
    ...record,
    id,
    createdAt,
    updatedAt,
    deletedAt,
    revision,
    deviceId: devId,
  };
}

export class BaseRepository {
  constructor(storeName, { prefix = storeName.slice(0, 3), dbProvider = getDB } = {}) {
    this.storeName = storeName;
    this.prefix = prefix;
    this._dbProvider = dbProvider;
  }

  get db() {
    return this._dbProvider();
  }

  async getById(id, { includeDeleted = false } = {}) {
    const rec = await this.db.get(this.storeName, id);
    if (!rec) return null;
    if (!includeDeleted && rec.deletedAt != null) return null;
    return rec;
  }

  async list({ includeDeleted = false, sortBy = 'updatedAt', desc = true } = {}) {
    const all = await this.db.getAll(this.storeName);
    const filtered = includeDeleted ? all : all.filter((r) => r.deletedAt == null);
    if (sortBy) {
      filtered.sort((a, b) => {
        const av = Number(a[sortBy] || a.createdAt || 0);
        const bv = Number(b[sortBy] || b.createdAt || 0);
        return desc ? bv - av : av - bv;
      });
    }
    return filtered;
  }

  async count({ includeDeleted = false } = {}) {
    if (includeDeleted) return this.db.count(this.storeName);
    const all = await this.db.getAll(this.storeName);
    return all.filter((r) => r.deletedAt == null).length;
  }

  async create(data, { now = Date.now(), deviceId = getDeviceId() } = {}) {
    const record = normalizeMetadata(
      {
        ...data,
        id: data?.id || generateId(this.prefix),
        createdAt: data?.createdAt || data?.ts || now,
        updatedAt: now,
        deletedAt: null,
        revision: 1,
        deviceId,
      },
      { prefix: this.prefix, deviceId, now },
    );
    await this.db.put(this.storeName, record);
    this._emitChange('create', record);
    return record;
  }

  async update(id, patch, { now = Date.now(), deviceId = getDeviceId() } = {}) {
    const existing = await this.db.get(this.storeName, id);
    if (!existing) throw new Error(`Không tìm thấy bản ghi ${this.storeName}:${id}`);
    const next = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt || existing.ts || now,
      updatedAt: Math.max(now, Number(existing.updatedAt || 0) + 1),
      deletedAt: patch.deletedAt !== undefined ? patch.deletedAt : (existing.deletedAt ?? null),
      revision: (Number(existing.revision) || 1) + 1,
      deviceId,
    };
    await this.db.put(this.storeName, next);
    this._emitChange('update', next);
    return next;
  }

  /** Soft-delete tạo Tombstone để đồng bộ không làm hồi sinh dữ liệu đã xóa */
  async softDelete(id, { now = Date.now(), deviceId = getDeviceId() } = {}) {
    const existing = await this.db.get(this.storeName, id);
    if (!existing) return null;
    if (existing.deletedAt != null) return existing;
    const ts = Math.max(now, Number(existing.updatedAt || 0) + 1);
    const tombstone = {
      ...existing,
      deletedAt: ts,
      updatedAt: ts,
      revision: (Number(existing.revision) || 1) + 1,
      deviceId,
    };
    await this.db.put(this.storeName, tombstone);
    this._emitChange('delete', tombstone);
    return tombstone;
  }

  async putRaw(record) {
    const normalized = normalizeMetadata(record, { prefix: this.prefix });
    await this.db.put(this.storeName, normalized);
    return normalized;
  }

  async putManyRaw(records) {
    const normalized = records.map((r) => normalizeMetadata(r, { prefix: this.prefix }));
    await this.db.putMany(this.storeName, normalized);
    return normalized.length;
  }

  /** Dọn tombstone quá hạn (mặc định > 90 ngày sau khi đã đồng bộ) */
  async purgeOldTombstones(maxAgeMs = 90 * 24 * 60 * 60 * 1000, now = Date.now()) {
    const all = await this.db.getAll(this.storeName);
    let purged = 0;
    for (const r of all) {
      if (r.deletedAt != null && now - Number(r.deletedAt) > maxAgeMs) {
        await this.db.delete(this.storeName, r.id);
        purged++;
      }
    }
    return purged;
  }

  _emitChange(action, record) {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('mechahub:data-changed', {
          detail: { store: this.storeName, action, id: record?.id },
        }),
      );
    }
  }
}

export function createRepositories(dbProvider = getDB) {
  return {
    notes: new BaseRepository('notes', { prefix: 'log', dbProvider }),
    bookmarks: new BaseRepository('bookmarks', { prefix: 'bm', dbProvider }),
    projects: new BaseRepository('projects', { prefix: 'prj', dbProvider }),
    boms: new BaseRepository('boms', { prefix: 'bom', dbProvider }),
    repairs: new BaseRepository('repairs', { prefix: 'rep', dbProvider }),
    panWiki: new BaseRepository('panWiki', { prefix: 'pan', dbProvider }),
    calcHistory: new BaseRepository('calcHistory', { prefix: 'clc', dbProvider }),
    knowledgeProgress: new BaseRepository('knowledgeProgress', { prefix: 'knw', dbProvider }),
    attachments: new BaseRepository('attachments', { prefix: 'att', dbProvider }),
  };
}

export const repos = createRepositories();
