/**
 * Roomora service worker: makes repeat visits fast and keeps already-viewed furniture working
 * offline (a showroom visit with patchy mobile data is common).
 *
 *   pages          network first, falling back to the cached app shell when offline
 *   /assets/*      cache first (Vite file names change whenever their content does)
 *   3D models, textures, thumbnails, icons
 *                  served from cache at once and refreshed in the background
 *
 * Bump VERSION to drop every cache on the next visit.
 */
const VERSION = 'v1';
const SHELL = `roomora-shell-${VERSION}`;
const STATIC = `roomora-static-${VERSION}`;
const MEDIA = `roomora-media-${VERSION}`;
const LIMITS = { [STATIC]: 120, [MEDIA]: 150 };

const scope = new URL(self.registration.scope);
const MEDIA_DIRS = ['models/', 'textures/', 'thumbs/', 'icons/'].map((d) => scope.pathname + d);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.add(new Request(scope.href, { cache: 'reload' })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('roomora-') && ![SHELL, STATIC, MEDIA].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Keeps a cache to its size limit, oldest entries first. */
async function trim(cacheName) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - LIMITS[cacheName]; i++) await cache.delete(keys[i]);
}

function cacheable(response) {
  return response && response.ok && response.type === 'basic' && response.status === 200;
}

async function put(cacheName, request, response) {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  if (LIMITS[cacheName]) await trim(cacheName);
}

async function pageRequest(event) {
  try {
    const response = await fetch(event.request);
    // Every route is the same single-page app: keep the newest copy as the offline shell.
    if (cacheable(response) && (response.headers.get('content-type') || '').includes('text/html')) {
      event.waitUntil(put(SHELL, scope.href, response.clone()));
    }
    return response;
  } catch (err) {
    const cached = await caches.match(scope.href, { cacheName: SHELL });
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(event, cacheName) {
  const cached = await caches.match(event.request, { cacheName });
  if (cached) return cached;
  const response = await fetch(event.request);
  if (cacheable(response)) event.waitUntil(put(cacheName, event.request, response.clone()));
  return response;
}

async function staleWhileRevalidate(event, cacheName) {
  const cached = await caches.match(event.request, { cacheName });
  const network = fetch(event.request).then((response) => {
    if (cacheable(response)) return put(cacheName, event.request, response.clone()).then(() => response);
    return response;
  });
  if (cached) {
    event.waitUntil(network.catch(() => undefined));
    return cached;
  }
  return network;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(pageRequest(event));
  } else if (url.pathname.startsWith(scope.pathname + 'assets/')) {
    event.respondWith(cacheFirst(event, STATIC));
  } else if (MEDIA_DIRS.some((dir) => url.pathname.startsWith(dir))) {
    event.respondWith(staleWhileRevalidate(event, MEDIA));
  }
});
