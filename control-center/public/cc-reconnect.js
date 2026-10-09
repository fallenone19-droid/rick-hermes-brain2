/* After the server stops and comes back, reload this window. No reinstall. */
(function () {
  var down = false;
  function tick() {
    fetch("/api/health", { cache: "no-store" })
      .then(function (res) {
        return res.json();
      })
      .then(function (body) {
        if (!body || body.service !== "rick-control-center") return;
        if (down) {
          var last = Number(sessionStorage.getItem("cc-reloaded-at") || "0");
          if (Date.now() - last > 15000) {
            sessionStorage.setItem("cc-reloaded-at", String(Date.now()));
            location.reload();
            return;
          }
        }
        down = false;
      })
      .catch(function () {
        down = true;
      });
  }
  setInterval(tick, 4000);
})();
