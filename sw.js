/**
 * KisanMitra Service Worker
 * Caches the app shell and the last fetched 7-day advisory for offline use.
 */

const SHELL_CACHE = 'kisanmitra-shell-v9';
const ADVISORY_CACHE = 'kisanmitra-advisory-v1';
const ADVISORY_SNAPSHOT_URL = './__cached_advisory__.json';

const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './assets/bg.jpg',
  './assets/farm.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== ADVISORY_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CACHE_ADVISORY' && event.data.payload) {
    event.waitUntil(
      caches.open(ADVISORY_CACHE).then((cache) =>
        cache.put(
          ADVISORY_SNAPSHOT_URL,
          new Response(JSON.stringify(event.data.payload), {
            headers: { 'Content-Type': 'application/json' }
          })
        )
      )
    );
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Serve cached advisory snapshot directly when requested
  if (url.pathname.endsWith('__cached_advisory__.json')) {
    event.respondWith(
      caches.open(ADVISORY_CACHE).then((cache) => cache.match(ADVISORY_SNAPSHOT_URL))
    );
    return;
  }

  // Network-first for external APIs (Open-Meteo, India Post)
  if (url.origin !== self.location.origin) {
    event.respondWith(
      fetch(request).catch(() => caches.match(request))
    );
    return;
  }

  // Stale-while-revalidate / cache-first for local app shell assets
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
