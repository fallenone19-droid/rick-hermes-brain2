import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { checkResearchUrl, readPage } from "./index";
import { scanPythonVenv } from "./license-scan";

const repoRoot = process.cwd();

test("URL policy: public http(s) only, no credentials, no private hosts, file only on opt-in", () => {
  assert.equal(checkResearchUrl("https://example.com/a").ok, true);
  for (const bad of ["ftp://example.com", "javascript:alert(1)", "http://localhost:3000", "http://127.0.0.1/", "http://10.0.0.5/", "http://192.168.1.2/", "http://172.20.1.1/", "http://169.254.169.254/latest", "http://[::1]/", "http://nas.local/", "https://user:pw@example.com/", "not a url"]) {
    assert.equal(checkResearchUrl(bad).ok, false, bad);
  }
  assert.deepEqual(checkResearchUrl("file:///tmp/x.html"), { ok: false, reason: "file_not_allowed" });
  assert.equal(checkResearchUrl("file:///tmp/x.html", { allowFile: true }).ok, true);
  assert.equal(checkResearchUrl("http://172.32.0.1/").ok, true); // outside 172.16-31
});

test("mock readPage answers without a browser, and still refuses bad URLs", () => {
  const r = readPage("https://example.com", { repoRoot, mock: true });
  assert.equal(r.mock, true);
  assert.throws(() => readPage("http://localhost/", { repoRoot, mock: true }), /private_host/);
});

const py = path.join(os.homedir(), ".rick-toolkit/venvs/research/bin/python");
const browsers = path.join(os.homedir(), ".rick-toolkit/browsers");
const ready = fs.existsSync(py) && fs.existsSync(browsers);
test("real Playwright: reads a local page (title, text, links)", { skip: !ready, timeout: 120_000 }, () => {
  const url = pathToFileURL(path.join(repoRoot, "rick/toolkit/research/fixtures/page.html")).href;
  const r = readPage(url, { repoRoot, allowFile: true });
  assert.equal(r.mock, false);
  assert.equal(r.title, "Rick test page");
  assert.match(r.text, /Etsy listings need file formats in the title/);
  assert.ok(r.links.includes("https://example.com/a"));
});
test("the research venv (Playwright + browser-use) has no copyleft package", { skip: !fs.existsSync(py) }, () => {
  assert.deepEqual(scanPythonVenv(py, repoRoot), []);
});
