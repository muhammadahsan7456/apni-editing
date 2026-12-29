// Vite replaces these values with the assets and revision from this exact build.
const prefix = 'apni-shell-';
const cacheName = prefix + '__REVISION__';
const assets = new Set(__ASSETS__);
const shell = '/index.html';

self.addEventListener('install', (event) => {
  // Commit one complete release. Let existing editor tabs finish before replacing it.
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.addAll([...assets].filter((path) => !path.endsWith('.wasm'))
      .map((path) => new Request(path, { cache: 'reload' }))),
  ));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(prefix) && key !== cacheName).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function serve(path, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(path);
  if (hit) return hit;
  const response = await fetch(request);
  // Defer the large AI runtime until the first user-requested model operation.
  if (path.endsWith('.wasm') && response.ok) {
    await cache.put(path, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('range')) return;
  // Only the SPA and build assets. Never intercept APIs, media or model downloads.
  if (request.mode === 'navigate' && /^\/(?:app(?:\/.*)?|features|ai-tools|pricing|about|help|faq|contact|privacy|terms|login|register|forgot-password)?$/.test(url.pathname)) {
    event.respondWith(serve(shell, request));
  } else if (assets.has(url.pathname) && !url.search) {
    event.respondWith(serve(url.pathname, request));
  }
});
