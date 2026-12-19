const CACHE_NAME = 'tuedufin-v6';
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/noticias.html',
  '/calculadoras.html',
  '/css/styles-v2.css',
  '/favicon.png',
  '/icon-192.png',
  '/manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Solo cachear recursos del mismo origen (no interceptar Firestore, Cloudinary, AdSense, APIs externas)
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/admin') || url.pathname === '/js/admin.js') return;

  // Estrategia Network-First con respaldo offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          return caches.match('/index.html');
        }
        return Response.error();
      })
  );
});
