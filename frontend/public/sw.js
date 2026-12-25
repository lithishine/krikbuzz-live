// Service worker: lets the app open and show the last scorecard without a network.
//
// Rules, kept deliberately small so an old copy can never get stuck:
//  - Page loads (HTML):      network first, cached copy only if offline.
//  - /assets/* (hashed files): cache first. Their names change on every build.
//  - Scoreboard + match list:  network first, last good answer if offline.
//  - Everything else (login, chat, predictions, ask, WebSocket): never touched.
const CACHE = 'krikbuzz-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request, fallbackKey) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(fallbackKey || request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(fallbackKey || request);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, '/'));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (url.pathname === '/api/matches' || /^\/api\/matches\/[^/]+\/scoreboard$/.test(url.pathname)) {
    event.respondWith(networkFirst(request));
  }
});
