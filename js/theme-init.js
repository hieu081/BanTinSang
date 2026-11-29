// theme-init.js — Áp theme trước khi render để tránh nháy màn hình (không cần inline script trong CSP)
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('mmh:settings') || '{}');
    var t = s && typeof s.theme === 'string' ? s.theme : 'dark';
    if (t === 'system') {
      t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    if (t !== 'light' && t !== 'dark') t = 'dark';
    document.documentElement.setAttribute('data-theme', t);
  } catch (_e) {
    /* ignore */
  }
})();
