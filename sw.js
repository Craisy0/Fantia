// Service worker di Ore Lavoro. scripts/build-pages.mjs completa questo modello con la versione e l'elenco dei file.
// L'app è fatta di file fissi: si scaricano tutti alla prima visita e poi si usano anche senza rete.
const CACHE = 'ore-lavoro-8a48ead100';
const FILES = [
  "./",
  "./assets/bricolage-grotesque-latin-wght-normal-DLoelf7F.woff2",
  "./assets/index-BQNhqzXe.css",
  "./assets/index-DCf2gSGy.js",
  "./assets/inter-latin-wght-normal-Dx4kXJAl.woff2",
  "./assets/web-5RfNhzKM.js",
  "./assets/web-BY2Vtj7j.js",
  "./assets/web-CqB-3zgZ.js",
  "./assets/web-vJZgnxWe.js",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./index.html",
  "./manifest.webmanifest"
];

self.addEventListener('install', (event) => {
  // cache: 'reload' evita di conservare copie vecchie della cache HTTP (GitHub Pages le tiene fino a 10 minuti).
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ore-lavoro-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// File dell'app: dalla memoria, anche senza rete. Il resto (altri siti) non si tocca.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((hit) => hit
      || (request.mode === 'navigate' ? caches.match('./index.html') : undefined)
      || fetch(request)),
  );
});
