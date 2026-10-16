import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildLocalCsCore,
  defaultOutputDir,
  isFixtureClients,
  loadClientsBundle,
  resolveClientsPath,
} from "./build.js";
import { runQualityCheck } from "./quality.js";

test("fixture bundle validates and passes quality", () => {
  const repoRoot = process.cwd();
  const fixture = resolveClientsPath(repoRoot, {});
  assert.equal(isFixtureClients(fixture), true);
  const bundle = loadClientsBundle(fixture);
  assert.ok(bundle.clients.length >= 1);
  for (const client of bundle.clients) {
    const q = runQualityCheck(client);
    assert.equal(q.status, "PASS", JSON.stringify(q.checks.filter((c) => !c.pass)));
  }
});

test("buildLocalCsCore writes widget tree without inline styles", () => {
  const repoRoot = process.cwd();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "local-cs-core-"));
  const result = buildLocalCsCore({ repoRoot, outputDir: out });
  assert.equal(result.status, "OK");
  assert.ok(result.built.length >= 1);
  for (const slug of result.built) {
    const html = fs.readFileSync(path.join(out, slug, "index.html"), "utf8");
    assert.doesNotMatch(html, /\bstyle\s*=/i);
    assert.ok(fs.existsSync(path.join(out, slug, "js", "knowledge.json")));
    assert.ok(fs.existsSync(path.join(out, slug, "follow-up-drafts", "followup-quote-24h.md")));
    const manifest = JSON.parse(fs.readFileSync(path.join(out, slug, "manifest.json"), "utf8"));
    assert.equal(manifest.safety.liveWidget, "DISABLED");
  }
  fs.rmSync(out, { recursive: true, force: true });
});

test("private clients config targets dist-private by default", () => {
  const repoRoot = "/repo";
  const fixture = "/repo/rick/income/local-cs-core/config/clients.fixture.json";
  const priv = "/repo/rick/income/local-cs-core/config/clients.private.json";
  assert.equal(defaultOutputDir(repoRoot, {}, fixture), path.join(repoRoot, "rick/income/local-cs-core/dist"));
  assert.equal(defaultOutputDir(repoRoot, {}, priv), path.join(repoRoot, "rick/income/local-cs-core/dist-private"));
});
