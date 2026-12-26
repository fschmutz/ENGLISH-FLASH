const CACHE = 'english-flash-2026.12.26.1';
const SHELL = [
  './',
  './index.html',
  './404.html',
  './css/app.css',
  './js/app.js',
  './js/generate.js',
  './js/bank.js',
  './js/levels.js',
  './js/engine.js',
  './js/progress.js',
  './js/store.js',
  './js/lines.js',
  './js/reload.js',
  './js/fx.js',
  './js/version.js',
  './assets/favicon.svg',
  './manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    /* `reload` skips the browser's own cache (Pages allows it 10 minutes): without it a
       new CACHE could be filled with the files of the previous build, and keep them. */
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((path) => new Request(path, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    /* Every game of the site shares one origin, so keys() lists their caches too. */
    caches.keys()
      .then((keys) => keys.filter((k) => k.startsWith('english-flash-') && k !== CACHE))
      .then((old) => Promise.all(old.map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  /* version.json dit s'il y a du neuf : il ne doit jamais venir du cache en premier. */
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req)));
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req, { cache: 'no-cache' }).then((res) => {
        if (res && res.ok && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
