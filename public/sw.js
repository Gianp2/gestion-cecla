const CACHE_NAME = 'cecla-gestion-shell-v9';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/cecla-logo.webp',
  '/pwa-192.png',
  '/pwa-512.png',
  '/pwa-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('cecla-gestion-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
          try { await (await caches.open(CACHE_NAME)).put('/index.html', response.clone()); } catch {}
        }
        if (response.status < 500) return response;
        return await caches.match('/index.html') || response;
      } catch { return await caches.match('/index.html') || Response.error(); }
    })());
    return;
  }

  if (!url.pathname.startsWith('/assets/') && !APP_SHELL.includes(url.pathname)) return;
  event.respondWith((async () => {
    const immutable = url.pathname.startsWith('/assets/');
    const cached = await caches.match(request);
    if (immutable && cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && (!immutable || !response.headers.get('content-type')?.includes('text/html'))) {
        try { await (await caches.open(CACHE_NAME)).put(request, response.clone()); } catch {}
      }
      return response.ok ? response : cached || response;
    } catch { return cached || Response.error(); }
  })());
});
