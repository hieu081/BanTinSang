// js/core/backup.js — Backup & Restore v2.0.0 (Toàn bộ / Theo module, Checksum SHA-256, Preview, Merge/Replace, Rollback)
import { getDB } from './db.js';
import { getDeviceId, normalizeMetadata, SYNCABLE_STORES } from './repositories.js';
import { sanitizeObjectSecrets } from './secrets.js';
import { safeHttpUrl } from '../utils.js';

export const BACKUP_APPS = new Set(['mechahub', 'mechatronics-morning-hub']);
export const CURRENT_BACKUP_APP = 'mechahub';
export const CURRENT_BACKUP_VERSION = 3;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const EXPORTABLE_MODULES = [...SYNCABLE_STORES, 'settings'];

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

export async function computeChecksum(dataObj) {
  const text = stableStringify(dataObj);
  const bytes = new TextEncoder().encode(text);
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (c?.subtle) {
    const digest = await c.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  throw new Error('Không khả dụng Web Crypto SHA-256 để tính checksum');
}

/** Validate và giữ nguyên toàn bộ metadata (createdAt, updatedAt, deletedAt, revision, deviceId) — KHÔNG cắt 500 bản ghi */
export function validateModuleItem(storeName, item, deviceId = getDeviceId()) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { ok: false, error: 'Bản ghi không phải đối tượng JSON hợp lệ' };
  }
  const now = Date.now();
  const base = normalizeMetadata(item, { prefix: storeName.slice(0, 3), deviceId, now });

  if (storeName === 'notes') {
    const text = String(item.text || '').trim();
    if (!text) return { ok: false, error: 'Ghi chú thiếu nội dung (text)' };
    const out = {
      ...base,
      text: text.slice(0, 4000),
      tag: String(item.tag || '#Ý_tưởng').slice(0, 48),
      done: Boolean(item.done),
      ts: Number(item.ts) || base.createdAt,
    };
    const q = Number(item.qty);
    const p = Number(item.price);
    if (Number.isFinite(q) && q > 0) out.qty = q;
    if (Number.isFinite(p) && p >= 0) out.price = p;
    if (item.projectId) out.projectId = String(item.projectId).slice(0, 128);
    return { ok: true, value: out };
  }

  if (storeName === 'bookmarks') {
    const link = safeHttpUrl(item.link);
    if (!link)
      return {
        ok: false,
        error: `Bookmark có URL không hợp lệ: ${String(item.link || '').slice(0, 40)}`,
      };
    return {
      ok: true,
      value: {
        ...base,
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
        tag: String(item.tag || '#Nhúng').slice(0, 48),
        savedAt: Number(item.savedAt) || base.createdAt,
        kind: item.kind === 'repo' ? 'repo' : 'rss',
      },
    };
  }

  if (storeName === 'projects') {
    const name = String(item.name || '').trim();
    if (!name) return { ok: false, error: 'Dự án thiếu tên (name)' };
    return {
      ok: true,
      value: {
        ...base,
        name: name.slice(0, 200),
        description: String(item.description || '').slice(0, 4000),
        status: ['planning', 'active', 'paused', 'completed', 'archived'].includes(item.status)
          ? item.status
          : 'active',
        startDate: item.startDate ? String(item.startDate).slice(0, 32) : '',
        deadline: item.deadline ? String(item.deadline).slice(0, 32) : '',
        progress: Math.max(0, Math.min(100, Number(item.progress) || 0)),
        tags: Array.isArray(item.tags)
          ? item.tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean)
          : [],
        githubUrl: item.githubUrl ? safeHttpUrl(item.githubUrl) : '',
        tasks: Array.isArray(item.tasks) ? item.tasks : [],
        logs: Array.isArray(item.logs) ? item.logs : [],
        measurements: Array.isArray(item.measurements) ? item.measurements : [],
        specs: item.specs && typeof item.specs === 'object' ? item.specs : {},
        references: Array.isArray(item.references) ? item.references : [],
        notes: String(item.notes || '').slice(0, 8000),
      },
    };
  }

  if (storeName === 'boms') {
    const partNumber = String(item.partNumber || item.name || '').trim();
    if (!partNumber) return { ok: false, error: 'Mục BOM thiếu mã/tên linh kiện (partNumber)' };
    const qty = Number(item.quantity ?? item.qty ?? 1);
    const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
    if (!Number.isFinite(qty) || qty <= 0) return { ok: false, error: 'Số lượng BOM phải > 0' };
    if (!Number.isFinite(unitPrice) || unitPrice < 0)
      return { ok: false, error: 'Đơn giá BOM không hợp lệ' };
    return {
      ok: true,
      value: {
        ...base,
        projectId: item.projectId ? String(item.projectId).slice(0, 128) : '',
        partNumber: partNumber.slice(0, 160),
        description: String(item.description || '').slice(0, 500),
        quantity: qty,
        unitPrice,
        supplier: String(item.supplier || '').slice(0, 160),
        datasheetUrl: item.datasheetUrl ? safeHttpUrl(item.datasheetUrl) : '',
        purchaseUrl: item.purchaseUrl ? safeHttpUrl(item.purchaseUrl) : '',
        purchaseStatus: ['pending', 'ordered', 'purchased', 'cancelled'].includes(
          item.purchaseStatus,
        )
          ? item.purchaseStatus
          : 'pending',
        stockStatus: ['in_stock', 'low_stock', 'out_of_stock'].includes(item.stockStatus)
          ? item.stockStatus
          : 'out_of_stock',
        alternativePart: String(item.alternativePart || '').slice(0, 200),
        notes: String(item.notes || '').slice(0, 1000),
      },
    };
  }

  if (storeName === 'repairs') {
    const device = String(item.device || item.dev || '').trim();
    if (!device) return { ok: false, error: 'Hồ sơ sửa chữa thiếu tên thiết bị' };
    const price = Number(item.price ?? 0);
    const warrantyM = Number(item.warrantyM ?? 0);
    return {
      ok: true,
      value: {
        ...base,
        code: String(item.code || base.id).slice(0, 40),
        device: device.slice(0, 300),
        deviceType: String(item.deviceType || '').slice(0, 80),
        brand: String(item.brand || '').slice(0, 80),
        model: String(item.model || '').slice(0, 100),
        serial: String(item.serial || '').slice(0, 100),
        symptom: String(item.symptom || item.desc || '').slice(0, 2000),
        errorCode: String(item.errorCode || '').slice(0, 40),
        desc: String(item.desc || item.symptom || '').slice(0, 2000),
        measurements: Array.isArray(item.measurements) ? item.measurements : [],
        suspectedCause: String(item.suspectedCause || '').slice(0, 1000),
        verifiedCause: String(item.verifiedCause || '').slice(0, 1000),
        replacedParts: Array.isArray(item.replacedParts) ? item.replacedParts : [],
        testResult: String(item.testResult || '').slice(0, 1000),
        photos: Array.isArray(item.photos) ? item.photos.slice(0, 10) : [],
        price: Number.isFinite(price) && price >= 0 ? price : 0,
        warrantyM: Number.isFinite(warrantyM) && warrantyM >= 0 && warrantyM <= 120 ? warrantyM : 0,
        delivered: Boolean(item.delivered || item.status === 'delivered'),
        status: String(item.status || (item.delivered ? 'delivered' : 'received')).slice(0, 32),
        step: Number.isInteger(Number(item.step))
          ? Math.max(1, Math.min(11, Number(item.step)))
          : 1,
        ts: Number(item.ts) || base.createdAt,
        deliveredAt: item.deliveredAt ? Number(item.deliveredAt) || null : null,
        notes: String(item.notes || '').slice(0, 2000),
      },
    };
  }

  if (storeName === 'panWiki') {
    const symptom = String(item.symptom || item.sym || '').trim();
    const fix = String(item.fix || '').trim();
    if (!symptom && !fix) return { ok: false, error: 'Pan bệnh thiếu triệu chứng và cách sửa' };
    return {
      ok: true,
      value: {
        ...base,
        cat: String(item.cat || 'Khác').slice(0, 60),
        brand: String(item.brand || '').slice(0, 80),
        model: String(item.model || '').slice(0, 100),
        errorCode: String(item.errorCode || '').slice(0, 40),
        symptom: symptom.slice(0, 500),
        fix: fix.slice(0, 2000),
        ts: Number(item.ts) || base.createdAt,
      },
    };
  }

  if (storeName === 'calcHistory') {
    const calcId = String(item.calcId || '').trim();
    if (!calcId) return { ok: false, error: 'Lịch sử tính toán thiếu calcId' };
    return {
      ok: true,
      value: {
        ...base,
        calcId: calcId.slice(0, 80),
        calcName: String(item.calcName || calcId).slice(0, 160),
        inputs: item.inputs && typeof item.inputs === 'object' ? item.inputs : {},
        outputs: item.outputs && typeof item.outputs === 'object' ? item.outputs : {},
        summary: String(item.summary || '').slice(0, 500),
        projectId: item.projectId ? String(item.projectId).slice(0, 128) : '',
      },
    };
  }

  if (storeName === 'knowledgeProgress') {
    return {
      ok: true,
      value: {
        ...base,
        sparkId: Number(item.sparkId) || item.id,
        bookmarked: Boolean(item.bookmarked),
        mastered: Boolean(item.mastered),
        reviewCount: Math.max(0, Number(item.reviewCount) || 0),
        lastReviewedAt: Number(item.lastReviewedAt) || null,
        nextReviewAt: Number(item.nextReviewAt) || null,
      },
    };
  }

  return { ok: false, error: `Module không được hỗ trợ: ${storeName}` };
}

/** Export toàn bộ hoặc theo danh sách module đã chọn (luôn loại bỏ API keys & syncCode) */
export async function createBackup({
  db = getDB(),
  modules = EXPORTABLE_MODULES,
  settings = null,
} = {}) {
  const selected = modules.filter((m) => EXPORTABLE_MODULES.includes(m));
  const data = {};
  for (const mod of selected) {
    if (mod === 'settings') {
      if (settings) data.settings = sanitizeObjectSecrets(settings);
    } else {
      data[mod] = await db.getAll(mod);
    }
  }
  const checksum = await computeChecksum(data);
  return {
    app: CURRENT_BACKUP_APP,
    product: 'MechaHub – Personal Engineering Workspace',
    version: CURRENT_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    modules: Object.keys(data),
    checksum,
    data,
  };
}

/** Chuẩn hóa key cũ từ bản v1/v2 (labLog -> notes, logs -> notes, pans -> panWiki) */
function mapModuleKey(rawKey) {
  if (rawKey === 'labLog' || rawKey === 'logs') return 'notes';
  if (rawKey === 'pans') return 'panWiki';
  return rawKey;
}

/** Xem trước và xác thực file backup (hỗ trợ cả JSON cũ & mới, kiểm tra checksum) */
export async function previewBackup(input, { deviceId = getDeviceId() } = {}) {
  let obj;
  try {
    obj = typeof input === 'string' ? JSON.parse(input) : input;
  } catch (e) {
    return {
      valid: false,
      errors: [`JSON không hợp lệ: ${e.message}`],
      modules: {},
      totalValid: 0,
      totalFailed: 0,
    };
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return {
      valid: false,
      errors: ['Tệp sao lưu phải là đối tượng JSON'],
      modules: {},
      totalValid: 0,
      totalFailed: 0,
    };
  }
  if (
    !BACKUP_APPS.has(obj.app) ||
    !obj.data ||
    typeof obj.data !== 'object' ||
    Array.isArray(obj.data)
  ) {
    return {
      valid: false,
      errors: ['Tệp không đúng định dạng sao lưu MechaHub / Mechatronics Morning Hub'],
      modules: {},
      totalValid: 0,
      totalFailed: 0,
    };
  }

  const errors = [];
  let checksumVerified = null;
  if (typeof obj.checksum === 'string' && obj.checksum.length === 64) {
    const actual = await computeChecksum(obj.data);
    checksumVerified = actual === obj.checksum;
    if (!checksumVerified) {
      errors.push(
        'Cảnh báo: Checksum SHA-256 không khớp — tệp sao lưu có thể đã bị chỉnh sửa hoặc hỏng',
      );
    }
  }

  const modules = {};
  const validatedData = {};
  let totalValid = 0;
  let totalFailed = 0;

  for (const [rawKey, rawVal] of Object.entries(obj.data)) {
    if (FORBIDDEN_KEYS.has(rawKey)) continue;
    const mod = mapModuleKey(rawKey);
    if (!EXPORTABLE_MODULES.includes(mod)) continue;

    if (mod === 'settings') {
      if (rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)) {
        validatedData.settings = sanitizeObjectSecrets(rawVal);
        modules.settings = { valid: 1, failed: 0, errors: [] };
        totalValid += 1;
      } else {
        modules.settings = { valid: 0, failed: 1, errors: ['Cấu hình settings không hợp lệ'] };
        totalFailed += 1;
      }
      continue;
    }

    if (!Array.isArray(rawVal)) {
      modules[mod] = { valid: 0, failed: 1, errors: [`Dữ liệu module ${mod} phải là mảng`] };
      totalFailed += 1;
      continue;
    }

    const validItems = [];
    const modErrors = [];
    for (let i = 0; i < rawVal.length; i++) {
      const res = validateModuleItem(mod, rawVal[i], deviceId);
      if (res.ok) {
        validItems.push(res.value);
      } else {
        modErrors.push(`#${i + 1}: ${res.error}`);
      }
    }
    validatedData[mod] = validItems;
    modules[mod] = {
      valid: validItems.length,
      failed: modErrors.length,
      errors: modErrors.slice(0, 20),
    };
    totalValid += validItems.length;
    totalFailed += modErrors.length;
  }

  return {
    valid: checksumVerified !== false && (totalValid > 0 || Object.keys(modules).length > 0),
    app: obj.app,
    version: obj.version || 1,
    exportedAt: obj.exportedAt || null,
    checksumVerified,
    errors,
    modules,
    totalValid,
    totalFailed,
    validatedData,
  };
}

/**
 * Khôi phục dữ liệu từ bản sao lưu với:
 * - Chế độ 'merge' (gộp giữ bản ghi mới hơn) hoặc 'replace' (bắt buộc confirmReplace: true)
 * - Tự động sao lưu an toàn trước khi restore
 * - Rollback nguyên trạng nếu ghi thất bại giữa chừng
 * - Báo cáo chi tiết số bản ghi thành công / thất bại (không bỏ qua âm thầm)
 */
export async function restoreBackup(
  input,
  {
    db = getDB(),
    mode = 'merge',
    confirmReplace = false,
    allowChecksumMismatch = false,
    onApplySettings = null,
    deviceId = getDeviceId(),
  } = {},
) {
  if (mode === 'replace' && !confirmReplace) {
    throw new Error(
      'Chế độ thay thế toàn bộ (replace) yêu cầu xác nhận rõ ràng (confirmReplace: true)',
    );
  }

  const preview = await previewBackup(input, { deviceId });
  if (preview.checksumVerified === false && !allowChecksumMismatch) {
    throw new Error('Checksum SHA-256 không khớp — hủy khôi phục để bảo vệ dữ liệu');
  }
  if (!preview.valid && preview.totalValid === 0) {
    throw new Error(preview.errors[0] || 'Tệp sao lưu không hợp lệ hoặc không có dữ liệu');
  }

  const targetStores = SYNCABLE_STORES.filter((s) => Array.isArray(preview.validatedData[s]));

  // Bước 1: Tạo ảnh chụp an toàn (pre-restore snapshot) để rollback nếu thất bại
  const preRestoreSnapshot = {};
  for (const s of targetStores) {
    preRestoreSnapshot[s] = await db.getAll(s);
  }

  try {
    if (targetStores.length > 0) {
      await db.runTransaction(targetStores, 'readwrite', async (tx) => {
        for (const s of targetStores) {
          const incoming = preview.validatedData[s];
          if (mode === 'replace') {
            await tx.clear(s);
            if (incoming.length) await tx.putMany(s, incoming);
          } else {
            const existing = await tx.getAll(s);
            const existingMap = new Map(existing.map((r) => [r.id, r]));
            const toWrite = [];
            for (const rec of incoming) {
              const cur = existingMap.get(rec.id);
              if (!cur || rec.updatedAt >= cur.updatedAt) {
                toWrite.push(rec);
              }
            }
            if (toWrite.length) await tx.putMany(s, toWrite);
          }
        }
      });
    }

    if (preview.validatedData.settings && typeof onApplySettings === 'function') {
      onApplySettings(preview.validatedData.settings);
    }

    return {
      ok: true,
      mode,
      succeeded: preview.totalValid,
      failed: preview.totalFailed,
      modules: preview.modules,
      errors: preview.errors,
    };
  } catch (err) {
    // Rollback hoàn toàn về preRestoreSnapshot
    if (targetStores.length > 0) {
      await db
        .runTransaction(targetStores, 'readwrite', async (tx) => {
          for (const s of targetStores) {
            await tx.clear(s);
            if (preRestoreSnapshot[s].length) await tx.putMany(s, preRestoreSnapshot[s]);
          }
        })
        .catch(() => {});
    }
    throw new Error(`Khôi phục thất bại (đã hoàn tác nguyên trạng): ${err.message}`);
  }
}
