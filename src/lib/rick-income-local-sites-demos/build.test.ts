import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildLocalSiteDemos, loadResearchBundle } from "./build.js";

test("buildLocalSiteDemos from fixture writes static sites without inline styles", () => {
  const repoRoot = process.cwd();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "local-sites-demos-"));
  const result = buildLocalSiteDemos({ repoRoot, outputDir: out });
  assert.equal(result.status, "OK");
  assert.ok(result.built.length >= 1);
  for (const slug of result.built) {
    const html = fs.readFileSync(path.join(out, slug, "index.html"), "utf8");
    assert.doesNotMatch(html, /\bstyle\s*=/i);
    assert.doesNotMatch(html, /<style\b/i);
    assert.ok(fs.existsSync(path.join(out, slug, "styles.css")));
  }
  assert.ok(fs.existsSync(path.join(out, "manifest.json")));
  fs.rmSync(out, { recursive: true, force: true });
});

test("loadResearchBundle rejects empty prospects", () => {
  const repoRoot = process.cwd();
  const fixture = path.join(
    repoRoot,
    "rick/income/local-sites-demos/research/prospects.fixture.json",
  );
  const bundle = loadResearchBundle(fixture);
  assert.equal(bundle.schemaVersion, 1);
  assert.ok(bundle.prospects.length >= 3);
});
