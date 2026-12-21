/**
 * public/chat-sandbox.js itself (the real file, on a small stand-in page): the Sandbox button and its status line.
 * Nothing is kept or thrown away without a click and a yes, and text from the server goes on the page as text.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = fs.readFileSync(path.join(here, "..", "public", "chat-sandbox.js"), "utf8");

class El {
  constructor() { this.attrs = {}; this.listeners = {}; this._text = ""; this.hidden = false; this.disabled = false; this.value = ""; }
  set innerHTML(_v) { throw new Error("the script set innerHTML"); }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(t, f) { this.listeners[t] = f; }
  click() { return this.listeners.click(); }
}

function pageWith({ summaries, saved = null, confirmAnswer = true, post = { ok: true, message: "Copied 2 changes onto the real PC." } }) {
  const els = { "chat-sandbox-btn": new El(), "chat-sandbox-strip": new El(), "chat-sandbox-text": new El(), "chat-sandbox-keep": new El(), "chat-sandbox-drop": new El(), "rick-chat-csrf": Object.assign(new El(), { value: "csrf_tok" }) };
  els["chat-sandbox-btn"].attrs = { "aria-pressed": "false", "data-assistant-name": "Morty" };
  els["chat-sandbox-strip"].hidden = true;
  const calls = [];
  const asked = [];
  const store = { "chat-sandbox-on": saved };
  let n = 0;
  const context = {
    document: { getElementById: (id) => els[id] || null, hidden: false },
    window: {
      localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
      confirm: (q) => { asked.push(q); return confirmAnswer; },
      setInterval: () => 1,
    },
    fetch: (url, opts = {}) => {
      calls.push({ url, method: opts.method || "GET", body: opts.body ? JSON.parse(opts.body) : null });
      if ((opts.method || "GET") === "GET") {
        const d = summaries[Math.min(n, summaries.length - 1)];
        n += 1;
        return Promise.resolve({ ok: true, json: async () => d });
      }
      return Promise.resolve({ ok: !!post.ok, json: async () => post });
    },
    JSON, Number, String, Promise,
  };
  vm.runInNewContext(SCRIPT, context);
  const settle = async () => { for (let i = 0; i < 12; i += 1) await new Promise((r) => setImmediate(r)); };
  return { els, calls, asked, store, settle };
}

describe("the Sandbox button script", () => {
  it("starts off and quiet; a click turns it on, says so in plain words, and remembers it", async () => {
    const p = pageWith({ summaries: [{ ok: true, available: true, count: 0 }] });
    await p.settle();
    const btn = p.els["chat-sandbox-btn"];
    assert.equal(btn.getAttribute("aria-pressed"), "false");
    assert.equal(btn.textContent, "Sandbox: off");
    assert.equal(p.els["chat-sandbox-strip"].hidden, true);
    btn.click();
    assert.equal(btn.getAttribute("aria-pressed"), "true");
    assert.equal(btn.textContent, "Sandbox: on");
    assert.equal(p.els["chat-sandbox-text"].textContent, "Sandbox is on. Nothing Morty does changes the real PC.");
    assert.equal(p.els["chat-sandbox-strip"].hidden, false);
    assert.equal(p.store["chat-sandbox-on"], "1");
    btn.click();
    assert.equal(btn.getAttribute("aria-pressed"), "false");
    assert.equal(p.store["chat-sandbox-on"], "0");
    assert.equal(p.calls.filter((c) => c.method === "POST").length, 0);
  });

  it("stays on across a page load, and shows the two buttons only when the sandbox holds changes", async () => {
    const p = pageWith({ summaries: [{ ok: true, available: true, count: 2 }], saved: "1" });
    await p.settle();
    assert.equal(p.els["chat-sandbox-btn"].getAttribute("aria-pressed"), "true");
    assert.equal(p.els["chat-sandbox-text"].textContent, "Sandbox is on. Nothing Morty does changes the real PC. The sandbox holds 2 changed files.");
    assert.equal(p.els["chat-sandbox-keep"].hidden, false);
    assert.equal(p.els["chat-sandbox-drop"].hidden, false);
    const none = pageWith({ summaries: [{ ok: true, available: true, count: 0 }], saved: "1" });
    await none.settle();
    assert.equal(none.els["chat-sandbox-keep"].hidden, true);
    assert.equal(none.els["chat-sandbox-drop"].hidden, true);
  });

  it("Keep changes asks first, sends the page's token once, then shows the server's sentence", async () => {
    const p = pageWith({ summaries: [{ ok: true, available: true, count: 2 }, { ok: true, available: true, count: 0 }] });
    await p.settle();
    assert.equal(p.calls.filter((c) => c.method === "POST").length, 0); // nothing is kept on its own
    p.els["chat-sandbox-keep"].click();
    await p.settle();
    assert.deepEqual(p.asked, ["Copy the sandbox's 2 changed files onto the real PC?"]);
    assert.deepEqual(p.calls.filter((c) => c.method === "POST"), [{ url: "/api/chat/sandbox/apply", method: "POST", body: { csrf: "csrf_tok" } }]);
    assert.equal(p.els["chat-sandbox-text"].textContent, "Copied 2 changes onto the real PC.");
    assert.equal(p.els["chat-sandbox-keep"].hidden, true);
  });

  it("answering no sends nothing; Throw away goes to the discard route; a failure is a plain sentence", async () => {
    const no = pageWith({ summaries: [{ ok: true, available: true, count: 1 }], confirmAnswer: false });
    await no.settle();
    no.els["chat-sandbox-keep"].click();
    no.els["chat-sandbox-drop"].click();
    await no.settle();
    assert.equal(no.calls.filter((c) => c.method === "POST").length, 0);
    const bad = pageWith({ summaries: [{ ok: true, available: true, count: 1 }], post: { ok: false, error: "ENOENT at /x/y.js:41" } });
    await bad.settle();
    bad.els["chat-sandbox-drop"].click();
    await bad.settle();
    assert.equal(bad.calls.find((c) => c.method === "POST").url, "/api/chat/sandbox/discard");
    assert.match(bad.els["chat-sandbox-text"].textContent, /The changes were not thrown away\. Try again\./);
    assert.doesNotMatch(bad.els["chat-sandbox-text"].textContent, /ENOENT|\.js/);
  });

  it("with no sandbox program the button is switched off and says why", async () => {
    const p = pageWith({ summaries: [{ ok: true, available: false, count: 0 }], saved: "1" });
    await p.settle();
    const btn = p.els["chat-sandbox-btn"];
    assert.equal(btn.disabled, true);
    assert.equal(btn.getAttribute("aria-pressed"), "false");
    assert.equal(p.els["chat-sandbox-text"].textContent, "The sandbox is not installed on this PC, so the button is off.");
  });

  it("the Send code reads this button: the chat script sends sandbox only from its pressed state", () => {
    const ux = fs.readFileSync(path.join(here, "..", "public", "rick-chat-ux.js"), "utf8");
    assert.match(ux, /sandbox: \(function \(\) \{\s*const b = document\.getElementById\("chat-sandbox-btn"\);\s*return !!b && b\.getAttribute\("aria-pressed"\) === "true";/);
  });
});
