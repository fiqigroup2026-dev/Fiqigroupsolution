/* Fiqi Group — service worker.
 *
 * Purpose: the public site keeps working on a weak or dropped connection,
 * which is normal for many readers. Rules:
 *   - Pages, scripts and styles: network first (always the newest version
 *     when online), the last copy when offline, and an offline page if a
 *     page was never visited.
 *   - Images and fonts: cache first — they rarely change and are the
 *     heaviest part of a page.
 *   - Never cached: the portal, sign-in, password and receipt pages, and
 *     anything from another origin (Supabase data, payments).
 */
const VERSION = 'fiqi-v1';
const CORE = ['/offline.html', '/css/site.css', '/css/chrome.css', '/css/pages.css', '/assets/img/mark.png', '/assets/fonts/spectral-500-latin.woff2'];
const PRIVATE = /^\/(maamulka|soo-gal|furaha|akoon|rasiid|bayaan|warbixin|raac)\.html|^\/api\//;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' }))).catch(() => {})).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' ? false : true });
    if (hit) return hit;
    if (req.mode === 'navigate') return (await cache.match('/offline.html')) || Response.error();
    return Response.error();
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === 'basic') cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || PRIVATE.test(url.pathname) || url.pathname === '/sw.js') return;
  if (/\.(webp|png|jpe?g|svg|woff2?)$/i.test(url.pathname)) { e.respondWith(cacheFirst(req)); return; }
  if (req.mode === 'navigate' || /\.(js|css|html|webmanifest)$/i.test(url.pathname)) e.respondWith(networkFirst(req));
});
