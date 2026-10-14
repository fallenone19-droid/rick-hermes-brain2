import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { withTestServer, httpRequest } from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Run public/sw.js in a fake worker scope. The network time limit is shortened so the test is quick. */
function loadWorker({ fetchImpl, cacheKeys = [], cached = new Map() }) {
  const listeners = {};
  const deleted = [];
  const store = new Map(cached);
  const cacheObj = { add: async () => {}, put: async (req, res) => store.set(req.url, res) };
  const scope = {
    location: { origin: "http://127.0.0.1:8788" },
    addEventListener: (name, fn) => (listeners[name] = fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const ctx = vm.createContext({
    self: scope,
    URL,
    setTimeout,
    clearTimeout,
    Promise,
    fetch: fetchImpl,
    caches: {
      open: async () => cacheObj,
      keys: async () => cacheKeys,
      delete: async (k) => deleted.push(k),
      match: async (req) => store.get(req.url),
    },
  });
  const src = fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8").replace("const NETWORK_TIMEOUT_MS = 2500;", "const NETWORK_TIMEOUT_MS = 60;");
  vm.runInContext(src, ctx);
  return { listeners, deleted };
}

const req = (url, { mode = "no-cors", accept = "*/*", method = "GET" } = {}) => ({
  url: `http://127.0.0.1:8788${url}`,
  method,
  mode,
  headers: { get: (h) => (h.toLowerCase() === "accept" ? accept : null) },
});

function fetchEvent(request) {
  let responded;
  return { request, respondWith: (p) => (responded = p), get responded() { return responded; } };
}

test("pages, sign in, setup and the API are never handled by the worker", () => {
  const { listeners } = loadWorker({ fetchImpl: () => new Promise(() => {}) });
  for (const r of [
    req("/", { mode: "navigate", accept: "text/html" }),
    req("/approvals", { accept: "text/html,application/xhtml+xml" }),
    req("/login"),
    req("/api/health"),
    req("/reset-site"),
    req("/sw.js"),
    req("/theme.css"),
    req("/home.css", { method: "POST" }),
  ]) {
    const e = fetchEvent(r);
    listeners.fetch(e);
    assert.equal(e.responded, undefined, `${r.method} ${r.url} must not be intercepted`);
  }
});

test("a static file that never answers falls back to the saved copy after the time limit, and never hangs", async () => {
  const saved = { ok: true, marker: "saved" };
  const url = "http://127.0.0.1:8788/home.css";
  const { listeners } = loadWorker({ fetchImpl: () => new Promise(() => {}), cached: new Map([[url, saved]]) });
  const e = fetchEvent(req("/home.css"));
  listeners.fetch(e);
  assert.notEqual(e.responded, undefined);
  const t0 = Date.now();
  assert.equal(await e.responded, saved);
  assert.ok(Date.now() - t0 < 1000);
});

test("with no saved copy a stalled static request fails fast instead of hanging", async () => {
  const { listeners } = loadWorker({ fetchImpl: () => new Promise(() => {}) });
  const e = fetchEvent(req("/inner.css"));
  listeners.fetch(e);
  await assert.rejects(e.responded, /timeout/);
});

test("a working network wins over the saved copy", async () => {
  const fresh = { ok: true, marker: "fresh", clone: () => ({}) };
  const url = "http://127.0.0.1:8788/home.js";
  const { listeners } = loadWorker({ fetchImpl: async () => fresh, cached: new Map([[url, { marker: "old" }]]) });
  const e = fetchEvent(req("/home.js"));
  listeners.fetch(e);
  assert.equal((await e.responded).marker, "fresh");
});

test("activating deletes every older cache", async () => {
  const { listeners, deleted } = loadWorker({ fetchImpl: async () => ({}), cacheKeys: ["cc-shell-v1", "cc-shell-v2", "cc-static-v3", "anything-else"] });
  let done;
  listeners.activate({ waitUntil: (p) => (done = p) });
  await done;
  assert.deepEqual(deleted.sort(), ["anything-else", "cc-shell-v1", "cc-shell-v2"]);
});

test("the server sends sw.js and static files with no-cache, and /reset-site clears the browser's saved copy", async () => {
  await withTestServer(async ({ base }) => {
    const sw = await httpRequest(base, "GET", "/sw.js");
    assert.equal(sw.status, 200);
    assert.equal(sw.headers["cache-control"], "no-cache");
    assert.equal(sw.headers["service-worker-allowed"], "/");
    const css = await httpRequest(base, "GET", "/home.css");
    assert.equal(css.headers["cache-control"], "no-cache");
    const reset = await httpRequest(base, "GET", "/reset-site");
    assert.equal(reset.status, 200);
    assert.equal(reset.headers["clear-site-data"], '"cache", "storage"');
    assert.match(reset.body, /Browser reset/);
  });
});
