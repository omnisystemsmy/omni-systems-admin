// Service worker: makes the admin installable as an app (desktop and phone) and quick to open.
// It handles only this site's own GET requests. Supabase (data, sign-in, uploads) and every other site go straight to
// the network and are never stored, so what you see is always live.
//   Pages: network first; the last copy opens the app when offline (it then shows its own connection errors).
//   /assets/* (file names change with each build): cached after the first load.
//   Icons and other files: served from the cache, refreshed in the background.
// Bump VERSION to drop everything cached by an older worker.
const VERSION = 'admin-v2'; // v2: the Omni Systems icons replace the old face icons

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(['/', '/manifest.webmanifest?v=omni', '/icon-192.png?v=omni'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('admin-') && key !== VERSION).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/oauth/')) return; // social sign-in callback: always the network

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(VERSION).then(cache => cache.put('/', copy)); }
      return response;
    }).catch(() => caches.match('/')));
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(VERSION).then(cache => cache.put(request, copy)); }
      return response;
    })));
    return;
  }

  event.respondWith(caches.open(VERSION).then(cache => cache.match(request).then(hit => {
    const fresh = fetch(request).then(response => { if (response.ok) cache.put(request, response.clone()); return response; }).catch(() => hit);
    return hit || fresh;
  })));
});
