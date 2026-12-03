const cachePrefix = 'monst-rank-planner-offline-';
const cacheName = cachePrefix + 'v6';
const scope = self.registration.scope;
const home = new URL('index.html', scope).href;
const files = [
  'index.html', 'style.css', 'manifest.webmanifest', 'favicon.svg',
  'app-icon-180.png', 'app-icon-192.png', 'app-icon-512.png',
  'app.mjs?v=calendar-record-date', 'calc.mjs', 'rank-data.mjs',
  'calendar.mjs?v=calendar-record-date', 'calendar-data.mjs', 'calendar-image.mjs',
  'overview-image.mjs?v=overview-2', 'ocr-values.mjs', 'screenshot-import.mjs',
  'tesseract.min.js', 'worker.min.js', 'jpn.traineddata.gz', 'eng.traineddata.gz',
  'tesseract-core-lstm.wasm', 'tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm', 'tesseract-core-simd-lstm.wasm.js',
];
const assets = new Set(files.map(file => new URL(file, scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assets].map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;

  const url = new URL(request.url);
  const isHome = request.mode === 'navigate' &&
    (url.pathname === new URL(scope).pathname || url.pathname === new URL(home).pathname);
  if (!isHome && !assets.has(request.url)) return;

  const key = isHome ? home : request.url;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(key, response.clone()).catch(() => {});
      return response;
    } catch {
      return await cache.match(key) ?? Response.error();
    }
  })());
});
