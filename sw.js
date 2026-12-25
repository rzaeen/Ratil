/* رتّل — عامل الخدمة للعمل دون إنترنت */
const CACHE = 'ratil-shell-v1';
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'assets/css/style.css',
  'assets/js/core.js',
  'assets/js/app.js',
  'assets/logo.svg',
  'assets/favicon.svg',
  'assets/fonts/amiri-400.woff2',
  'assets/fonts/amiri-700.woff2',
  'assets/fonts/plex-arabic-400.woff2',
  'assets/fonts/plex-arabic-500.woff2',
  'assets/fonts/plex-arabic-600.woff2',
  'assets/fonts/plex-arabic-700.woff2',
  'assets/fonts/plex-latin-400.woff2',
  'assets/fonts/plex-latin-600.woff2',
  'data/quran.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(ASSETS); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match(req).then(function (hit) { return hit || caches.match('./'); }).then(function (hit) {
        return hit || fetch(req).catch(function () { return caches.match('index.html'); });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      });
    })
  );
});
