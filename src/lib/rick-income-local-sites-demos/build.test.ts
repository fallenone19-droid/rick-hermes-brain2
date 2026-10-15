import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildLocalSiteDemos, defaultOutputDir, isFixtureResearch, loadResearchBundle } from "./build.js";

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

test("real-prospect research builds into the gitignored demos-private folder by default", () => {
  const repoRoot = "/repo";
  const fixture = "/repo/rick/income/local-sites-demos/research/prospects.fixture.json";
  const priv = "/repo/rick/income/local-sites-demos/research/prospects.private.json";
  assert.equal(isFixtureResearch(fixture), true);
  assert.equal(isFixtureResearch(priv), false);
  assert.equal(isFixtureResearch("/anywhere/else.json"), false);
  assert.equal(defaultOutputDir(repoRoot, {}, fixture), path.join(repoRoot, "rick/income/local-sites-demos/demos"));
  assert.equal(defaultOutputDir(repoRoot, {}, priv), path.join(repoRoot, "rick/income/local-sites-demos/demos-private"));
  assert.equal(defaultOutputDir(repoRoot, {}, "/tmp/override.json"), path.join(repoRoot, "rick/income/local-sites-demos/demos-private"));
  // an explicit output folder still wins
  assert.equal(defaultOutputDir(repoRoot, { RICK_LOCAL_SITES_DEMOS_OUT: "/tmp/x" }, priv), path.resolve("/tmp/x"));
});

test("a build from a non-fixture research file writes under demos-private and is marked confidential", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "local-sites-private-"));
  const fixture = path.join(process.cwd(), "rick/income/local-sites-demos/research/prospects.fixture.json");
  const priv = path.join(root, "rick/income/local-sites-demos/research/prospects.private.json");
  fs.mkdirSync(path.dirname(priv), { recursive: true });
  fs.copyFileSync(fixture, priv);
  const result = buildLocalSiteDemos({ repoRoot: root, env: {} });
  assert.equal(result.status, "OK");
  assert.equal(result.outputDir, path.join(root, "rick/income/local-sites-demos/demos-private"));
  assert.ok(!fs.existsSync(path.join(root, "rick/income/local-sites-demos/demos")));
  const manifest = JSON.parse(fs.readFileSync(path.join(result.outputDir, "manifest.json"), "utf8"));
  assert.equal(manifest.confidential, true);
  fs.rmSync(root, { recursive: true, force: true });
});
