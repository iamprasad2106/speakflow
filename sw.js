const CACHE_NAME = 'speakflow-shell-v10';

const APP_SHELL = [
  '/',
  '/index.html',
  '/styles.css?v=20261223m',
  '/js/app.js?v=20261223m',
  '/js/account.js?v=20261223m',
  '/js/avatar-convo.js?v=20261223m',
  '/js/curriculum.js?v=20261223m',
  '/js/data.js?v=20261223m',
  '/js/scoring.js?v=20261223m',
  '/js/speech.js?v=20261223m',
  '/js/storage.js?v=20261223m',
  '/js/tutor.js?v=20261223m',
  '/assets/maya/rest.jpg',
  '/assets/maya/ah.jpg',
  '/assets/maya/oh.jpg',
  '/assets/maya/ee.jpg',
  '/assets/maya/blink.jpg',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache live AI tutor API calls
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    return;
  }

  // Network-first for HTML navigation so deploys appear immediately, with offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(() => caches.match('/index.html').then((r) => r || caches.match('/')))
    );
    return;
  }

  // Stale-while-revalidate for same-origin static assets
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});
