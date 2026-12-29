// Service worker: keeps the app itself (code, styles, icons) on the device so it opens with no
// connection. Journals are never here; they live in IndexedDB.
//
// Strategy: serve from the cache straight away, refresh the cache from the network in the
// background. A new version therefore shows up on the next launch. Bump VERSION when files are
// added or removed so the old cache is cleared.
const VERSION = 'shelf-v4';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js', 'js/db.js', 'js/ink.js', 'js/layers.js', 'js/pens.js', 'js/textures.js', 'js/sound.js', 'js/covers.js', 'js/flip.js', 'js/ui.js', 'js/shelf.js', 'js/reader.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
  'icons/apple-touch-icon.png', 'icons/favicon-32.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const cached = await cache.match(key, { ignoreSearch: true });
    // no-cache: always revalidate with the server, so the HTTP cache can't hand back an old file.
    const fresh = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(key, res.clone());
      return res;
    }).catch(() => null);
    if (cached) { e.waitUntil(fresh); return cached; }
    return (await fresh) || new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
