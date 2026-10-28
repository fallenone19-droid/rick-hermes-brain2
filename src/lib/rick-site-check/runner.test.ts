import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { listHtmlFiles, readSite, runSiteCheck, serveFolder, toolEnv, toolsDir, toolsReady } from "./runner";

const GOOD = path.join(__dirname, "fixtures", "good-site");
const tools = toolsDir();
const ready = toolsReady(tools).ok && fs.existsSync(path.join(os.homedir(), ".cache", "ms-playwright"));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "site-check-"));
const LOREM = ["lorem", "ipsum dolor sit amet"].join(" ");

test("the pages are found (home page first), read and checked for broken links without any browser", () => {
  const files = listHtmlFiles(GOOD);
  assert.deepEqual(files, ["index.html", "contact.html", "thanks.html"]);
  const site = readSite(GOOD);
  assert.equal(site.pages.length, 3);
  assert.deepEqual(site.broken, []);
  assert.deepEqual(site.externalActions, []);
});

test("a site with a broken link, a missing image, an external form and a payment script is read as such", () => {
  const dir = tmp();
  try {
    fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><html lang="en"><head><title>A fine page title here</title><meta name="viewport" content="width=device-width"><script src="https://js.stripe.com/v3/"></script></head><body><h1>Hi</h1><a href="nope.html">x</a><img src="missing.png" alt="m"><form action="https://pay.example.org/charge" method="post"><input name="a"></form></body></html>`);
    const site = readSite(dir);
    assert.deepEqual(site.broken.map((b) => b.href).sort(), ["missing.png", "nope.html"]);
    assert.equal(site.externalActions.length, 2);
    assert.match(site.externalActions.join("\n"), /form posts to https:\/\/pay\.example\.org\/charge/);
    assert.match(site.externalActions.join("\n"), /loads https:\/\/js\.stripe\.com/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the local server serves the folder's files, answers 404 for a missing file and never serves a file outside the folder", async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "index.html"), "<h1>home</h1>");
  fs.writeFileSync(path.join(path.dirname(dir), "secret-outside.txt"), "private");
  const s = await serveFolder(dir);
  try {
    assert.equal(await (await fetch(`${s.url}/`)).text(), "<h1>home</h1>");
    assert.equal((await fetch(`${s.url}/missing.html`)).status, 404);
    const escape = await fetch(`${s.url}/..%2Fsecret-outside.txt`);
    assert.equal(escape.status, 404);
    assert.notEqual(await escape.text(), "private");
  } finally {
    await s.close();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(path.join(path.dirname(dir), "secret-outside.txt"), { force: true });
  }
});

test("without the tools installed the check says what to run instead of grading without them", async () => {
  const empty = tmp();
  try {
    assert.equal(toolsReady(empty).ok, false);
    assert.match(toolsReady(empty).why, /npm ci/);
    await assert.rejects(runSiteCheck({ dir: GOOD, outDir: path.join(empty, "out"), tools: empty }), /run "npm ci" in/);
    const noBrowser = await runSiteCheck({ dir: GOOD, outDir: path.join(empty, "out2"), tools: empty, browser: false, lighthouse: false });
    assert.equal(noBrowser.grade.grade, "FAIL", "with no browser and no Lighthouse run the phone line fails: it is never passed unchecked");
    assert.match(noBrowser.grade.lines.find((l) => l.id === "MUST 3")!.evidence, /did not run/);
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test("toolEnv adds the Chromium libraries folder when it exists and leaves the environment alone otherwise", () => {
  const libs = tmp();
  assert.equal(toolEnv({ RICK_SITE_CHROME_LIBS: libs, PATH: "/usr/bin" } as unknown as NodeJS.ProcessEnv).LD_LIBRARY_PATH, libs);
  assert.equal(toolEnv({ RICK_SITE_CHROME_LIBS: path.join(libs, "nope"), HOME: libs, PATH: "/usr/bin" } as unknown as NodeJS.ProcessEnv).LD_LIBRARY_PATH, undefined);
  fs.rmSync(libs, { recursive: true, force: true });
});

test("THE REAL TOOLS: the good site grades A-ready (Lighthouse on phone and desktop, screenshots, no sideways scroll); a bad site fails with each exact miss", { skip: !ready, timeout: 280_000 }, async () => {
  const out = tmp();
  try {
    const good = await runSiteCheck({ dir: GOOD, outDir: path.join(out, "good"), pages: ["index.html", "contact.html"] });
    assert.equal(good.grade.grade, "A-ready", good.grade.misses.join(" | "));
    assert.equal(good.check.lighthouse!.length, 4);
    const contact = good.check.browser!.find((b) => b.page === "contact.html" && b.width >= 1000)!;
    assert.deepEqual(contact.formCheck, { forms: 1, submitted: 1, problems: [] }, "the contact form was filled, submitted and landed on thanks.html");
    assert.ok(good.check.lighthouse!.every((l) => l.contrastFailures === 0));
    assert.ok(good.check.lighthouse!.every((l) => l.performance >= 90 && l.accessibility >= 90 && l.bestPractices >= 90 && l.seo >= 90));
    for (const b of good.check.browser!) {
      assert.ok(fs.statSync(b.screenshot).size > 2000, `${b.screenshot} is a real image`);
      assert.equal(b.overflowX, false);
    }
    assert.deepEqual(fs.readdirSync(tools).filter((n) => /^[A-Za-z]:|lighthouse\./.test(n)), [], "Lighthouse leaves no browser profile folder in the tools folder");
    assert.match(fs.readFileSync(path.join(out, "good", "site-check.md"), "utf8"), /# Site check: A-ready/);

    const bad = path.join(out, "bad-site");
    fs.mkdirSync(bad);
    fs.writeFileSync(
      path.join(bad, "index.html"),
      `<!doctype html><html><head><title>x</title></head><body><h1>One</h1><h1>Two</h1><p style="font-size:8px">${LOREM}</p><div style="width:1200px;height:20px;background:#ccc"></div><img src="logo.png"><a href="gone.html">Gone</a><form action="https://pay.example.org/charge" method="post"><input name="card"></form><script>throw new Error("boom")</script></body></html>`,
    );
    const r = await runSiteCheck({ dir: bad, outDir: path.join(out, "bad"), lighthouse: false });
    assert.equal(r.grade.grade, "FAIL");
    const evidence = (id: string) => r.grade.lines.find((l) => l.id === id)!.evidence;
    assert.match(evidence("MUST 2"), /placeholder text in index\.html: lorem ipsum/);
    assert.match(evidence("MUST 3"), /scrolls sideways on a phone/);
    assert.match(evidence("MUST 3"), /text too small \(index\.html at 390px: 8px\)/);
    for (const part of ["2 h1 headings", "no lang", "1 image(s) without alt", "1 form field(s) without a label", "gone.html"]) assert.ok(evidence("MUST 4").includes(part), `${part} in ${evidence("MUST 4")}`);
    assert.ok(r.check.browser!.some((b) => b.consoleErrors.some((e) => /boom/.test(e))), "the thrown script error is seen");
    assert.ok(r.check.browser!.some((b) => b.failedRequests.length > 0), "the missing logo.png is a failed request");
    assert.match(evidence("MUST 5"), /form posts to https:\/\/pay\.example\.org\/charge/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
