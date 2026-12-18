import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { describeLook, injectProbe, inlineLocalScripts, lookAndScore, isolationFlags, lookAtProject, parseProbe, type LookResult } from "./look";
import { appendBuildScore, scoreOf, summarizeScores } from "./scores";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rick-look-test-"));

test("the probe goes first in the document (after <head>, else <html>, else the doctype, else the very start), never after the page's own scripts", () => {
  assert.match(injectProbe("<!doctype html><html><head><title>t</title></head><body><p>x</p></body></html>"), /<head><script>[\s\S]*<\/script><title>/);
  assert.match(injectProbe("<html lang=en><body><p>x</p></body></html>"), /<html lang=en><script>[\s\S]*<\/script><body>/);
  assert.match(injectProbe("<!DOCTYPE html><p>x</p>"), /^<!DOCTYPE html><script>[\s\S]*<\/script><p>x<\/p>$/);
  assert.match(injectProbe("<p>x</p>"), /^<script>[\s\S]*<\/script><p>x<\/p>$/);
});

test("the browser is cut off from the network: dead proxy, loopback not bypassed, no name resolution", () => {
  const f = isolationFlags("/tmp/p").join(" ");
  assert.match(f, /--proxy-server=http:\/\/127\.0\.0\.1:9/);
  assert.match(f, /--proxy-bypass-list=<-loopback>/);
  assert.match(f, /--host-resolver-rules=MAP \* ~NOTFOUND/);
});

test("parseProbe reads the hidden result block, tolerates HTML-escaped quotes, and returns null when it is missing or broken", () => {
  const ok = parseProbe('<body><pre id="__rick_probe" style="display: none;">{&quot;errors&quot;:[&quot;a &amp; b&quot;],&quot;controls&quot;:3,&quot;responded&quot;:2,&quot;silent&quot;:[&quot;x&quot;],&quot;title&quot;:&quot;T&quot;,&quot;textLength&quot;:10}</pre></body>');
  assert.deepEqual(ok, { title: "T", textLength: 10, visuals: 0, controls: 3, responded: 2, silent: ["x"], errors: ["a & b"] });
  assert.equal(parseProbe("<body>nothing</body>"), null);
  assert.equal(parseProbe('<pre id="__rick_probe">{not json</pre>'), null);
});

test("no index.html is a plain 'nothing to open', not a crash", () => {
  const r = lookAtProject(tmp(), tmp());
  assert.equal(r.ran, false);
  assert.match((r as { reason: string }).reason, /no index\.html/);
});

test("the wording is honest: blank pages, silent buttons and script errors are named, and it never says 'works'", () => {
  const base: Extract<LookResult, { ran: true }> = { ran: true, loaded: true, title: "", textLength: 20, visuals: 0, controls: 4, responded: 3, silent: ["Save"], errors: [], screenshotPath: "/x.png" };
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
  assert.match(r.errors.join(" "), /boom from page/);
  assert.ok(r.screenshotPath && fs.statSync(r.screenshotPath).size > 500, "a real PNG");
  assert.equal(fs.readFileSync(path.join(repo, "index.html"), "utf8"), before, "the repo copy is never modified");
});

/** A real HTTP server on a random 127.0.0.1 port, in a separate process (the browser check blocks this one while it runs); every request is logged to a file. */
async function startLoopbackServer(): Promise<{ port: number; hits: () => number; stop: () => void }> {
  const hitsFile = path.join(tmp(), "hits.txt");
  fs.writeFileSync(hitsFile, "");
  const child = spawn(process.execPath, ["-e", `const h=require("http"),fs=require("fs");h.createServer((q,r)=>{fs.appendFileSync(${JSON.stringify(hitsFile)},"x");r.end("ok");}).listen(0,"127.0.0.1",function(){console.log(this.address().port);});`], { stdio: ["ignore", "pipe", "ignore"] });
  const port = await new Promise<number>((resolve) => child.stdout!.once("data", (d) => resolve(Number(String(d).trim()))));
  return { port, hits: () => fs.readFileSync(hitsFile, "utf8").length, stop: () => child.kill() };
}
const loopbackPage = (port: number) => `<!doctype html><title>waiting</title><body><button>b</button><script>fetch("http://127.0.0.1:${port}/x",{mode:"no-cors"}).then(function(){document.title="REACHED";}).catch(function(){document.title="blocked";});</script></body>`;

test("real browser: a page that tries to reach a server on this machine's loopback gets nothing, and the server never sees a request", { skip: !hasBrowser }, async () => {
  const srv = await startLoopbackServer();
  try {
    const repo = tmp();
    fs.writeFileSync(path.join(repo, "index.html"), loopbackPage(srv.port));
    const r = lookAtProject(repo, tmp()) as Extract<LookResult, { ran: true }>;
    assert.equal(r.ran, true, JSON.stringify(r));
    assert.equal(r.title, "blocked");
    assert.equal(srv.hits(), 0, "the server saw no request at all");
  } finally {
    srv.stop();
  }
});

test("real browser: the isolation is the flags and not luck: without the proxy and resolver flags the same page reaches the server; either one alone still blocks", { skip: !hasBrowser }, async (t) => {
  const srv = await startLoopbackServer();
  try {
    const repo = tmp();
    fs.writeFileSync(path.join(repo, "index.html"), loopbackPage(srv.port));
    const without = (...prefixes: string[]) => (f: string[]) => f.filter((x) => !prefixes.some((p) => x.startsWith(p)));
    const run = (flags: (f: string[]) => string[]) => (lookAtProject(repo, tmp(), { flags }) as Extract<LookResult, { ran: true }>).title;
    // Control: an unrestricted browser reaching a loopback server is not 100% reliable when the browser is Windows Chrome started from WSL,
    // so try a few times. If it never gets through, the control cannot show anything on this machine and the test says so instead of flaking.
    let reached = false;
    for (let i = 0; i < 5 && !reached; i++) reached = run(without("--proxy-", "--host-resolver")) === "REACHED";
    if (!reached) {
      t.skip("this machine's browser could not reach even an unrestricted loopback server, so the control is meaningless here");
      return;
    }
    assert.equal(srv.hits() > 0, true);
    assert.equal(run(without("--proxy-")), "blocked", "the resolver rule alone blocks");
    assert.equal(run(without("--host-resolver")), "blocked", "the dead proxy alone blocks");
  } finally {
    srv.stop();
  }
});

test("real browser: a dropdown counts as responsive when changing it changes the page, and a click-only select is not reported silent", { skip: !hasBrowser }, () => {
  const repo = tmp();
  fs.writeFileSync(path.join(repo, "index.html"), '<!doctype html><title>s</title><body><select id="op" onchange="document.getElementById(\'o\').textContent=this.value"><option>+</option><option>-</option><option>*</option></select><div id="o">+</div><button>idle</button></body>');
  const r = lookAtProject(repo, tmp()) as Extract<LookResult, { ran: true }>;
  assert.equal(r.ran, true, JSON.stringify(r));
  assert.equal(r.controls, 2);
  assert.equal(r.responded, 1);
  assert.deepEqual(r.silent, ["idle"]);
});

test("old screenshots are pruned so the folder cannot grow without limit", { skip: !hasBrowser }, () => {
  const repo = tmp();
  fs.writeFileSync(path.join(repo, "index.html"), "<!doctype html><title>p</title><body>hello<button>b</button></body>");
  const out = tmp();
  for (let i = 0; i < 25; i++) fs.writeFileSync(path.join(out, `look-${1000 + i}.png`), "x");
  lookAtProject(repo, out);
  const left = fs.readdirSync(out).filter((f) => /^look-\d+\.png$/.test(f));
  assert.ok(left.length <= 20, `kept ${left.length}`);
});

test("scores: one line per build, counts only; totals add up; a damaged line is skipped", () => {
  const file = path.join(tmp(), "scores.jsonl");
  const okResult = { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [{ status: "A", path: "index.html" }], addedLines: 10, tail: "", commitSha: "abc", testCmd: "npm test", testsPassed: true, testTail: null, repairTurns: 1 };
  const look: LookResult = { ran: true, loaded: true, title: "", textLength: 5, visuals: 0, controls: 2, responded: 2, silent: [], errors: [], screenshotPath: null };
  appendBuildScore(file, scoreOf("job-a", okResult, look));
  appendBuildScore(file, scoreOf("job-b", { ...okResult, testsPassed: false, filesChanged: [{ status: "A", path: ".aider.chat.history.md" }] }, { ...look, errors: ["x"] }));
  appendBuildScore(file, scoreOf("job-c", { ok: false, refusalReason: "bwrap_unavailable", detail: "" }, undefined));
  fs.appendFileSync(file, "{broken\n");
  assert.deepEqual(summarizeScores(file), { builds: 3, wroteCode: 1, testsPassed: 1, viewable: 1, checkedInBrowser: 2, answersChecked: 0, answersRight: 0 });
  const first = JSON.parse(fs.readFileSync(file, "utf8").split("\n")[0]!);
  assert.deepEqual(Object.keys(first).sort(), ["acceptance", "acceptanceCases", "acceptancePassed", "at", "built", "controls", "jobFolder", "repairTurns", "responded", "scriptErrors", "testsPassed", "viewable", "wroteCode"]);
  assert.equal(summarizeScores(path.join(tmp(), "none.jsonl")).builds, 0);
});

test("local script files are pasted inline in the probe copy only; a path outside the project, a URL and a module are left alone", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "app.js"), 'var a = "</script>";');
  const html = '<script src="app.js"></script><script src="https://x.test/a.js"></script><script src="../evil.js"></script><script type="module" src="app.js"></script>';
  const out = inlineLocalScripts(html, dir);
  assert.match(out, /<script data-src="app\.js">var a = "<\\\/script>";<\/script>/);
  assert.match(out, /src="https:\/\/x\.test\/a\.js"/);
  assert.match(out, /src="\.\.\/evil\.js"/);
  assert.match(out, /<script type="module" src="app\.js">/);
});

test("the run script's wiring: a good build is looked at and scored; a failed build is only scored; a look that throws-by-returning ran:false still scores", () => {
  const base = tmp();
  const jobs = path.join(base, "job-repos");
  const repo = path.join(jobs, "calc");
  fs.mkdirSync(repo, { recursive: true });
  const good = { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [{ status: "A", path: "index.html" }], addedLines: 3, tail: "", commitSha: "a", testCmd: null, testsPassed: null, testTail: null };
  const seen: string[] = [];
  const fake = (r: string, out: string): LookResult => (seen.push(`${r}|${out}`), { ran: true, loaded: true, title: "", textLength: 4, visuals: 0, controls: 1, responded: 1, silent: [], errors: [], screenshotPath: null });
  const a = lookAndScore({ repoPath: repo, jobsRepoRoot: jobs, result: good, look: fake });
  assert.equal(a.look?.ran, true);
  assert.match(a.lookNote ?? "", /I opened it in a real browser/);
  assert.deepEqual(seen, [`${repo}|${path.join(base, "build-looks")}`]);
  const b = lookAndScore({ repoPath: repo, jobsRepoRoot: jobs, result: { ok: false, refusalReason: "bwrap_unavailable", detail: "" }, look: fake });
  assert.deepEqual(b, {});
  assert.equal(seen.length, 1, "no look for a failed build");
  lookAndScore({ repoPath: repo, jobsRepoRoot: jobs, result: good, look: () => ({ ran: false, reason: "no browser" }) });
  assert.deepEqual(summarizeScores(path.join(base, "build-scores.jsonl")), { builds: 3, wroteCode: 2, testsPassed: 0, viewable: 1, checkedInBrowser: 1, answersChecked: 0, answersRight: 0 });
});

test("real browser: with file access NOT widened, a page cannot read a sibling local file, yet an error in a separate script file still shows its real message", { skip: !hasBrowser }, () => {
  const repo = tmp();
  fs.writeFileSync(path.join(repo, "secret.txt"), "TOP-SECRET-LOCAL-CONTENT");
  fs.writeFileSync(path.join(repo, "index.html"), '<!doctype html><title>t</title><body><button>b</button><script src="app.js"></script></body>');
  fs.writeFileSync(path.join(repo, "app.js"), 'fetch("secret.txt").then(function(r){return r.text();}).then(function(t){document.title="READ:"+t;}).catch(function(){document.title="denied";}); setTimeout(function(){ throw new Error("real message"); }, 30);');
  const r = lookAtProject(repo, tmp()) as Extract<LookResult, { ran: true }>;
  assert.equal(r.ran, true, JSON.stringify(r));
  assert.equal(r.title, "denied");
  assert.match(r.errors.join(" "), /real message/);
});

test("real browser: a page that only draws on a canvas is not called blank", { skip: !hasBrowser }, () => {
  const repo = tmp();
  fs.writeFileSync(path.join(repo, "index.html"), '<!doctype html><title>game</title><body><canvas id="c" width="100" height="100"></canvas><script>var x=document.getElementById("c").getContext("2d");x.fillRect(0,0,50,50);</script></body>');
  const r = lookAtProject(repo, tmp()) as Extract<LookResult, { ran: true }>;
  assert.equal(r.ran, true, JSON.stringify(r));
  assert.equal(r.loaded, true);
  assert.equal(r.visuals, 1);
});

test("a look that throws is turned into 'could not look' and the build is still scored", () => {
  const base = tmp();
  const jobs = path.join(base, "job-repos");
  const good = { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [{ status: "A", path: "index.html" }], addedLines: 1, tail: "", commitSha: "a", testCmd: null, testsPassed: null, testTail: null };
  const out = lookAndScore({ repoPath: path.join(jobs, "x"), jobsRepoRoot: jobs, result: good, look: () => { throw new Error("browser exploded"); } });
  assert.deepEqual(out.look, { ran: false, reason: "browser exploded" });
  assert.equal(summarizeScores(path.join(base, "build-scores.jsonl")).builds, 1);
});

test("real browser: an error thrown while the page first loads (the common way a build is broken) is caught, in an inline script and in a separate file", { skip: !hasBrowser }, () => {
  const repo = tmp();
  fs.writeFileSync(path.join(repo, "index.html"), '<!doctype html><html><head><title>t</title></head><body><p>hello</p><button>b</button><script>undefinedFunctionOnLoad();</script><script src="app.js"></script></body></html>');
  fs.writeFileSync(path.join(repo, "app.js"), 'var x = null; x.property.read;');
  const r = lookAtProject(repo, tmp()) as Extract<LookResult, { ran: true }>;
  assert.equal(r.ran, true, JSON.stringify(r));
  const errs = r.errors.join(" | ");
  assert.match(errs, /undefinedFunctionOnLoad is not defined/);
  assert.match(errs, /null/);
  assert.match(describeLook(r), /script errors: /);
});

test("real browser: a blank page is reported blank, and the reply tells Michael not to trust it", { skip: !hasBrowser }, () => {
  const repo = tmp();
  fs.writeFileSync(path.join(repo, "index.html"), "<!doctype html><html><head><title>empty</title></head><body></body></html>");
  const r = lookAtProject(repo, tmp()) as Extract<LookResult, { ran: true }>;
  assert.equal(r.ran, true, JSON.stringify(r));
  assert.equal(r.loaded, false);
  assert.match(describeLook(r), /blank — do not trust/);
});

test("real browser: a page whose script crashes before drawing anything is blank AND reports the crash", { skip: !hasBrowser }, () => {
  const repo = tmp();
  fs.writeFileSync(path.join(repo, "index.html"), '<!doctype html><html><head></head><body><div id="app"></div><script>document.getElementById("app").innerHTML = missing.value;</script></body></html>');
  const r = lookAtProject(repo, tmp()) as Extract<LookResult, { ran: true }>;
  assert.equal(r.ran, true, JSON.stringify(r));
  assert.equal(r.loaded, false);
  assert.match(r.errors.join(" "), /missing is not defined/);
});
