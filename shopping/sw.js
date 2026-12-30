// Keeps the app on the phone, so that it opens in a shop without signal. With internet the newest version is taken.
const NAME = 'quilt-shopping-1', FILES = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((n) => n.startsWith('quilt-shopping-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const fresh = fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') { const copy = r.clone(); e.waitUntil(caches.open(NAME).then((c) => c.put(e.request, copy))); } return r; });
  const slow = new Promise((done) => { setTimeout(done, 3000); }).then(() => caches.match(e.request)); // a weak signal: do not wait for it
  e.respondWith(Promise.race([fresh, slow.then((r) => r || fresh)]).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
