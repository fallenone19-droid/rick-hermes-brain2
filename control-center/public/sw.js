/* Control Center SW — cache shell only, never HTML / auth / APIs */
// v2: the old /styles.css is gone. The stylesheets are not pre-cached, so a deploy is never served stale.
const CACHE = "cc-shell-v2";
const SHELL = ["/manifest.webmanifest", "/icons/icon.svg", "/pwa-register.js"];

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
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/login") ||
    url.pathname.startsWith("/setup") ||
    (event.request.headers.get("accept") || "").includes("text/html")
  ) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request)),
  );
});
