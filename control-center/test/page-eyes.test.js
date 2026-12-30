/**
 * look_at_page (lib/page-eyes.js): step validation, report parsing, the text for the model, and, when a browser is on
 * this PC, a real look at a page with planted problems: the screenshot comes back, the errors, failed loads and layout
 * problems are named, the steps run, the phone size is honoured, and a URL look returns text without steps.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { DEVICES, LOOK_SHOT_TOKEN_RE, LOOK_TOOL, appendScreenshots, candidateBrowsers, describeLook, lookAndDescribe, lookAtPage, parseReport, readSteps, screenshotTokensIn, visionReview } from "../lib/page-eyes.js";

const haveBrowser = candidateBrowsers().length > 0;

test("readSteps: accepts click/type/select/wait, refuses anything else, caps the list", () => {
  assert.deepEqual(readSteps(undefined), { ok: true, steps: [] });
  assert.equal(readSteps('[{"click":"Go"},{"type":"2","into":"#a"},{"select":"x","in":"#s"},{"wait":100}]').steps.length, 4);
  assert.match(readSteps([{ expect: "x" }]).reason, /not click, type, select or wait/);
  assert.match(readSteps("nope").reason, /not valid JSON/);
  assert.equal(readSteps(Array.from({ length: 50 }, () => ({ wait: 1 }))).steps.length, 30);
});

test("parseReport reads the hidden report out of a DOM dump and tolerates entities", () => {
  const dom = '<html><body><pre id="__eyes" style="display:none">{&quot;errors&quot;:[&quot;a &lt; b&quot;],&quot;done&quot;:true}</pre></body></html>';
  assert.deepEqual(parseReport(dom), { errors: ["a < b"], done: true });
  assert.equal(parseReport("<html></html>"), null);
});

test("describeLook: names every problem, tells him to fix and look again; a clean look says so; a URL look says what it could not check", () => {
  const base = { status: "ok", url: "/x", device: "desktop", viewport: DEVICES.desktop, title: "T", text: "hello", errors: ["uncaught: boom"], warnings: [], failedLoads: ["img a.png"], issues: ["broken image: a.png"], stepFailures: ["step 1 click \"Go\": nothing with that text or selector"], injected: true };
  const t = describeLook(base, { screenshotToken: "[[file:cf_000000000000000000000000|look-desktop.png]]" });
  assert.match(t, /LOOKED AT \/x as desktop \(1100x800\)/);
  assert.match(t, /Screenshot: \[\[file:cf_0+\|look-desktop\.png\]\] \(Michael sees/);
  assert.match(t, /PAGE ERRORS \(1\):\s*\n- uncaught: boom/);
  assert.match(t, /FAILED TO LOAD \(1\):\n- img a\.png/);
  assert.match(t, /LAYOUT PROBLEMS \(1\):\s*\n- broken image/);
  assert.match(t, /STEPS THAT FAILED:\n- step 1/);
  assert.match(t, /Fix what is listed, then look again/);
  const clean = describeLook({ ...base, errors: [], failedLoads: [], issues: [], stepFailures: [] });
  assert.match(clean, /PAGE ERRORS \(0\): none/);
  assert.doesNotMatch(clean, /Fix what is listed/);
  const url = describeLook({ ...base, injected: false, errors: [], failedLoads: [], issues: [], stepFailures: [] });
  assert.match(url, /live URL: only the screenshot, title and text/);
  assert.match(describeLook({ status: "could_not_run", reason: "no browser" }), /LOOK COULD NOT RUN: no browser/);
});

test("the tool definition and the screenshot token pattern agree", () => {
  assert.equal(LOOK_TOOL.function.name, "look_at_page");
  assert.deepEqual(LOOK_TOOL.function.parameters.required, ["target"]);
  LOOK_SHOT_TOKEN_RE.lastIndex = 0;
  assert.ok(LOOK_SHOT_TOKEN_RE.test("x [[file:cf_0123456789abcdef01234567|look-phone-2.png]] y"));
  LOOK_SHOT_TOKEN_RE.lastIndex = 0;
  assert.equal(LOOK_SHOT_TOKEN_RE.test("[[file:cf_0123456789abcdef01234567|photo.png]]"), false);
});

function plantedPage() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "eyes-page-"));
  fs.writeFileSync(path.join(d, "app.js"), "document.getElementById('go').onclick=function(){document.getElementById('out').textContent='clicked ok';};\n");
  // a deferred script in the head that touches the body: fine in a real browser, and must stay fine when inlined
  fs.writeFileSync(path.join(d, "early.js"), "document.getElementById('early').textContent='deferred ran';\n");
  fs.writeFileSync(path.join(d, "index.html"), `<!doctype html><html><head><title>Planted</title><script defer src="early.js"></script><style>.wide{width:1600px}.tiny{font-size:7px}.ghost{color:#fff;background:#fff}</style></head><body>
<h1>Planted page</h1><span id=early>deferred not run</span><button id=go>Go</button><div id=out>not yet</div><input id=name placeholder="Your name">
<div class=wide>too wide</div><p class=tiny>tiny text</p><p class=ghost>invisible</p><img src="missing.png" alt="x">
<style>.pill{display:inline-flex;align-items:center;gap:6px;padding:2px 8px;border-radius:999px;background:#eef}.pill::before{content:"";width:7px;height:7px;border-radius:50%;background:#2a7}.nodot::before{content:none}
.scroll{width:300px;overflow:auto}.scroll table{border-collapse:collapse}.scroll td,.scroll th{white-space:nowrap;padding:4px 8px}.ell{display:block;width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}</style>
<span class="pill">Active</span> <span class="pill">Lead</span> <span class="pill nodot">Churned</span>
<div class=scroll><table><thead><tr><th>Name</th><th>Company</th><th>Email</th></tr></thead><tbody><tr><td>Aisha Khan</td><td>Khan and Partners Ltd</td><td>aisha@khanpartners.example</td></tr></tbody></table></div>
<span class=ell>a sentence far too long for eighty pixels</span>
<script>console.error("planted console error"); setTimeout(function(){ undefinedFn(); }, 50);</script>
<script src="app.js"></script></body></html>`);
  return d;
}

test("a real look at a planted page: screenshot, errors, failed loads, layout problems, and the steps ran", { skip: !haveBrowser && "no browser on this PC" }, async () => {
  const d = plantedPage();
  const r = await lookAtPage({ target: d, steps: [{ type: "Ann", into: "Your name" }, { click: "Go" }] });
  assert.equal(r.status, "ok", r.reason);
  assert.equal(r.png.subarray(1, 4).toString(), "PNG");
  assert.equal(r.title, "Planted");
  assert.match(r.text, /clicked ok/, "the click step ran before the look");
  assert.match(r.text, /deferred ran/, "a deferred head script keeps its timing when inlined");
  assert.ok(!r.errors.some((e) => /early|textContent/.test(e)), `no false error from the deferred script: ${JSON.stringify(r.errors)}`);
  assert.ok(r.errors.some((e) => /undefinedFn/.test(e)), JSON.stringify(r.errors));
  assert.ok(r.errors.some((e) => /planted console error/.test(e)), "console.error during load is caught because the report script is first");
  assert.ok(r.failedLoads.some((e) => /missing\.png/.test(e)), JSON.stringify(r.failedLoads));
  const issues = r.issues.join("\n");
  assert.match(issues, /wider than the screen/);
  assert.match(issues, /text too small/);
  assert.match(issues, /same colour as its background/);
  assert.match(issues, /broken image: missing\.png/);
  assert.equal(r.stepFailures.length, 0, JSON.stringify(r.stepFailures));
  // the design check's facts, measured in the page: two of three pills draw a dot; the email cell is cut by the scrolling box, the span by its ellipsis
  assert.deepEqual(r.designData.pills, { n: 3, dots: 2 });
  assert.ok(r.designData.clippedN >= 2, JSON.stringify(r.designData.clipped));
  assert.ok(r.designData.clipped.some((c) => c.col === "Email" && /^(edge|beyond)$/.test(c.how) && /^aisha@/.test(c.t)), JSON.stringify(r.designData.clipped));
  assert.ok(r.designData.clipped.some((c) => c.how === "ellipsis" && /^a sentence/.test(c.t)), JSON.stringify(r.designData.clipped));
  assert.ok(r.lint.should.some((s) => /text element\(s\) cut off at the right edge .*\(column Email\)/.test(s)), JSON.stringify(r.lint.should));
  const phone = await lookAtPage({ target: path.join(d, "index.html"), device: "phone" });
  assert.deepEqual(phone.viewport, DEVICES.phone);
  assert.match(phone.issues.join("\n"), /scrolls sideways/);
  // Windows Chrome lays a 390 px window out at 500 px: the iframe host makes the page really 390 wide (and the report still arrives)
  assert.equal(phone.hosted, true);
  assert.deepEqual(phone.measured, { w: 390, h: 844 }, "the page itself measured the device size");
  assert.equal(phone.title, "Planted");
  assert.equal(phone.png.readUInt32BE(16), 390);
  assert.ok(phone.errors.some((e) => /undefinedFn/.test(e)), "errors inside the frame still reach the report");
  assert.equal(r.hosted, false, "a desktop look is not hosted");
  const bad = await lookAtPage({ target: d, steps: [{ click: "No Such Button" }] });
  assert.match(bad.stepFailures[0], /nothing with that text/);
  fs.rmSync(d, { recursive: true, force: true });
});

test("lookAndDescribe saves the screenshot through the given saver and puts its token in the text; a missing page is explained", { skip: !haveBrowser && "no browser on this PC" }, async () => {
  const d = plantedPage();
  const saved = [];
  const text = await lookAndDescribe({ target: d }, { tenantBindKey: "t1", saveChatFile: (o) => { saved.push(o); return { id: "cf_0123456789abcdef01234567", name: o.name }; } });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].tenantBindKey, "t1");
  assert.equal(saved[0].name, "look-desktop.png");
  assert.ok(saved[0].buffer.length > 100);
  assert.match(text, /Screenshot: \[\[file:cf_0123456789abcdef01234567\|look-desktop\.png\]\]/);
  const none = await lookAndDescribe({ target: path.join(d, "nope") }, {});
  assert.match(none, /LOOK COULD NOT RUN: there is no index\.html/);
  fs.rmSync(d, { recursive: true, force: true });
});

test("the screenshots of a message are attached to the final reply unless it already shows them", () => {
  const a = "[[file:cf_0123456789abcdef01234567|look-desktop-1.png]]";
  const b = "[[file:cf_0123456789abcdef01234568|look-phone-2.png]]";
  const c = "[[file:cf_0123456789abcdef01234569|look-android-3.png]]";
  const rounds = [{ name: "look_at_page", out: `x ${a} y` }, { name: "read_file", out: b }, { name: "look_at_page", out: `${b} ${a}` }, { name: "run_android", out: `Screenshot of the phone: ${c}` }];
  assert.deepEqual(screenshotTokensIn(rounds), [a, b, c], "phone screenshots from run_android count too");
  assert.equal(appendScreenshots("Done.", [a, b]), `Done.\n\nWhat I saw (screenshots): ${a} ${b}`);
  assert.equal(appendScreenshots(`Done ${a}`, [a]), `Done ${a}`);
  assert.equal(appendScreenshots("Done.", []), "Done.");
});

test("visionReview asks a picture-capable model one question with the screenshot and returns its words; failures are a short note, never a throw", async () => {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; });
    req.on("end", () => {
      const j = JSON.parse(body);
      seen.push({ url: req.url, auth: req.headers.authorization, model: j.model, parts: j.messages[0].content.map((p) => p.type), size: /\((\d+x\d+), phone\)/.exec(j.messages[0].content[0].text)?.[1] });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: "<think>hmm</think>The header overlaps the first button at the top left." } }] }));
    });
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${srv.address().port}/v1`;
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  const out = await visionReview(png, { model: "vis", base, apiKey: "k" }, { device: "phone", viewport: DEVICES.phone });
  assert.equal(out, "The header overlaps the first button at the top left.");
  assert.deepEqual(seen[0], { url: "/v1/chat/completions", auth: "Bearer k", model: "vis", parts: ["text", "image_url"], size: "390x844" });
  assert.equal(await visionReview(png, { model: "", base }), "");
  srv.close();
  assert.match(await visionReview(png, { model: "vis", base: "http://127.0.0.1:9", timeoutMs: 3000 }), /could not be reached/);
});
