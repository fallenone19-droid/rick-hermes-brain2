/*
 * Control Center service worker. Its only job is to keep the app's small static files (styles, scripts, icons) handy
 * when the server is briefly unreachable. It must never be able to hold a page up:
 *   - Pages (HTML), sign in, setup and every /api call are never touched: the browser loads them itself.
 *   - Static files go to the network first with a short time limit (NETWORK_TIMEOUT_MS). Only if the network fails or
 *     is slower than that does the saved copy answer. If there is no saved copy the request just fails.
 *   - The cache name carries VERSION. On activate every other cache is deleted, so a new version replaces all old ones.
 *   - skipWaiting + clients.claim: a new worker takes over at once instead of waiting for every tab to close.
 * Bump VERSION whenever this file changes meaning. The server sends sw.js with "no-cache" so the browser checks it on
 * every page load, which is how an old stuck worker gets replaced on the next load.
 */
const VERSION = "v3";
const CACHE = `cc-static-${VERSION}`;
const NETWORK_TIMEOUT_MS = 2500;
const PRECACHE = ["/manifest.webmanifest", "/icons/icon.svg"];
const STATIC_EXT = /\.(?:css|js|svg|png|jpg|jpeg|webp|ico|woff2?|webmanifest)$/i;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE);
        // One at a time and never fatal: a missing file must not stop the worker from installing.
        for (const url of PRECACHE) {
          try {
            await cache.add(url);
          } catch {
            /* best effort */
          }
        }
      } catch {
        /* storage unavailable: run without a cache */
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      } catch {
        /* nothing to clean */
      }
      await self.clients.claim();
    })(),
  );
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function networkFirst(request) {
  try {
    const res = await withTimeout(fetch(request), NETWORK_TIMEOUT_MS);
    if (res && res.ok) {
      const copy = res.clone();
      caches
        .open(CACHE)
        .then((c) => c.put(request, copy))
        .catch(() => {});
    }
    return res;
  } catch (err) {
    const saved = await caches.match(request).catch(() => undefined);
    if (saved) return saved;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Pages, sign in, setup, reset and the API are never handled here.
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) return;
  if (/^\/(?:api|login|setup|logout|reset-site)(?:\/|$)/.test(url.pathname)) return;
  if (url.pathname === "/sw.js" || url.pathname === "/theme.css") return; // always fresh, never saved
  if (!STATIC_EXT.test(url.pathname)) return;
  event.respondWith(networkFirst(req));
});
