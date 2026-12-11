// Cache powłoki apki Centrum; dane zawsze z sieci (Supabase). Network-first, żeby poprawki docierały od razu.
const CACHE = 'centrum-v1';
const SHELL = ['./', './index.html', './app.js', './logika.js', './lib.js', './spizarnia.js', './glos.js', './kasa.js', './vendor/supabase.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-180.png',
  ...['400', '500', '600', '700'].flatMap(w => ['./fonts/inter-latin-' + w + '.woff2', './fonts/inter-latin-ext-' + w + '.woff2'])];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
