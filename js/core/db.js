// js/core/db.js — IndexedDB wrapper (MechaHubDB v1) với Transaction, Index, Quota & In-Memory Fallback (test)
export const DB_NAME = 'MechaHubDB';
export const DB_VERSION = 1;

export const STORE_SCHEMAS = {
  notes: { keyPath: 'id', indexes: ['updatedAt', 'deletedAt', 'tag', 'projectId'] },
  bookmarks: { keyPath: 'id', indexes: ['updatedAt', 'deletedAt', 'tag', 'link'] },
  projects: { keyPath: 'id', indexes: ['updatedAt', 'deletedAt', 'status'] },
  boms: { keyPath: 'id', indexes: ['updatedAt', 'deletedAt', 'projectId', 'purchaseStatus'] },
  repairs: { keyPath: 'id', indexes: ['updatedAt', 'deletedAt', 'status', 'delivered'] },
  panWiki: { keyPath: 'id', indexes: ['updatedAt', 'deletedAt', 'cat'] },
  calcHistory: { keyPath: 'id', indexes: ['updatedAt', 'deletedAt', 'calcId', 'projectId'] },
  knowledgeProgress: {
    keyPath: 'id',
    indexes: ['updatedAt', 'deletedAt', 'mastered', 'bookmarked'],
  },
  newsCache: { keyPath: 'id', indexes: ['updatedAt', 'group'] },
  attachments: { keyPath: 'id', indexes: ['updatedAt', 'deletedAt', 'entityId'] },
  syncMeta: { keyPath: 'key', indexes: [] },
  syncConflicts: { keyPath: 'id', indexes: ['createdAt', 'storeName', 'resolved'] },
};

export const STORE_NAMES = Object.keys(STORE_SCHEMAS);

export class StorageQuotaError extends Error {
  constructor(message = 'Bộ nhớ trình duyệt đã đầy — không thể lưu thêm dữ liệu') {
    super(message);
    this.name = 'StorageQuotaError';
    this.code = 'QUOTA_EXCEEDED';
  }
}

function deepClone(val) {
  if (val === undefined) return undefined;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(val);
    } catch (_) {
      /* fallback JSON */
    }
  }
  return JSON.parse(JSON.stringify(val));
}

function isQuotaError(err) {
  if (!err) return false;
  return (
    err.name === 'QuotaExceededError' ||
    err.code === 22 ||
    err.code === 1014 ||
    /quota/i.test(String(err.message || ''))
  );
}

/* ---------- In-Memory Fallback (cho Node.js Vitest hoặc trình duyệt chặn IndexedDB) ---------- */
export class MemoryDatabase {
  constructor(name = DB_NAME) {
    this.name = name;
    this.version = DB_VERSION;
    this.isMemory = true;
    this._stores = new Map();
    for (const s of STORE_NAMES) this._stores.set(s, new Map());
  }

  _getMap(storeName) {
    const m = this._stores.get(storeName);
    if (!m) throw new Error(`Store không tồn tại: ${storeName}`);
    return m;
  }

  _keyOf(storeName, record) {
    const kp = STORE_SCHEMAS[storeName]?.keyPath || 'id';
    const k = record?.[kp];
    if (k === undefined || k === null || k === '') {
      throw new Error(`Thiếu khóa chính "${kp}" trong store "${storeName}"`);
    }
    return k;
  }

  async get(storeName, key) {
    const v = this._getMap(storeName).get(key);
    return v === undefined ? null : deepClone(v);
  }

  async getAll(storeName) {
    return Array.from(this._getMap(storeName).values(), (v) => deepClone(v));
  }

  async count(storeName) {
    return this._getMap(storeName).size;
  }

  async put(storeName, record) {
    const m = this._getMap(storeName);
    const k = this._keyOf(storeName, record);
    m.set(k, deepClone(record));
    return k;
  }

  async putMany(storeName, records) {
    const m = this._getMap(storeName);
    // Atomic snapshot for rollback on validation failure
    const snapshot = new Map(m);
    try {
      for (const rec of records) {
        const k = this._keyOf(storeName, rec);
        m.set(k, deepClone(rec));
      }
      return records.length;
    } catch (err) {
      this._stores.set(storeName, snapshot);
      throw err;
    }
  }

  async delete(storeName, key) {
    this._getMap(storeName).delete(key);
  }

  async clear(storeName) {
    this._getMap(storeName).clear();
  }

  async runTransaction(storeNames, mode, fn) {
    const snapshots = new Map();
    if (mode === 'readwrite') {
      for (const s of storeNames) snapshots.set(s, new Map(this._getMap(s)));
    }
    try {
      const txApi = {
        get: (s, k) => {
          const v = this._getMap(s).get(k);
          return Promise.resolve(v === undefined ? null : deepClone(v));
        },
        getAll: (s) => Promise.resolve(Array.from(this._getMap(s).values(), (v) => deepClone(v))),
        put: (s, rec) => {
          if (mode !== 'readwrite') throw new Error('Transaction chỉ đọc');
          const k = this._keyOf(s, rec);
          this._getMap(s).set(k, deepClone(rec));
          return Promise.resolve(k);
        },
        putMany: (s, recs) => {
          if (mode !== 'readwrite') throw new Error('Transaction chỉ đọc');
          const m = this._getMap(s);
          for (const rec of recs) {
            const k = this._keyOf(s, rec);
            m.set(k, deepClone(rec));
          }
          return Promise.resolve(recs.length);
        },
        delete: (s, k) => {
          if (mode !== 'readwrite') throw new Error('Transaction chỉ đọc');
          this._getMap(s).delete(k);
          return Promise.resolve();
        },
        clear: (s) => {
          if (mode !== 'readwrite') throw new Error('Transaction chỉ đọc');
          this._getMap(s).clear();
          return Promise.resolve();
        },
      };
      return await fn(txApi);
    } catch (err) {
      if (mode === 'readwrite') {
        for (const [s, snap] of snapshots.entries()) this._stores.set(s, snap);
      }
      throw err;
    }
  }

  async getQuota() {
    let estimatedBytes = 0;
    for (const m of this._stores.values()) {
      for (const v of m.values()) estimatedBytes += JSON.stringify(v).length * 2;
    }
    return { usage: estimatedBytes, quota: 500 * 1024 * 1024, percent: 0, supported: false };
  }

  close() {
    /* noop */
  }
}

/* ---------- Browser IndexedDB Adapter ---------- */
function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Lỗi IndexedDB request'));
  });
}

export class IndexedDBAdapter {
  constructor(name = DB_NAME, version = DB_VERSION) {
    this.name = name;
    this.version = version;
    this.isMemory = false;
    this._db = null;
    this._opening = null;
  }

  async open() {
    if (this._db) return this._db;
    if (this._opening) return this._opening;
    this._opening = new Promise((resolve, reject) => {
      const req = indexedDB.open(this.name, this.version);
      req.onupgradeneeded = () => {
        const db = req.result;
        const tx = req.transaction;
        for (const [storeName, schema] of Object.entries(STORE_SCHEMAS)) {
          let os;
          if (!db.objectStoreNames.contains(storeName)) {
            os = db.createObjectStore(storeName, { keyPath: schema.keyPath });
          } else {
            os = tx.objectStore(storeName);
          }
          for (const idx of schema.indexes) {
            if (!os.indexNames.contains(idx)) {
              os.createIndex(idx, idx, { unique: false });
            }
          }
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          this._db = null;
        };
        this._db = db;
        this._opening = null;
        resolve(db);
      };
      req.onerror = () => {
        this._opening = null;
        reject(req.error || new Error('Không thể mở IndexedDB'));
      };
      req.onblocked = () => {
        this._opening = null;
        reject(new Error('IndexedDB đang bị chặn bởi tab khác'));
      };
    });
    return this._opening;
  }

  async get(storeName, key) {
    const db = await this.open();
    const tx = db.transaction(storeName, 'readonly');
    const res = await reqToPromise(tx.objectStore(storeName).get(key));
    return res === undefined ? null : res;
  }

  async getAll(storeName) {
    const db = await this.open();
    const tx = db.transaction(storeName, 'readonly');
    return (await reqToPromise(tx.objectStore(storeName).getAll())) || [];
  }

  async count(storeName) {
    const db = await this.open();
    const tx = db.transaction(storeName, 'readonly');
    return (await reqToPromise(tx.objectStore(storeName).count())) || 0;
  }

  async put(storeName, record) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      let key;
      tx.oncomplete = () => resolve(key);
      tx.onabort = () => {
        const err = tx.error;
        reject(
          isQuotaError(err) ? new StorageQuotaError() : err || new Error('Ghi dữ liệu bị hủy'),
        );
      };
      tx.onerror = () => {
        const err = tx.error;
        reject(isQuotaError(err) ? new StorageQuotaError() : err || new Error('Lỗi ghi IndexedDB'));
      };
      try {
        const req = tx.objectStore(storeName).put(record);
        req.onsuccess = () => {
          key = req.result;
        };
      } catch (err) {
        reject(isQuotaError(err) ? new StorageQuotaError() : err);
      }
    });
  }

  async putMany(storeName, records) {
    if (!records.length) return 0;
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const os = tx.objectStore(storeName);
      tx.oncomplete = () => resolve(records.length);
      tx.onabort = () => {
        const err = tx.error;
        reject(isQuotaError(err) ? new StorageQuotaError() : err || new Error('Batch ghi bị hủy'));
      };
      tx.onerror = () => {
        const err = tx.error;
        reject(
          isQuotaError(err) ? new StorageQuotaError() : err || new Error('Lỗi ghi batch IndexedDB'),
        );
      };
      try {
        for (const rec of records) os.put(rec);
      } catch (err) {
        try {
          tx.abort();
        } catch (_) {
          /* ignore */
        }
        reject(isQuotaError(err) ? new StorageQuotaError() : err);
      }
    });
  }

  async delete(storeName, key) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Lỗi xóa IndexedDB'));
      tx.objectStore(storeName).delete(key);
    });
  }

  async clear(storeName) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Lỗi xóa bảng IndexedDB'));
      tx.objectStore(storeName).clear();
    });
  }

  async runTransaction(storeNames, mode, fn) {
    const db = await this.open();
    const tx = db.transaction(storeNames, mode);
    const txDone = new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => {
        const err = tx.error;
        reject(
          isQuotaError(err) ? new StorageQuotaError() : err || new Error('Transaction bị hủy'),
        );
      };
      tx.onerror = () => {
        const err = tx.error;
        reject(isQuotaError(err) ? new StorageQuotaError() : err || new Error('Lỗi transaction'));
      };
    });
    const txApi = {
      get: (s, k) =>
        reqToPromise(tx.objectStore(s).get(k)).then((r) => (r === undefined ? null : r)),
      getAll: (s) => reqToPromise(tx.objectStore(s).getAll()).then((r) => r || []),
      put: (s, rec) => reqToPromise(tx.objectStore(s).put(rec)),
      putMany: (s, recs) => {
        const os = tx.objectStore(s);
        for (const rec of recs) os.put(rec);
        return Promise.resolve(recs.length);
      },
      delete: (s, k) => reqToPromise(tx.objectStore(s).delete(k)),
      clear: (s) => reqToPromise(tx.objectStore(s).clear()),
    };
    let result;
    try {
      result = await fn(txApi);
    } catch (err) {
      try {
        tx.abort();
      } catch (_) {
        /* ignore */
      }
      await txDone.catch(() => {});
      throw isQuotaError(err) ? new StorageQuotaError() : err;
    }
    await txDone;
    return result;
  }

  async getQuota() {
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        const usage = Number(est.usage) || 0;
        const quota = Number(est.quota) || 0;
        return {
          usage,
          quota,
          percent: quota > 0 ? +((usage / quota) * 100).toFixed(2) : 0,
          supported: true,
        };
      }
    } catch (_) {
      /* ignore */
    }
    return { usage: 0, quota: 0, percent: 0, supported: false };
  }

  close() {
    if (this._db) {
      this._db.close();
      this._db = null;
    }
  }
}

/* ---------- Singleton DB Instance ---------- */
let activeDb = null;

export function hasIndexedDB() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

export function getDB() {
  if (!activeDb) {
    activeDb = hasIndexedDB()
      ? new IndexedDBAdapter(DB_NAME, DB_VERSION)
      : new MemoryDatabase(DB_NAME);
  }
  return activeDb;
}

export function setDB(customDb) {
  activeDb = customDb;
  return activeDb;
}

export function createMemoryDB() {
  return new MemoryDatabase(DB_NAME);
}
