// Block Pop service worker: makes the game work offline and lets the page
// offer an update when a new version is deployed.
//
// RELEASE CHECKLIST: change VERSION whenever any file in ASSETS changes.
// A new VERSION is what makes phones notice the update.
const VERSION = '2026-12-05.2';
const CACHE = `block-pop-${VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './js/main.js',
  './js/logic.js',
  './js/sound.js',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

// Safari refuses to show a page from the service worker if the stored
// response came through a redirect, so store a clean copy of each file.
const clean = async (res) => {
  if (!res.redirected) return res;
  const body = await res.blob();
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
};

self.addEventListener('install', (event) => {
  // cache: 'reload' skips the browser's HTTP cache so we store fresh files.
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.all(ASSETS.map(async (url) => {
      const res = await fetch(new Request(url, { cache: 'reload' }));
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      await cache.put(url, await clean(res));
    }))),
  );
  // No skipWaiting() here: the page asks the player first (see js/main.js).
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('block-pop-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// Cache first: the game always starts instantly, even with no signal.
// ignoreVary: GitHub Pages sends "Vary: Accept-Encoding", which can make
// Safari miss a file that is in the cache. Every Block Pop cache is searched,
// so a half-finished update never leaves the game without its files.
const MATCH = { ignoreSearch: true, ignoreVary: true };
const fromCache = async (url) => {
  const hit = await caches.open(CACHE).then((cache) => cache.match(url, MATCH));
  if (hit) return hit;
  for (const key of await caches.keys()) {
    if (!key.startsWith('block-pop-')) continue;
    const old = await caches.open(key).then((cache) => cache.match(url, MATCH));
    if (old) return old;
  }
  return undefined;
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const isPage = req.mode === 'navigate';
  event.respondWith((async () => {
    const hit = await fromCache(req);
    if (hit) return hit;
    // Opening the app (whatever exact address the home-screen icon uses)
    // always gets the game's page.
    const shell = isPage ? (await fromCache('./index.html')) || (await fromCache('./')) : undefined;
    if (shell) return shell;
    return fetch(req);
  })());
});
