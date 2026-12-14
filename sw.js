// sw.js — Service Worker MechaHub v2.0.0: Cache versioning, safe update lifecycle (không reload đột ngột), recovery
const CACHE_NAME = 'mechahub-shell-v2.0.0';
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
  './js/core/db.js',
  './js/core/repositories.js',
  './js/core/migration.js',
  './js/core/sync-engine.js',
  './js/core/backup.js',
  './js/core/secrets.js',
  './js/core/search.js',
  './js/calculators/registry.js',
  './js/calculators/electronics.js',
  './js/calculators/motion.js',
  './js/calculators/robotics.js',
  './js/calculators/plc.js',
  './js/calculators/motor.js',
  './js/calculators/measurement.js',
  './js/calculators/cnc.js',
  './js/calculators/embedded.js',
  './js/modules/dashboard.js',
  './js/modules/tools-pro.js',
  './js/modules/projects.js',
  './js/modules/repair-studio.js',
  './js/modules/knowledge.js',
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
    caches.open(CACHE_NAME).then(async (cache) => {
      // Tải theo từng lô 6 tài nguyên để không làm quá tải kết nối trên máy chủ cục bộ/mạng yếu
      for (let i = 0; i < ASSETS.length; i += 6) {
        await Promise.allSettled(ASSETS.slice(i, i + 6).map((url) => cache.add(url)));
      }
    }),
  );
  // Không tự skipWaiting() khi đã có phiên bản cũ đang chạy -> chờ người dùng xác nhận qua banner cập nhật an toàn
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

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (msg.type === 'CLEAR_CACHE') {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Chỉ xử lý tài nguyên nằm trong danh sách trắng App Shell hoặc module JS/CSS cùng origin; bỏ qua /api/*
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  const isModuleAsset =
    ASSET_PATHS.has(url.pathname) ||
    url.pathname.startsWith('/js/calculators/') ||
    url.pathname.startsWith('/js/modules/');
  if (!isModuleAsset) return;

  const cacheKey = url.pathname;
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          event.waitUntil(
            caches
              .open(CACHE_NAME)
              .then((c) => c.put(cacheKey, copy))
              .catch(() => {}),
          );
        }
        return res;
      })
      .catch(async () => {
        try {
          const hit = await caches.match(cacheKey);
          if (hit) return hit;
          if (req.mode === 'navigate') {
            const fallback = await caches.match('./index.html');
            if (fallback) return fallback;
          }
        } catch (_) {
          // Recovery khi cache lỗi
          await caches.delete(CACHE_NAME).catch(() => {});
        }
        return new Response(
          'MechaHub đang ở chế độ ngoại tuyến. Tài nguyên này chưa có trong bộ nhớ đệm.',
          {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          },
        );
      }),
  );
});
