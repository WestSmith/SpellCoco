/* SpellCoco offline play and turn alerts. Pin versioned files together,
   refresh the dictionary in the background and prefer live pages with a
   three-second fallback. Leave cross-origin traffic to the browser. */
const CACHE = 'spellcoco-v107.8';
const SHELL = ['./', 'index.html', 'engine.js?v=v107.8', 'comfort.js?v=v107.8', 'play.css?v=v107.8', 'controls.css?v=v107.8',
  'home.js?v=v107.8', 'practice.js?v=v107.8', 'home.css?v=v107.8', 'practice.css?v=v107.8',
  'place.css?v=v107.8', 'place.js?v=v107.8', 'paw.css?v=v107.8', 'paw.js?v=v107.8',
  'ledge.js?v=v107.8',
  'picks.js?v=v107.8', 'stories.js?v=v107.8', 'stories.css?v=v107.8',
  'history.js?v=v107.8', 'partners.js?v=v107.8', 'challenge.js?v=v107.8', 'history.css?v=v107.8', 'challenge.css?v=v107.8',
  'backup.html', 'backup.css?v=v107.8', 'backup.js?v=v107.8',
  'fonts/fonts.css', 'fonts/fredoka-latin-wght-normal.woff2',
  'fonts/atkinson-hyperlegible-latin-400-normal.woff2', 'fonts/atkinson-hyperlegible-latin-400-italic.woff2',
  'fonts/atkinson-hyperlegible-latin-700-normal.woff2', 'fonts/atkinson-hyperlegible-latin-700-italic.woff2', 'manifest.json',
  'icon-192.png', 'icon-512.png', 'icon-512-maskable.png',
  'apple-touch-icon-180.png', 'coco-mark.svg', 'custom_words.txt', 'dictionary.txt'];
const SHELL_TIMEOUT = 3000;
const installed = new Set(SHELL.map(p => new URL(p, self.location.href).href));
const purr = new URL('coco-purr.wav?v=v107.8', self.location.href).href;

// Bound the optional download so the game can install on a slow link.
// The page also fetches the recording and allows more time for playback.
async function warmPurr(cache) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), SHELL_TIMEOUT);
  try {
    const response = await fetch(purr, {
      signal: stop.signal, mode: 'same-origin', redirect: 'error', referrerPolicy: 'no-referrer',
      integrity: 'sha256-i92ve0Eutkgy02xKWfmRKAlKdDD+R0Qx+11Mn65i2sk='
    });
    if (response.ok) await cache.put(purr, response);
  } catch { /* optional */ }
  finally { clearTimeout(timer); }
}

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then(c => Promise.all([c.addAll([...installed]), warmPurr(c)]))
    .then(() => self.skipWaiting())
));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then(async (keys) => {
    const current = await caches.open(CACHE);
    for (const key of keys.filter((k) => k.startsWith('spellcoco-') && k !== CACHE)) {
      const old = await caches.open(key);
      // An open older page can still start its dictionary Worker with its own
      // versioned engine URL. Keep those small scripts across shell upgrades.
      for (const req of await old.keys()) if (new URL(req.url).pathname.endsWith('/engine.js')) {
        const res = await old.match(req);
        if (res && !await current.match(req)) await current.put(req, res);
      }
      await caches.delete(key);
    }
  }).then(() => self.clients.claim())
));

// One entry per path: a navigation is stored without its query (?game=CODE),
// versioned engines stay available for already-open pages.
function cacheKey(req) {
  const u = new URL(req.url);
  if (req.mode === 'navigate') u.search = '';
  u.hash = '';
  return u.href;
}
function keep(req, res) {
  if (!res || !res.ok || res.type !== 'basic') return Promise.resolve();
  const copy = res.clone(), key = cacheKey(req), path = new URL(key).pathname;
  // A clone retains the network URL, even under a query-free cache key.
  // Cache the same bytes and headers without the invite or legacy player name.
  // The original response and the tab's live address stay untouched.
  const stored = req.mode === 'navigate' && copy.url && copy.url !== key
    ? new Response(copy.body, {status: copy.status, statusText: copy.statusText, headers: copy.headers})
    : copy;
  return caches.open(CACHE).then((c) => c.put(key, stored)
    .then(() => c.keys())
    .then((reqs) => Promise.all(reqs.filter((r) => r.url !== purr && !installed.has(r.url) && !path.endsWith('/engine.js') &&
      new URL(r.url).pathname === path && r.url !== key).map((r) => c.delete(r)))))
    .catch(() => {});
}
function fromNetwork(req, e, shell = false) {
  return fetch(req).then(async (res) => {
    if (shell) {
      if (res.status >= 500) throw new Error('Shell unavailable');
      // Headers alone cannot serve a usable shell. Finish a clone under the
      // same deadline before returning or caching the original response.
      await res.clone().arrayBuffer();
    }
    e.waitUntil(keep(req, res)); return res;
  });
}
const cached = (req) => caches.match(cacheKey(req));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin || req.headers.has('range')) return;
  if (url.pathname.endsWith('/sw.js')) return;
  if (url.href === purr || (installed.has(url.href) && url.searchParams.has('v'))) {
    e.respondWith(cached(req).then(hit => hit || fromNetwork(req, e, true)));
    return;
  }
  if (url.pathname.endsWith('/dictionary.txt')) {
    e.respondWith(cached(req).then((hit) => {
      const fresh = fromNetwork(req, e);
      if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
      return fresh;
    }));
    return;
  }
  const shell = req.mode === 'navigate' || SHELL.some((p) => new URL(p, self.location.href).pathname === url.pathname);
  const network = fromNetwork(req, e, shell);
  let timer;
  const bounded = shell ? Promise.race([network, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Shell timed out')), SHELL_TIMEOUT);
  })]).finally(() => clearTimeout(timer)) : network;
  // A slow fetch may still finish and refresh the cache after fallback.
  if (shell) e.waitUntil(network.catch(() => {}));
  e.respondWith(bounded.catch(() => cached(req).then((hit) => {
    if (hit || req.mode !== 'navigate') return hit;
    return caches.match(new URL('./', self.location.href).href).then((h) => h || caches.match(new URL('index.html', self.location.href).href));
  }).then((r) => r || Response.error())));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; }
  catch (err) { d = { body: e.data && e.data.text() }; }
  const title = d.title || 'SpellCoco 🐾';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || 'Your move!',
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: d.tag || 'spellcoco-turn',
    data: { url: d.url || './' }
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    // v68: prefer a tab already on the game URL; only navigate a controlled
    // tab that is elsewhere, and never let a failed navigate() break the focus.
    let target = null;
    try { target = new URL(url, self.location.href).href; } catch (e) {}   // v69.1: a bad stored URL must not swallow the click
    const same = (target && list.find((c) => c.url === target)) || list[0];
    if (same && 'focus' in same) {
      if (target && same.url !== target && same.navigate) {
        return same.navigate(target).then((cl) => (cl || same).focus()).catch(() => same.focus());
      }
      return same.focus();
    }
    return clients.openWindow(target || './');
  }));
});
