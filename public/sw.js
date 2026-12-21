/* FoundyOS 1.1 service worker.
 *
 * - Precaches the built app shell (HTML, CSS, JS chunks, icons, manifest) so the
 *   whole desktop loads offline after the first visit.
 * - Never touches user data: files, notes, settings and uploads live in
 *   localStorage / IndexedDB, which service worker updates leave alone.
 * - A new version installs silently in the background and waits. The page shows
 *   an "Update ready" banner; only when the person chooses Reload does the
 *   waiting worker take over and the old caches get removed.
 */
const BUILD_ID = self.__FOUNDY_BUILD_ID__ || 'dev';
const PRECACHE = self.__FOUNDY_PRECACHE__ || ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg'];
const CACHE_PREFIX = 'foundyos-shell-';
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_ID}`;
const NAVIGATION_TIMEOUT_MS = 3500;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // addAll fails the whole install if one URL fails, so add individually.
      await Promise.all(
        PRECACHE.map(async (url) => {
          try {
            const response = await fetch(new Request(url, { cache: 'reload' }));
            if (response.ok) await cache.put(url, response);
          } catch {
            // A missing optional asset should not block installation.
          }
        }),
      );
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'GET_VERSION' && event.source) {
    event.source.postMessage({ type: 'FOUNDY_VERSION', buildId: BUILD_ID });
  }
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function handleNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  const cachedShell = (await cache.match('/index.html', { ignoreVary: true })) || (await cache.match('/', { ignoreVary: true }));
  try {
    // Prefer the network so a fresh deploy is picked up, but never keep the
    // person waiting on a flaky connection: fall back to the cached shell.
    const fresh = await withTimeout(fetch(request), NAVIGATION_TIMEOUT_MS);
    const url = new URL(request.url);
    const isAppRoute = url.origin === self.location.origin && (url.pathname === '/' || url.pathname === '/index.html');
    if (fresh.ok && isAppRoute && cachedShell) {
      // Keep the cached shell for offline use only; always return the fresh page.
      return fresh;
    }
    if (fresh.ok) return fresh;
    if (cachedShell) return cachedShell;
    return fresh;
  } catch {
    if (cachedShell) return cachedShell;
    return new Response(
      '<!doctype html><meta charset="utf-8"><title>FoundyOS is offline</title><body style="font-family:system-ui;background:#080b1c;color:#e5e7eb;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h1>FoundyOS is offline</h1><p>Reconnect once so the desktop can be cached for offline use.</p></div></body>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }
}

async function handleAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  // ignoreVary: static hosts (including `vite preview`) send `Vary: Origin` on
  // assets, while module scripts are fetched with an Origin header. Without
  // this, precached chunks would never match for dynamic imports.
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }
  event.respondWith(handleAsset(request));
});
