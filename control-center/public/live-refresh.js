/**
 * Live Ops refresh — polls /api/live only (no agent spawn, no hourly controller tick).
 */
(function () {
  const stamp = document.getElementById("live-stamp");
  if (!stamp) return;

  async function tick() {
    try {
      const res = await fetch("/api/live", {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        stamp.textContent = `Live refresh failed (${res.status})`;
        return;
      }
      const data = await res.json();
      stamp.textContent = `Live stamp ${data.refreshedAt || "—"} · phase ${
        data.controller?.phase || "—"
      } · attention ${data.humanAttentionRequired ? "YES" : "no"}`;
      if (data.humanAttentionRequired) {
        stamp.classList.add("bad");
      } else {
        stamp.classList.remove("bad");
      }
    } catch (_e) {
      void _e;
      stamp.textContent = "Live refresh error (network)";
    }
  }

  tick();
  // Soft refresh every 20s — JSON read only; never spawns workers.
  setInterval(tick, 20000);
})();
