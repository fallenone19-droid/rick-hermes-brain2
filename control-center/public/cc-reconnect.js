/* If the server stops answering (down, restarting or busy), say so on the page and reload by itself when it is back. */
(function () {
  var down = false;
  var misses = 0;
  var banner = null;
  function show(text) {
    if (!banner) {
      banner = document.createElement("div");
      banner.setAttribute("role", "status");
      banner.style.cssText =
        "position:fixed;left:0;right:0;top:0;z-index:2147483647;padding:10px 16px;text-align:center;font:600 14px system-ui,sans-serif;background:#8a5a00;color:#fff;pointer-events:none";
      (document.body || document.documentElement).appendChild(banner);
    }
    banner.textContent = text;
  }
  function hide() {
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    banner = null;
  }
  function tick() {
    // A hung server never answers, so give up on each check after 5 s instead of waiting forever.
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (ctl) ctl.abort();
    }, 5000);
    fetch("/api/health", { cache: "no-store", signal: ctl ? ctl.signal : undefined })
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        clearTimeout(timer);
        if (!body || body.service !== "rick-control-center") throw new Error("not rick");
        misses = 0;
        if (down) {
          var last = Number(sessionStorage.getItem("cc-reloaded-at") || "0");
          if (Date.now() - last > 15000) {
            sessionStorage.setItem("cc-reloaded-at", String(Date.now()));
            location.reload();
            return;
          }
        }
        down = false;
        hide();
      })
      .catch(function () {
        clearTimeout(timer);
        misses += 1;
        if (misses >= 2) {
          down = true;
          show("Reconnecting to Rick… this page will refresh by itself.");
        }
      });
  }
  setInterval(tick, 4000);
})();
