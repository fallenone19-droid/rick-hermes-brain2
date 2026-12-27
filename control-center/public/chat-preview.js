/*
 * Preview pane (Michael, 2026-12-27: "do the preview pane"): when Rick's reply carries a link to a build he can open,
 * a delivery (/deliveries/dl_…/) or a dev server on this PC (127.0.0.1, localhost or a Tailscale 100.x address),
 * the page shows it beside the chat in an iframe instead of making Michael leave the conversation.
 *
 * - every assistant bubble with such a link gets a "Preview" button (history too);
 * - a NEW reply with such a link opens the pane by itself (nothing opens on page load);
 * - the pane: title, Phone (390 px) toggle, Reload, Open in a tab, Close; it takes the status rail's column while open
 *   and stacks under the chat on narrow screens (inner.css);
 * - a dev-server link is re-pointed at the host this page was opened on: on the main PC the browser reaches
 *   localhost but not the WSL Tailscale address, on the phone the opposite. Only THIS PC's names count: loopback,
 *   the page's own host and the Tailscale address the server put in data-self-hosts (another tailnet machine's
 *   address is left alone, never re-pointed);
 * - the pane opens by itself for a delivery, and for a dev server only when this PC registered it
 *   (/api/chat/dev-servers); any other local link waits for the click;
 * - no HTML strings anywhere: every node is built and filled with textContent.
 */
(function () {
  "use strict";
  var TAILNET = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/;
  var LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/i;
  var DELIVERY = /^\/deliveries\/dl_[a-z0-9]+\//;

  /**
   * The address to show in the pane for a link, or "" when the link is not a build Michael can open here.
   * `loc` is window.location (hostname, origin). Pure, so it is tested on its own.
   */
  function previewableUrl(href, loc, selfHosts) {
    if (!href) return "";
    var self = selfHosts || SELF_HOSTS;
    var u;
    try { u = new URL(String(href), loc && loc.origin ? loc.origin : "http://localhost/"); } catch (e) { return ""; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (DELIVERY.test(u.pathname) && (!loc || !loc.origin || u.origin === loc.origin)) return u.href;
    if (loc && loc.origin && u.origin === loc.origin) return ""; // another page of the Command Center, not a build
    var host = u.hostname;
    var pageHost = loc && loc.hostname ? String(loc.hostname) : "";
    var mine = LOCAL.test(host) || (TAILNET.test(host) && (host === pageHost || self.indexOf(host) !== -1));
    if (!mine || !u.port) return "";
    // Same box, two names for it: use the name this page already reaches.
    if (pageHost && (LOCAL.test(pageHost) || TAILNET.test(pageHost)) && pageHost !== host) u.hostname = pageHost;
    return u.href;
  }

  function labelFor(url) {
    try {
      var u = new URL(url);
      if (DELIVERY.test(u.pathname)) return "delivery " + u.pathname.split("/")[2];
      return u.host;
    } catch (e) { return url; }
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var pane = document.getElementById("chat-preview");
  var thread = document.getElementById("chat-thread");
  var SELF_HOSTS = pane && pane.getAttribute ? String(pane.getAttribute("data-self-hosts") || "").split(/[\s,]+/).filter(Boolean) : [];
  if (!pane || !thread) return;
  var frame = document.getElementById("chat-preview-frame");
  var title = document.getElementById("chat-preview-title");
  var openLink = document.getElementById("chat-preview-open");
  var flagship = pane.closest ? pane.closest(".chat-flagship") : null;
  var current = "";

  function open(url, name) {
    current = url;
    pane.hidden = false;
    pane.classList.add("open");
    if (flagship) flagship.classList.add("chat-preview-open");
    if (title) title.textContent = name || labelFor(url);
    if (openLink) openLink.setAttribute("href", url);
    if (frame && frame.getAttribute("src") !== url) frame.setAttribute("src", url);
  }
  function close() {
    pane.hidden = true;
    pane.classList.remove("open");
    if (flagship) flagship.classList.remove("chat-preview-open");
    if (frame) frame.setAttribute("src", "about:blank");
    current = "";
  }
  function reload() {
    if (frame && current) { frame.setAttribute("src", "about:blank"); setTimeout(function () { frame.setAttribute("src", current); }, 30); }
  }
  function phoneToggle(btn) {
    var on = !pane.classList.contains("phone");
    pane.classList.toggle("phone", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }

  var closeBtn = document.getElementById("chat-preview-close");
  var reloadBtn = document.getElementById("chat-preview-reload");
  var phoneBtn = document.getElementById("chat-preview-phone");
  if (closeBtn) closeBtn.addEventListener("click", close);
  if (reloadBtn) reloadBtn.addEventListener("click", reload);
  if (phoneBtn) phoneBtn.addEventListener("click", function () { phoneToggle(phoneBtn); });

  /** Links in one bubble that can be previewed, deduplicated, in order. */
  function linksIn(bubble) {
    var out = [], seen = {};
    var anchors = bubble.querySelectorAll ? bubble.querySelectorAll("a[href]") : [];
    for (var i = 0; i < anchors.length; i++) {
      var url = previewableUrl(anchors[i].getAttribute("href"), window.location);
      if (url && !seen[url]) { seen[url] = true; out.push(url); }
    }
    return out;
  }

  var ready = false;        // true after the first scan: only replies after that open the pane by themselves
  var autoOpened = {};
  /** Dev servers this PC registered (ports), from the server; cached briefly. cb(ports) — [] when unknown. */
  var known = { at: 0, ports: [] };
  function knownPorts(cb) {
    if (Date.now() - known.at < 10000) return cb(known.ports);
    if (typeof fetch !== "function") return cb([]);
    fetch("/api/chat/dev-servers", { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { known = { at: Date.now(), ports: d && d.ok && d.ports ? d.ports.map(Number) : [] }; cb(known.ports); })
      .catch(function () { cb([]); });
  }
  /** Open by itself: a delivery always; a dev server only when this PC registered that port. */
  function autoOpen(url) {
    var u; try { u = new URL(url); } catch (e) { return; }
    if (DELIVERY.test(u.pathname)) { open(url); return; }
    knownPorts(function (ports) { if (ports.indexOf(Number(u.port)) !== -1 && !pane.classList.contains("open")) open(url); });
  }
  function scan() {
    var bubbles = thread.querySelectorAll('.chat-bubble[data-role="assistant"]');
    for (var i = 0; i < bubbles.length; i++) {
      var b = bubbles[i];
      var urls = linksIn(b);
      if (!urls.length) continue;
      var row = b.querySelector(".chat-preview-actions");
      if (!row) { row = el("div", "chat-preview-actions"); b.appendChild(row); }
      var have = row.getAttribute("data-urls") || "";
      for (var j = 0; j < urls.length; j++) {
        var url = urls[j];
        if (have.indexOf(url + "\n") !== -1) continue;
        have += url + "\n";
        var btn = el("button", "secondary chat-preview-btn", "▶ Preview " + labelFor(url));
        btn.type = "button";
        btn.setAttribute("data-url", url);
        row.appendChild(btn);
        if (ready && !autoOpened[url] && !b.classList.contains("chat-streaming")) { autoOpened[url] = true; autoOpen(url); }
      }
      row.setAttribute("data-urls", have);
    }
    ready = true;
  }
  thread.addEventListener("click", function (ev) {
    var t = ev.target;
    while (t && t !== thread && !(t.classList && t.classList.contains("chat-preview-btn"))) t = t.parentNode;
    if (!t || t === thread) return;
    ev.preventDefault();
    open(t.getAttribute("data-url"));
  });

  var timer = 0;
  function schedule() { if (timer) return; timer = setTimeout(function () { timer = 0; scan(); }, 150); }
  if (typeof MutationObserver === "function") new MutationObserver(schedule).observe(thread, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  scan();

  window.RickChatPreview = { previewableUrl: previewableUrl, labelFor: labelFor, open: open, close: close, scan: scan };
})();
