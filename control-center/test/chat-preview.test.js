/**
 * The preview pane (public/chat-preview.js + page markup + headers, 2026-12-27): which links count as a build Michael
 * can open here, the host re-pointing between the main PC and the phone, the Preview button on bubbles, the pane
 * opening by itself only for a NEW reply, and the headers that let the chat frame a delivery or a local dev server.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, "..", p), "utf8");
const SCRIPT = read("public/chat-preview.js");

/** A small DOM: enough for the script to find bubbles, anchors and the pane's buttons. */
class El {
  constructor(tag, cls = "") { this.tagName = tag; this.className = cls; this.children = []; this.attrs = {}; this.listeners = {}; this.hidden = false; this._text = ""; this.parentNode = null; }
  set innerHTML(_v) { throw new Error("the script set innerHTML"); }
  get textContent() { return this._text; } set textContent(v) { this._text = String(v); }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  addEventListener(t, f) { this.listeners[t] = f; }
  get classList() { const self = this; const list = () => self.className.split(/\s+/).filter(Boolean); return {
    contains: (c) => list().includes(c), add: (c) => { if (!list().includes(c)) self.className = [...list(), c].join(" "); },
    remove: (c) => { self.className = list().filter((x) => x !== c).join(" "); }, toggle(c, on) { on ? this.add(c) : this.remove(c); } }; }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelectorAll(sel) {
    if (sel === "a[href]") return this.all().filter((e) => e.tagName === "a" && e.attrs.href != null);
    if (sel === '.chat-bubble[data-role="assistant"]') return this.all().filter((e) => e.classList.contains("chat-bubble") && e.attrs["data-role"] === "assistant");
    throw new Error("selector not faked: " + sel);
  }
  querySelector(sel) { if (sel === ".chat-preview-actions") return this.all().find((e) => e.classList.contains("chat-preview-actions")) || null; throw new Error("selector not faked: " + sel); }
  closest(sel) { let n = this; while (n) { if (sel === ".chat-flagship" && n.classList.contains("chat-flagship")) return n; n = n.parentNode; } return null; }
}
function bubble(role, hrefs) { const b = new El("div", "chat-bubble " + (role === "user" ? "user" : "rick")); b.attrs["data-role"] = role; const body = b.appendChild(new El("div", "chat-bubble-body")); for (const h of hrefs) { const a = body.appendChild(new El("a")); a.attrs.href = h; } return b; }

const settle = () => new Promise((r) => setTimeout(r, 0));
function page({ hostname = "localhost", bubbles = [], ports = [5173] } = {}) {
  const flagship = new El("div", "chat-flagship");
  const thread = flagship.appendChild(new El("div", "chat-thread")); thread.id = "chat-thread";
  for (const b of bubbles) thread.appendChild(b);
  const pane = flagship.appendChild(new El("aside", "chat-preview")); pane.hidden = true; pane.attrs["data-self-hosts"] = "100.107.13.126";
  const ids = { "chat-thread": thread, "chat-preview": pane };
  for (const id of ["chat-preview-frame", "chat-preview-title", "chat-preview-open", "chat-preview-close", "chat-preview-reload", "chat-preview-phone"]) ids[id] = pane.appendChild(new El(id.includes("frame") ? "iframe" : "button"));
  ids["chat-preview-frame"].attrs.src = "about:blank";
  let observer = null;
  const ctx = {
    document: { getElementById: (id) => ids[id] || null, createElement: (t) => new El(t) },
    window: { location: { hostname, origin: `http://${hostname}:8788` } },
    URL, Date, setTimeout: (f) => { f(); return 0; }, // runs at once; 0 so the script's own "a scan is pending" flag clears
    fetch: async () => ({ ok: true, json: async () => ({ ok: true, ports }) }),
    MutationObserver: class { constructor(f) { observer = f; } observe() {} },
  };
  ctx.window.window = ctx.window;
  vm.runInNewContext(SCRIPT, ctx);
  return { ...ids, flagship, thread, pane, api: ctx.window.RickChatPreview, mutate: () => observer && observer() };
}

describe("previewableUrl: which links are a build to show", () => {
  const { api } = page();
  const loc = (hostname) => ({ hostname, origin: `http://${hostname}:8788` });
  it("a delivery on this origin, relative or absolute", () => {
    assert.equal(api.previewableUrl("/deliveries/dl_abc123/", loc("localhost")), "http://localhost:8788/deliveries/dl_abc123/");
    assert.equal(api.previewableUrl("http://localhost:8788/deliveries/dl_abc123/", loc("localhost")), "http://localhost:8788/deliveries/dl_abc123/");
    assert.equal(api.previewableUrl("http://other.example/deliveries/dl_abc123/", loc("localhost")), "", "a delivery on another origin is not ours");
    assert.equal(api.previewableUrl("/deliveries", loc("localhost")), "", "the list page is not a build");
  });
  it("a dev server on this PC, re-pointed at the host this page uses", () => {
    assert.equal(api.previewableUrl("http://100.107.13.126:4173/", loc("localhost")), "http://localhost:4173/", "main PC: the browser reaches localhost, not the WSL Tailscale address");
    assert.equal(api.previewableUrl("http://127.0.0.1:4173/app", loc("100.107.13.126")), "http://100.107.13.126:4173/app", "phone: the opposite");
    assert.equal(api.previewableUrl("http://127.0.0.1:4173/", loc("127.0.0.1")), "http://127.0.0.1:4173/");
    assert.equal(api.previewableUrl("http://100.107.13.126:4173/", loc("100.107.13.126")), "http://100.107.13.126:4173/");
  });
  it("anything else is left alone", () => {
    for (const h of ["https://example.com/", "http://10.0.0.5:3000/", "http://localhost/", "mailto:x@y.z", "javascript:alert(1)", "", null, "http://100.200.1.1:3000/"]) assert.equal(api.previewableUrl(h, loc("localhost")), "", String(h));
    assert.equal(api.previewableUrl("http://100.66.64.8:8080/", loc("localhost")), "", "another tailnet machine (the 3090) is not this PC: not re-pointed, not previewed");
    assert.equal(api.previewableUrl("http://100.66.64.8:8080/", loc("100.66.64.8")), "http://100.66.64.8:8080/", "unless the page itself was opened on that host");
    assert.equal(api.previewableUrl("http://100.66.64.8:8080/", loc("localhost"), ["100.66.64.8"]), "http://localhost:8080/", "or the server named it as this PC");
  });
  it("labels", () => { assert.equal(api.labelFor("http://localhost:8788/deliveries/dl_abc123/"), "delivery dl_abc123"); assert.equal(api.labelFor("http://localhost:4173/"), "localhost:4173"); });
});

describe("the pane on the page", () => {
  it("history bubbles get a Preview button but nothing opens on load; a user bubble gets none", () => {
    const p = page({ bubbles: [bubble("assistant", ["/deliveries/dl_old1/", "https://example.com/"]), bubble("user", ["/deliveries/dl_old1/"])] });
    const rows = p.thread.all().filter((e) => e.classList.contains("chat-preview-actions"));
    assert.equal(rows.length, 1); assert.equal(rows[0].children.length, 1);
    assert.equal(rows[0].children[0].textContent, "▶ Preview delivery dl_old1");
    assert.equal(p.pane.hidden, true); assert.equal(p["chat-preview-frame"].attrs.src, "about:blank");
  });
  it("a new reply with a dev-server link opens the pane by itself, once; Close empties the frame", async () => {
    const p = page({ hostname: "localhost", bubbles: [bubble("assistant", ["/deliveries/dl_old1/"])] });
    p.thread.appendChild(bubble("assistant", ["http://100.107.13.126:5173/"]));
    p.mutate(); await settle();
    assert.equal(p.pane.hidden, false);
    assert.equal(p["chat-preview-frame"].attrs.src, "http://localhost:5173/");
    assert.equal(p["chat-preview-title"].textContent, "localhost:5173");
    assert.equal(p["chat-preview-open"].attrs.href, "http://localhost:5173/");
    assert.ok(p.flagship.classList.contains("chat-preview-open"));
    p["chat-preview-close"].listeners.click();
    assert.equal(p.pane.hidden, true); assert.equal(p["chat-preview-frame"].attrs.src, "about:blank"); assert.ok(!p.flagship.classList.contains("chat-preview-open"));
    p.mutate();
    assert.equal(p.pane.hidden, true, "the same link does not reopen the pane after Close");
  });
  it("a local link to a port this PC did not register gets a button but does not open by itself (review, 12-27)", async () => {
    const p = page({ hostname: "localhost", bubbles: [], ports: [5173] });
    p.thread.appendChild(bubble("assistant", ["http://127.0.0.1:9000/admin/reset"]));
    p.mutate(); await settle();
    assert.equal(p.pane.hidden, true, "no GET fired into an unknown local service");
    assert.equal(p.thread.all().filter((e) => e.classList.contains("chat-preview-btn")).length, 1, "the click is still there");
    p.thread.appendChild(bubble("assistant", ["/deliveries/dl_new1/"]));
    p.mutate(); await settle();
    assert.equal(p["chat-preview-frame"].attrs.src, "http://localhost:8788/deliveries/dl_new1/", "a delivery always opens");
  });
  it("a reply still streaming does not open the pane; the button opens it on click; Phone toggles", () => {
    const p = page({ bubbles: [] });
    const live = bubble("assistant", ["/deliveries/dl_new9/"]); live.classList.add("chat-streaming");
    p.thread.appendChild(live); p.mutate();
    assert.equal(p.pane.hidden, true);
    const btn = p.thread.all().find((e) => e.classList.contains("chat-preview-btn"));
    assert.ok(btn);
    p.thread.listeners.click({ target: btn, preventDefault() {} });
    assert.equal(p.pane.hidden, false); assert.equal(p["chat-preview-frame"].attrs.src, "http://localhost:8788/deliveries/dl_new9/");
    p["chat-preview-phone"].listeners.click();
    assert.ok(p.pane.classList.contains("phone")); assert.equal(p["chat-preview-phone"].attrs["aria-pressed"], "true");
    live.classList.remove("chat-streaming"); p.mutate();
    assert.equal(p.thread.all().filter((e) => e.classList.contains("chat-preview-btn")).length, 1, "no second button for the same link");
  });
});

describe("wiring and headers", () => {
  it("the chat page has the pane, the layout loads the script, the CSS styles it", () => {
    const pageSrc = read("lib/stage-a-pages.js");
    assert.match(pageSrc, /<aside class="chat-preview" id="chat-preview" hidden[^>]*data-self-hosts=/);
    assert.match(read("server.js"), /p === "\/api\/chat\/dev-servers" && method === "GET"/);
    for (const id of ["chat-preview-frame", "chat-preview-title", "chat-preview-open", "chat-preview-close", "chat-preview-reload", "chat-preview-phone"]) assert.ok(pageSrc.includes(`id="${id}"`), id);
    assert.match(pageSrc, /<iframe class="chat-preview-frame"[^>]*sandbox="[^"]*allow-scripts/);
    assert.match(read("lib/layout.js"), /<script src="\/chat-preview\.js" defer><\/script>/);
    const css = read("public/inner.css");
    for (const sel of [".chat-flagship.chat-preview-open", ".chat-preview-frame", ".chat-preview.phone .chat-preview-frame", ".chat-preview-actions"]) assert.ok(css.includes(sel), sel);
    assert.doesNotMatch(SCRIPT, /innerHTML/);
  });
  it("a delivery may be framed by this origin only", async () => {
    const { DELIVERY_CSP } = await import("../lib/deliver.js");
    assert.match(DELIVERY_CSP, /frame-ancestors 'self'/); assert.match(DELIVERY_CSP, /^sandbox /); assert.doesNotMatch(DELIVERY_CSP, /allow-same-origin/);
    assert.match(read("lib/deliver.js"), /"X-Frame-Options": "SAMEORIGIN"/);
  });
  it("the page may frame local dev servers by this PC's names and nothing else", async () => {
    const { applySecurityHeaders, frameSources } = await import("../lib/security.js");
    const env = { CC_TAILSCALE_IP: "100.107.13.126" };
    assert.equal(frameSources({ headers: { host: "localhost:8788" } }, env), "'self' http://localhost:* http://127.0.0.1:* http://100.107.13.126:*");
    assert.equal(frameSources({ headers: { host: "rick-pc:8788" } }, env), "'self' http://localhost:* http://127.0.0.1:* http://rick-pc:* http://100.107.13.126:*");
    assert.equal(frameSources({ headers: { host: "evil host'; script-src *" } }, { CC_TAILSCALE_IP: "" }), "'self' http://localhost:* http://127.0.0.1:*", "a bad Host header adds nothing");
    const headers = {}; applySecurityHeaders({ headers: { host: "localhost:8788" } }, { setHeader: (k, v) => { headers[k] = v; } });
    assert.match(headers["Content-Security-Policy"], /; frame-src 'self' http:\/\/localhost:\* http:\/\/127\.0\.0\.1:\*/);
    assert.match(headers["Content-Security-Policy"], /^default-src 'self'; /); assert.equal(headers["X-Frame-Options"], "DENY", "the Command Center's own pages still cannot be framed");
  });
});
