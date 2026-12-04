/*
 * Autobase service worker.
 *
 * Scope is deliberately small:
 *  - /_next/static/* is cached on first use (immutable, content-hashed);
 *  - the POS shell (/pos, /pos/sync) and /offline are cached when visited so
 *    the till opens without a connection;
 *  - every other page is network-only, falling back to /offline;
 *  - API responses are never cached. Offline sales live in IndexedDB, not here.
 * The page posts "clear" on sign-out so a shared device keeps nothing.
 */
const VERSION = "v1";
const STATIC = `autobase-static-${VERSION}`;
const PAGES = `autobase-pages-${VERSION}`;
const SHELL = ["/pos", "/pos/sync", "/offline"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(PAGES).then((c) => c.add("/offline")).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("autobase-") && k !== STATIC && k !== PAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "clear") {
    event.waitUntil(caches.delete(PAGES).then(() => caches.open(PAGES)).then((c) => c.add("/offline")));
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  if (req.mode === "navigate") {
    const shell = SHELL.includes(url.pathname);
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Only cache a real page, never a redirect to the sign-in screen.
          if (shell && res.ok && !res.redirected) caches.open(PAGES).then((c) => c.put(url.pathname, res.clone()));
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(PAGES);
          return (shell && (await cache.match(url.pathname))) || (await cache.match("/offline")) || Response.error();
        }),
    );
  }
});
