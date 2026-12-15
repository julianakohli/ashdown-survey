// PeatProbe service worker.
//
// Scope: the app shell only. Map tiles are deliberately NOT handled here -
// they live in IndexedDB via the field-pack system, which gives us per-fire
// download, progress, and deletion that a cache-everything worker cannot.

const VERSION = 'ashdown-v36';

const SHELL = [
  './',
  'index.html',
  'css/app.css',
  'js/app.js',
  'js/config.js',
  'js/db.js',
  'js/geo.js',
  'js/info.js',
  'js/form.js',
  'js/sheet.js',
  'js/map.js',
  'js/packs.js',
  'js/sync.js',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-shadow.png',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/layers-2x.png',
  'vendor/markercluster/leaflet.markercluster.js',
  'vendor/markercluster/MarkerCluster.css',
  'vendor/markercluster/MarkerCluster.Default.css',
  'icons/logo-wide.png',
  'icons/favicon-64.png',
  'manifest.webmanifest',
  'data/fires-index.geojson',
  'data/dnbr/index.json',
  'data/dnbr/stats.json',
  'js/chart.js',
  'js/review.js',
  'js/grid.js',
  'js/nav.js',
  'img/microhabitats/bare_wood-1.jpg',
  'img/microhabitats/breaks-1.jpg',
  'img/microhabitats/breaks-2.jpg',
  'img/microhabitats/buttress-1.jpg',
  'img/microhabitats/crown_deadwood-1.jpg',
  'img/microhabitats/crown_deadwood-2.jpg',
  'img/microhabitats/epiphytes-1.jpg',
  'img/microhabitats/fungi-1.jpg',
  'img/microhabitats/fungi-2.jpg',
  'img/microhabitats/growths-1.jpg',
  'img/microhabitats/growths-2.jpg',
  'img/microhabitats/insect-1.jpg',
  'img/microhabitats/loose_bark-1.jpg',
  'img/microhabitats/microsoil-1.jpg',
  'img/microhabitats/nests-1.jpg',
  'img/microhabitats/rot_holes-1.jpg',
  'img/microhabitats/sap_run-1.jpg',
  'img/microhabitats/water_hollows-1.jpg',
  'img/microhabitats/water_hollows-2.jpg',
  'img/microhabitats/woodpecker-1.jpg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      // addAll is all-or-nothing; add individually so one missing optional
      // file cannot brick the whole install.
      //
      // cache:'reload' bypasses the browser's HTTP cache. Without it a new
      // service worker version happily fills its fresh cache with STALE copies
      // the HTTP cache already held, and a deploy silently ships old
      // JavaScript to everyone.
      .then(c => Promise.all(
        SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // tiles, Firebase, fonts: straight to network

  // Network first, so an edit made on GitHub shows up the next time the app
  // is opened with signal. With no signal (or very weak signal, after 3 s) the
  // saved copy is used, so the app still works in the field.
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const net = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    });
    net.catch(() => {});
    const hit = await caches.match(req);
    if (!hit) return net.catch(() => caches.match('index.html'));
    const slow = new Promise(r => setTimeout(() => r(null), 3000));
    try {
      const res = await Promise.race([net, slow]);
      if (res && res.ok) return res;
    } catch {}
    return hit;
  })());
});
