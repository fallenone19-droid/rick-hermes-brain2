// Registers the service worker, asks the browser to look for a newer one on every load (an old or stuck worker is
// replaced that way), and removes any worker that is not this site's /sw.js.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((reg) => reg.update())
      .catch(() => {});
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        for (const r of regs) {
          const url = (r.active || r.waiting || r.installing || {}).scriptURL || "";
          if (url && !url.endsWith("/sw.js")) r.unregister();
        }
      })
      .catch(() => {});
  });
}
