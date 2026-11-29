// sw.js — Service Worker: Network-First chỉ cache danh sách trắng App Shell (ASSETS), fallback an toàn khi offline
const CACHE_NAME = 'mmh-shell-v27';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/theme-init.js',
  './js/app.js',
  './js/utils.js',
  './js/storage.js',
  './js/telemetry.js',
  './js/feeds.js',
  './js/tts.js',
  './js/notes.js',
  './js/settings.js',
  './js/tools.js',
  './js/data/sparks.js',
  './js/data/pinouts.js',
  './js/data/parts.js',
  './js/data/repair.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

const ASSET_PATHS = new Set(ASSETS.map((a) => new URL(a, self.location.href).pathname));

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Chỉ xử lý tài nguyên nằm trong danh sách trắng App Shell cùng origin; bỏ qua /api/* và các đường dẫn lạ
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (!ASSET_PATHS.has(url.pathname)) return;

  const cacheKey = url.pathname;
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(cacheKey, copy)));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(cacheKey);
        if (hit) return hit;
        if (req.mode === 'navigate') {
          const fallback = await caches.match('./index.html');
          if (fallback) return fallback;
        }
        return new Response('Offline', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }),
  );
});
