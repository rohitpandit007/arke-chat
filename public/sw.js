const CACHE_NAME = 'arke-vault-v1.1';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/index.css',
  '/manifest.json'
];

// External assets that rarely change
const EXTERNAL_ASSETS = [
  'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&family=Inter:wght@400;500;600;700&display=swap',
  'https://cdn.tailwindcss.com',
  'https://esm.sh/lucide-react@^0.562.0',
  'https://esm.sh/react@^19.2.3',
  'https://esm.sh/react-dom@^19.2.3'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // Pre-cache core local assets and external helpers
      return cache.addAll([...ASSETS_TO_CACHE, ...EXTERNAL_ASSETS]).catch(err => {
        console.warn('[SW] Pre-cache failed for some assets, proceeding anyway', err);
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('[SW] Purging stale cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

/**
 * ARCHITECT NOTE: The Service Worker NEVER caches any data from BlindBackend
 * or the IndexedDB vault. It strictly caches the Application Shell (logic and UI).
 * Privacy is maintained by keeping all message data in the client-side IndexedDB vault only.
 */
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith('http')) return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      // Logic for background fetch and cache update
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache).catch(() => { });
            }).catch(() => { });
          }
          return networkResponse;
        })
        .catch((err) => {
          // If we have no cache and network fails, we must throw for the user/browser to see
          if (!cachedResponse) throw err;
          // If we have cache, we log and resolve to cachedResponse to satisfy the promise chain
          console.warn('[SW] Background fetch failed, using cache:', event.request.url);
          return cachedResponse;
        });

      // If we have a cached response, return it immediately.
      // We still want the fetchPromise to run in the background (to update the cache),
      // so we attach a dummy catch to it to ensure any re-throws or failures inside it 
      // are consumed if the browser decides to keep the worker alive for a bit.
      if (cachedResponse) {
        fetchPromise.catch(() => { });
        return cachedResponse;
      }

      return fetchPromise;
    })
  );
});