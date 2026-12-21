// Service worker: precaches the whole app so it opens and solves with no
// signal. Same-origin requests are cache-first; anything else (the weather
// API) goes straight to the network and is never cached.
// VERSION and ASSETS are written by tools/build-sw.py — run it after changing files.

const VERSION = '1.0.0-d8ed48c19a';
const CACHE = `moa-${VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/actions.js',
  './js/app.js',
  './js/calc.js',
  './js/data/ammo.js',
  './js/data/bullets.js',
  './js/data/lapuaDrag.js',
  './js/engine/atmosphere.js',
  './js/engine/drag.js',
  './js/engine/dragTables.js',
  './js/engine/solver.js',
  './js/engine/stability.js',
  './js/engine/units.js',
  './js/glossary.js',
  './js/sensors/declination.js',
  './js/sensors/geo.js',
  './js/sensors/orientation.js',
  './js/sensors/weather.js',
  './js/sensors/wmmCoeffs.js',
  './js/store.js',
  './js/ui/dial.js',
  './js/ui/dom.js',
  './js/ui/haptics.js',
  './js/ui/numberSheet.js',
  './js/ui/ruler.js',
  './js/ui/sheet.js',
  './js/version.js',
  './js/views/card.js',
  './js/views/learn.js',
  './js/views/rifles.js',
  './js/views/settings.js',
  './js/views/sheets.js',
  './js/views/solve.js',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // bypass the HTTP cache so an update never precaches stale files
    await cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })));
    // go in at once: an iPhone Home Screen app rarely gets the chance to hand over later
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter((k) => k.startsWith('moa-') && k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // An update (not a first install): reload open windows so the new version shows now;
    // settings, rifles and the shot are kept in storage. Not awaited: those reloads are
    // answered by this worker, which has to finish activating first.
    if (old.length) {
      self.clients.matchAll({ type: 'window' })
        .then((wins) => wins.forEach((c) => c.navigate(c.url).catch(() => {})));
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Network first, so a newly published page (and the Home Screen settings in it) is what
    // iOS sees; the cached page answers offline or when the signal is too slow.
    event.respondWith((async () => {
      try {
        const res = await Promise.race([
          fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), 1800)),
        ]);
        if (res.ok) return res;
      } catch { /* offline or slow: fall back to the cached page */ }
      const cache = await caches.open(CACHE);
      const shell = await cache.match('./index.html');
      if (shell) return shell;
      return new Response('Offline and not cached yet. Open the app once with a connection.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  })());
});
