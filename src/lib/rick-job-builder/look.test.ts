import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { describeLook, injectProbe, isolationFlags, lookAtProject, parseProbe, type LookResult } from "./look";
import { appendBuildScore, scoreOf, summarizeScores } from "./scores";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rick-look-test-"));

test("the probe goes before </body>, or at the end when there is none; the original page is untouched", () => {
  assert.match(injectProbe("<html><body><p>x</p></body></html>"), /<p>x<\/p><script>[\s\S]*<\/script><\/body>/);
  assert.match(injectProbe("<p>x</p>"), /^<p>x<\/p>\n<script>/);
});

test("the browser is cut off from the network: dead proxy, loopback not bypassed, no name resolution", () => {
  const f = isolationFlags("/tmp/p").join(" ");
  assert.match(f, /--proxy-server=http:\/\/127\.0\.0\.1:9/);
  assert.match(f, /--proxy-bypass-list=<-loopback>/);
  assert.match(f, /--host-resolver-rules=MAP \* ~NOTFOUND/);
});

test("parseProbe reads the hidden result block, tolerates HTML-escaped quotes, and returns null when it is missing or broken", () => {
  const ok = parseProbe('<body><pre id="__rick_probe" style="display: none;">{&quot;errors&quot;:[&quot;a &amp; b&quot;],&quot;controls&quot;:3,&quot;responded&quot;:2,&quot;silent&quot;:[&quot;x&quot;],&quot;title&quot;:&quot;T&quot;,&quot;textLength&quot;:10}</pre></body>');
  assert.deepEqual(ok, { title: "T", textLength: 10, controls: 3, responded: 2, silent: ["x"], errors: ["a & b"] });
  assert.equal(parseProbe("<body>nothing</body>"), null);
  assert.equal(parseProbe('<pre id="__rick_probe">{not json</pre>'), null);
});

test("no index.html is a plain 'nothing to open', not a crash", () => {
  const r = lookAtProject(tmp(), tmp());
  assert.equal(r.ran, false);
  assert.match((r as { reason: string }).reason, /no index\.html/);
});

test("the wording is honest: blank pages, silent buttons and script errors are named, and it never says 'works'", () => {
  const base = { ran: true, loaded: true, title: "", textLength: 20, controls: 4, responded: 3, silent: ["Save"], errors: [], screenshotPath: "/x.png" } as const;
  assert.match(describeLook({ ...base, loaded: false }), /blank — do not trust/);
  const line = describeLook(base);
  assert.match(line, /3 of 4 buttons and controls changed the page/);
  assert.match(line, /nothing visible happened for: Save/);
  assert.match(line, /no script errors/);
  assert.match(line, /Screenshot attached/);
  assert.doesNotMatch(line, /(?<!proof )it works|is working|all good/i);
  assert.match(describeLook({ ...base, errors: ["Uncaught Error: boom (app.js:2)"] }), /script errors: Uncaught Error: boom/);
  assert.match(describeLook({ ran: false, reason: "no browser" }), /could not open it in a browser.*no browser/);
  assert.equal(describeLook(undefined), "");
});

// Real browser. Skipped (not failed) on a machine with none, so the suite still runs there.
const hasBrowser = ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"].some((p) => fs.existsSync(p)) || !!process.env.RICK_LOOK_BROWSER;
test("real browser: finds a script error, a silent button and a working button, takes a screenshot, and leaves the repo untouched", { skip: !hasBrowser }, () => {
  const repo = tmp();
  fs.writeFileSync(path.join(repo, "index.html"), '<!doctype html><title>Fix</title><body><div id="d">0</div><button onclick="document.getElementById(\'d\').textContent=\'5\'">five</button><button>idle</button><script src="app.js"></script></body>');
  fs.writeFileSync(path.join(repo, "app.js"), 'setTimeout(function(){ throw new Error("boom from page"); }, 50);');
  const before = fs.readFileSync(path.join(repo, "index.html"), "utf8");
  const out = tmp();
  const r = lookAtProject(repo, out) as Extract<LookResult, { ran: true }>;
  assert.equal(r.ran, true, JSON.stringify(r));
  assert.equal(r.loaded, true);
  assert.equal(r.controls, 2);
  assert.equal(r.responded, 1);
  assert.deepEqual(r.silent, ["idle"]);
  assert.match(r.errors.join(" "), /boom from page \(app\.js:1\)/);
  assert.ok(r.screenshotPath && fs.statSync(r.screenshotPath).size > 500, "a real PNG");
  assert.equal(fs.readFileSync(path.join(repo, "index.html"), "utf8"), before, "the repo copy is never modified");
});

test("real browser: a page that tries to reach this machine's own loopback gets nothing", { skip: !hasBrowser }, () => {
  const repo = tmp();
  fs.writeFileSync(path.join(repo, "index.html"), '<!doctype html><title>waiting</title><body><button>b</button><script>fetch("http://127.0.0.1:8788/api/health",{mode:"no-cors"}).then(function(){document.title="REACHED";}).catch(function(){document.title="blocked";});</script></body>');
  const r = lookAtProject(repo, tmp()) as Extract<LookResult, { ran: true }>;
  assert.equal(r.ran, true, JSON.stringify(r));
  assert.equal(r.title, "blocked");
});

test("scores: one line per build, counts only; totals add up; a damaged line is skipped", () => {
  const file = path.join(tmp(), "scores.jsonl");
  const okResult = { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [{ status: "A", path: "index.html" }], addedLines: 10, tail: "", commitSha: "abc", testCmd: "npm test", testsPassed: true, testTail: null, repairTurns: 1 };
  const look: LookResult = { ran: true, loaded: true, title: "", textLength: 5, controls: 2, responded: 2, silent: [], errors: [], screenshotPath: null };
  appendBuildScore(file, scoreOf("job-a", okResult, look));
  appendBuildScore(file, scoreOf("job-b", { ...okResult, testsPassed: false, filesChanged: [{ status: "A", path: ".aider.chat.history.md" }] }, { ...look, errors: ["x"] }));
  appendBuildScore(file, scoreOf("job-c", { ok: false, refusalReason: "bwrap_unavailable", detail: "" }, undefined));
  fs.appendFileSync(file, "{broken\n");
  assert.deepEqual(summarizeScores(file), { builds: 3, wroteCode: 1, testsPassed: 1, viewable: 1, checkedInBrowser: 2 });
  const first = JSON.parse(fs.readFileSync(file, "utf8").split("\n")[0]!);
  assert.deepEqual(Object.keys(first).sort(), ["at", "built", "controls", "jobFolder", "repairTurns", "responded", "scriptErrors", "testsPassed", "viewable", "wroteCode"]);
  assert.equal(summarizeScores(path.join(tmp(), "none.jsonl")).builds, 0);
});
