// Fresh from the network when possible, from the last visit when offline.
const CACHE = 'pocket-pet';
const FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const ours = url.href.startsWith(self.registration.scope);
  if (e.request.method !== 'GET' || (!ours && !FONT_HOSTS.includes(url.hostname))) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      try {
        const response = await fetch(e.request);
        if (response.ok || response.type === 'opaque') cache.put(e.request, response.clone());
        return response;
      } catch {
        return (await cache.match(e.request, { ignoreSearch: true })) ?? Response.error();
      }
    }),
  );
});
