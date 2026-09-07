/* Control Deck service worker — cache shell only, never auth/API/financial HTML */
const CACHE = "cd-shell-v1";
const SHELL = ["/styles.css", "/manifest.webmanifest", "/icons/icon.svg", "/pwa-register.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;
  // Never cache HTML pages, APIs, or anything authenticated
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname === "/" ||
    url.pathname.startsWith("/revenue") ||
    url.pathname.startsWith("/ads") ||
    url.pathname.startsWith("/rick") ||
    url.pathname.startsWith("/login") ||
    url.pathname.startsWith("/setup") ||
    url.pathname.startsWith("/diagnostics") ||
    url.pathname.startsWith("/security") ||
    url.pathname.startsWith("/connections") ||
    url.pathname.startsWith("/activity") ||
    url.pathname.startsWith("/alerts") ||
    (event.request.headers.get("accept") || "").includes("text/html")
  ) {
    return; // network only
  }
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request)),
  );
});
