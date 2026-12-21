// The launcher supplies a versioned list of Expo assets.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('ootd-shell-') && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = ['/', '/wardrobe', '/profile'].includes(url.pathname) ? '/' : url.pathname;
  if (!files.includes(path)) return;
  event.respondWith(fetch(request).catch(async () => (await caches.open(cacheName)).match(path)));
});
