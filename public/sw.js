const SHELL_CACHE = 'vistra-shell-v2';

self.addEventListener('install', (event) => {
  const scope = self.registration.scope;
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      cache
        .addAll([
          new URL('manifest.webmanifest', scope).toString(),
          new URL('icons/icon-192.png', scope).toString(),
          new URL('icons/icon-512.png', scope).toString()
        ])
        .catch(() => undefined)
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    const scopeUrl = self.registration.scope;
    event.respondWith(
      fetch(req).catch(() => caches.match(scopeUrl) || Response.error())
    );
    return;
  }

  if (url.pathname.includes('/icons/') || url.pathname.includes('/thumbnails/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return res;
        });
      })
    );
  }
});
