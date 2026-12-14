const CACHE = 'domivka-static-v1';

self.addEventListener('install', (event) => {
  // Activate a new worker at once instead of waiting for every tab to close.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cross-origin requests (R2 photos) rely on the browser HTTP cache; they are served immutable.
  if (url.origin !== self.location.origin) return;

  // Never cache the API: quantities must be live and responses hold personal data.
  if (url.pathname.startsWith('/api/')) return;

  // Next static file names contain a content hash, so cache-first is safe.
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;

        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE);
          // A response body can be read only once, so the cache gets a clone.
          cache.put(request, response.clone());
        }
        return response;
      })(),
    );
  }
});
