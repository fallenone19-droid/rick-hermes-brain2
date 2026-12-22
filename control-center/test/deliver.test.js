/**
 * deliver (lib/deliver.js): a web folder is copied to the deliveries site without node_modules, zipped and attached, recorded,
 * and the card carries the Try-it link, the file tokens and what was tested; `tested` is required; an Android project
 * without an APK says to build first; the routes list deliveries, serve the site, default to index.html and never leave
 * the site folder.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.CONTROL_CENTER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "deliver-data-"));
process.env.CC_PUBLIC_URL = "http://cc.test:8788";
const { DELIVERY_CSP, DELIVER_TOOL, collectSourceEntries, deliverProject, describeDelivery, detectDeliveryKind, listDeliveries, publicBase, serveDelivery } = await import("../lib/deliver.js");

const fakeRes = () => { const r = { status: 0, headers: null, body: null, writeHead(s, h) { r.status = s; r.headers = h; }, end(b) { r.body = b; } }; return r; };
const saved = [];
const save = ({ name, buffer }) => { saved.push({ name, size: buffer.length }); return { id: `cf_${String(saved.length).padStart(24, "0")}`, name }; };

test("a web page is delivered: site copied (no node_modules), zip attached, record written, card complete", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "deliver-web-"));
  fs.writeFileSync(path.join(d, "index.html"), "<h1>Tip calc</h1><script src=app.js></script>");
  fs.writeFileSync(path.join(d, "app.js"), "console.log(1)");
  fs.mkdirSync(path.join(d, "node_modules", "x"), { recursive: true }); fs.writeFileSync(path.join(d, "node_modules", "x", "i.js"), "x");
  fs.writeFileSync(path.join(d, ".env"), "SECRET=1");
  assert.equal(detectDeliveryKind(d), "web");
  const r = await deliverProject({ folder: d, title: "Tip calculator", tested: "node --test: 4 passed; looked at it on desktop and phone, no errors" }, { tenantBindKey: "t", saveChatFile: save });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.tryUrl, `http://cc.test:8788/deliveries/${r.id}/`);
  assert.ok(fs.existsSync(path.join(r.home, "site", "index.html")));
  assert.ok(!fs.existsSync(path.join(r.home, "site", "node_modules")), "node_modules left out");
  assert.ok(!fs.existsSync(path.join(r.home, "site", ".env")), "secrets file left out");
  assert.equal(saved.length, 1); assert.match(saved[0].name, /tip-calculator\.zip$/);
  assert.match(r.card, /📦 \*\*Tip calculator\*\*/); assert.match(r.card, /Try it: \[open it\]\(http:\/\/cc\.test:8788\/deliveries\/dl_/); assert.match(r.card, /Download: tip-calculator\.zip \([^)]*2 files\) \[\[file:cf_0+1\|tip-calculator\.zip\]\]/); assert.match(r.card, /What I tested: node --test: 4 passed/); assert.match(r.card, /Run it yourself: open index\.html/);
  assert.match(describeDelivery(r), /^DELIVERED \(web, dl_[a-z0-9]+\)\. Put this card at the END/);
  const list = listDeliveries();
  assert.equal(list[0].id, r.id); assert.equal(list[0].tested, "node --test: 4 passed; looked at it on desktop and phone, no errors"); assert.doesNotMatch(JSON.stringify(list[0].files), /\[\[file:/);
  // the routes
  const page = fakeRes(); assert.equal(serveDelivery({}, page, "/deliveries"), true); assert.equal(page.status, 200); assert.match(page.body, /Tip calculator[\s\S]*Try it/);
  const site = fakeRes(); assert.equal(serveDelivery({}, site, `/deliveries/${r.id}/`), true); assert.equal(site.status, 200); assert.match(site.headers["Content-Type"], /text\/html/); assert.match(String(site.body), /Tip calc/);
  assert.equal(site.headers["Content-Security-Policy"], DELIVERY_CSP, "a delivered page runs in a sandboxed origin");
  assert.match(DELIVERY_CSP, /^sandbox /); assert.doesNotMatch(DELIVERY_CSP, /allow-same-origin/);
  const badEsc = fakeRes(); assert.equal(serveDelivery({}, badEsc, `/deliveries/${r.id}/%`), true); assert.equal(badEsc.status, 404, "a bad percent escape is not found, not a crash");
  const badEsc2 = fakeRes(); serveDelivery({}, badEsc2, `/deliveries/${r.id}/%E0%A4%A`); assert.equal(badEsc2.status, 404);
  const js = fakeRes(); serveDelivery({}, js, `/deliveries/${r.id}/app.js`); assert.match(js.headers["Content-Type"], /javascript/);
  const out = fakeRes(); serveDelivery({}, out, `/deliveries/${r.id}/../../index.json`); assert.equal(out.status, 404);
  const enc = fakeRes(); serveDelivery({}, enc, `/deliveries/${r.id}/%2e%2e/%2e%2e/index.json`); assert.equal(enc.status, 404);
  const none = fakeRes(); serveDelivery({}, none, `/deliveries/${r.id}/nope.html`); assert.equal(none.status, 404);
  assert.equal(serveDelivery({}, fakeRes(), "/deliveries/not-an-id"), false);
});

test("tested is required; a missing folder is refused; an Android project without an APK says to build first", async () => {
  const r = await deliverProject({ folder: "/nope/x", title: "x", tested: "y" }, {});
  assert.match(describeDelivery(r), /NOT MADE: no such folder/);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "deliver-and-"));
  fs.writeFileSync(path.join(d, "settings.gradle.kts"), ""); fs.mkdirSync(path.join(d, "app")); fs.writeFileSync(path.join(d, "app", "build.gradle.kts"), 'applicationId = "com.x.y"');
  assert.match(describeDelivery(await deliverProject({ folder: d, title: "App", tested: "" }, {})), /tested is required/);
  const a = await deliverProject({ folder: d, title: "App", tested: "built and ran on the phone" }, { tenantBindKey: "t", saveChatFile: save });
  assert.equal(a.kind, "android"); assert.match(a.card, /no APK yet: build_android first/); assert.doesNotMatch(a.card, /Try it/); assert.match(a.card, /app id com\.x\.y/);
  assert.equal(DELIVER_TOOL.function.parameters.required.join(","), "folder,title,tested");
  assert.equal(publicBase({ PORT: "8790", CC_TAILSCALE_IP: "100.1.2.3" }), "http://100.1.2.3:8790");
});

test("review fixes: secret-ish files stay out of the site and the zip; a venv does not break the zip; backend kinds get no served copy; a damaged index is kept aside", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "deliver-sec-"));
  fs.writeFileSync(path.join(d, "index.html"), "<p>x</p>");
  for (const f of [".env.local", "id_rsa", "credentials.json", "server.pem", ".npmrc", "my-secrets.txt"]) fs.writeFileSync(path.join(d, f), "KEY=secret");
  fs.mkdirSync(path.join(d, "venv", "lib"), { recursive: true }); fs.writeFileSync(path.join(d, "venv", "lib", "big.bin"), Buffer.alloc(30 * 1024 * 1024));
  const entries = collectSourceEntries(d);
  assert.deepEqual(entries.map((e) => e.path), ["index.html"], "only the page: no secrets, no venv");
  const r = await deliverProject({ folder: d, title: "Sec", tested: "t" }, { tenantBindKey: "t", saveChatFile: save });
  assert.equal(r.ok, true, r.reason);
  for (const f of [".env.local", "id_rsa", "credentials.json", "server.pem", ".npmrc", "my-secrets.txt", "venv"]) assert.ok(!fs.existsSync(path.join(r.home, "site", f)), `${f} must not be served`);
  const env = fakeRes(); serveDelivery({}, env, `/deliveries/${r.id}/.env.local`); assert.equal(env.status, 404);
  const be = fs.mkdtempSync(path.join(os.tmpdir(), "deliver-node-"));
  fs.writeFileSync(path.join(be, "package.json"), JSON.stringify({ scripts: { start: "node s.js" } })); fs.writeFileSync(path.join(be, "s.js"), "");
  const rb = await deliverProject({ folder: be, title: "Api", tested: "t" }, { tenantBindKey: "t", saveChatFile: save });
  assert.equal(rb.kind, "node-app"); assert.equal(rb.tryUrl, ""); assert.ok(!fs.existsSync(path.join(rb.home, "site")), "a backend is not served as a page");
  const idx = path.join(process.env.CONTROL_CENTER_DATA_DIR, "deliveries", "index.json");
  const before = listDeliveries().length;
  fs.writeFileSync(idx, "{not json");
  assert.deepEqual(listDeliveries(), []);
  assert.ok(fs.readdirSync(path.dirname(idx)).some((f) => f.startsWith("index.json.corrupt-")), "the damaged list is kept aside");
  fs.writeFileSync(idx, JSON.stringify([null, { id: "dl_ok", title: "<b>x</b>", kind: "web", tested: "t", files: [], at: "2026-12-22T00:00:00Z" }]));
  const page = fakeRes(); serveDelivery({}, page, "/deliveries"); assert.equal(page.status, 200); assert.match(page.body, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.ok(before >= 2);
  assert.equal(publicBase({ PORT: "8788" }).startsWith("http://"), true);
});
