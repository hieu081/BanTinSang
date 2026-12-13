// js/core/secrets.js — Quản lý khóa API & syncCode tách biệt (hỗ trợ Session-only mode vs Local opt-in)

export const SECRET_KEYS = ['geminiKey', 'groqKey', 'azureSpeechKey', 'fptKey', 'syncCode'];
const MODE_KEY = 'mmh:secretStorageMode';
const SESSION_PREFIX = 'mmh:sec:';
const LOCAL_SETTINGS_KEY = 'mmh:settings';

const memorySecrets = new Map();

function safeSession() {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch (_) {
    return null;
  }
}

function safeLocal() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (_) {
    return null;
  }
}

/** 'session' (an toàn, tự xóa khi đóng tab/trình duyệt) | 'local' (nhớ trên thiết bị cá nhân) */
export function getSecretStorageMode() {
  const ls = safeLocal();
  const mode = ls?.getItem(MODE_KEY);
  return mode === 'session' ? 'session' : 'local';
}

export function setSecretStorageMode(mode) {
  const next = mode === 'session' ? 'session' : 'local';
  const ls = safeLocal();
  const ss = safeSession();

  // Thu thập giá trị hiện tại trước khi chuyển chế độ
  const current = {};
  for (const k of SECRET_KEYS) {
    current[k] = getSecret(k);
  }

  ls?.setItem(MODE_KEY, next);

  if (next === 'session') {
    // Chuyển toàn bộ khóa sang sessionStorage và xóa sạch khỏi localStorage settings
    for (const k of SECRET_KEYS) {
      if (current[k]) {
        ss?.setItem(SESSION_PREFIX + k, current[k]);
        memorySecrets.set(k, current[k]);
      } else {
        ss?.removeItem(SESSION_PREFIX + k);
        memorySecrets.delete(k);
      }
    }
    stripSecretsFromLocalSettings();
  } else {
    // Lưu về localStorage settings theo yêu cầu chủ động của người dùng (thiết bị cá nhân)
    persistSecretsToLocalSettings(current);
    for (const k of SECRET_KEYS) {
      ss?.removeItem(SESSION_PREFIX + k);
      if (current[k]) memorySecrets.set(k, current[k]);
    }
  }
  return next;
}

export function stripSecretsFromLocalSettings() {
  const ls = safeLocal();
  if (!ls) return;
  try {
    const raw = ls.getItem(LOCAL_SETTINGS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    let changed = false;
    for (const k of SECRET_KEYS) {
      if (parsed[k]) {
        parsed[k] = '';
        changed = true;
      }
    }
    if (changed) ls.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(parsed));
  } catch (_) {
    /* ignore */
  }
}

function persistSecretsToLocalSettings(secretsMap) {
  const ls = safeLocal();
  if (!ls) return;
  try {
    const raw = ls.getItem(LOCAL_SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    for (const k of SECRET_KEYS) {
      if (secretsMap[k] !== undefined) parsed[k] = String(secretsMap[k] || '');
    }
    ls.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(parsed));
  } catch (_) {
    /* ignore */
  }
}

export function getSecret(key) {
  if (!SECRET_KEYS.includes(key)) return '';
  const mode = getSecretStorageMode();
  const ss = safeSession();
  const inSession = ss?.getItem(SESSION_PREFIX + key);
  if (inSession) return inSession;
  if (memorySecrets.has(key)) return memorySecrets.get(key) || '';
  if (mode === 'session') return '';

  const ls = safeLocal();
  if (!ls) return '';
  try {
    const raw = ls.getItem(LOCAL_SETTINGS_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    return typeof parsed?.[key] === 'string' ? parsed[key] : '';
  } catch (_) {
    return '';
  }
}

export function setSecret(key, value) {
  if (!SECRET_KEYS.includes(key)) return false;
  const clean = String(value || '').trim();
  const mode = getSecretStorageMode();
  const ss = safeSession();

  if (clean) memorySecrets.set(key, clean);
  else memorySecrets.delete(key);

  if (mode === 'session') {
    if (clean) ss?.setItem(SESSION_PREFIX + key, clean);
    else ss?.removeItem(SESSION_PREFIX + key);
    stripSecretsFromLocalSettings();
  } else {
    persistSecretsToLocalSettings({ [key]: clean });
    if (clean) ss?.setItem(SESSION_PREFIX + key, clean);
    else ss?.removeItem(SESSION_PREFIX + key);
  }
  return true;
}

export function clearAllSecrets() {
  const ss = safeSession();
  for (const k of SECRET_KEYS) {
    memorySecrets.delete(k);
    ss?.removeItem(SESSION_PREFIX + k);
  }
  stripSecretsFromLocalSettings();
}

export function sanitizeObjectSecrets(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const copy = { ...obj };
  for (const k of SECRET_KEYS) {
    if (k in copy) copy[k] = '';
  }
  return copy;
}
