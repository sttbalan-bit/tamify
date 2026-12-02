/* Tamify service worker — makes the web app installable and usable offline.
 *
 * - App shell + hashed build assets: cache-first (hashed names never change).
 * - index.html / navigations: network-first, falling back to the cached shell.
 * - Google Fonts, OCR language data (tessdata CDN): stale-while-revalidate.
 * - /api/* is never cached (the client already falls back to on-device engines).
 */
const VERSION = 'tamify-v3';
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;

const SHELL = ['./', './index.html', './manifest.json', './icon.svg', './tamify-logo.svg', './pdf.worker.min.mjs'];

const OCR_ENGINE = ['./tesseract/worker.min.js', './tesseract/tesseract-core-simd-lstm.wasm.js', './tesseract/tesseract-core-lstm.wasm.js'];

const RUNTIME_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'tessdata.projectnaptha.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then(async (cache) => {
        await cache.addAll(SHELL);
        // Build assets (hashed JS/CSS chunks) + self-hosted OCR engine
        try {
          const res = await fetch('./precache-manifest.json', { cache: 'no-store' });
          if (res.ok) {
            const files = await res.json();
            await cache.addAll(files);
          }
        } catch (err) {
          console.warn('[sw] precache manifest unavailable', err);
        }
        await Promise.all(
          OCR_ENGINE.map((f) => cache.add(f).catch(() => undefined))
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(RUNTIME_CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirstNavigation(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put('./index.html', response.clone());
    }
    return response;
  } catch {
    return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/')) return;
    if (request.mode === 'navigate') {
      event.respondWith(networkFirstNavigation(request));
      return;
    }
    event.respondWith(cacheFirst(request));
    return;
  }

  if (RUNTIME_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
