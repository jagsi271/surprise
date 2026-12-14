// Offline support: cache the app shell, serve it when there is no network.
const CACHE = 'mohalla-v1';
const FILES = ['./', 'index.html', 'style.css', 'js/sim.js', 'js/render.js', 'js/app.js', 'icon.svg', 'manifest.webmanifest',
  'fonts/Fraunces-Variable.ttf', 'fonts/Inter-Variable.ttf'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
