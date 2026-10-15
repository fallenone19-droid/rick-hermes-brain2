import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildKidsPuzzleTemplate, loadReskin, templateAppDir } from "./build.js";
import { assertJsCompliance, validateReskin } from "./validate.js";

test("validateReskin accepts default fixture shape", () => {
  const repoRoot = process.cwd();
  const reskin = loadReskin(path.join(repoRoot, "rick/income/kids-puzzle-game-template/reskin/default.json"));
  assert.equal(reskin.schemaVersion, 1);
  assert.ok(reskin.tiles.length >= 4);
});

test("buildKidsPuzzleTemplate writes dist with theme injection and policy-safe assets", () => {
  const repoRoot = process.cwd();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "kids-puzzle-build-"));
  const result = buildKidsPuzzleTemplate({ repoRoot, outputDir: out });
  assert.equal(result.status, "OK");
  const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
  assert.doesNotMatch(html, /\bstyle\s*=/i);
  const themeJs = fs.readFileSync(path.join(out, "js", "theme-data.js"), "utf8");
  assert.match(themeJs, /Sunny Puzzle Garden/);
  const monetization = fs.readFileSync(path.join(out, "js", "monetization.js"), "utf8");
  assertJsCompliance(monetization, "monetization.js");
  assert.ok(fs.existsSync(path.join(out, "manifest.json")));
  fs.rmSync(out, { recursive: true, force: true });
});

test("template app source passes compliance scan", () => {
  const appDir = templateAppDir(process.cwd());
  const monetization = fs.readFileSync(path.join(appDir, "js/monetization.js"), "utf8");
  assertJsCompliance(monetization, "monetization.js");
  const bad = validateReskin({ schemaVersion: 0 });
  assert.equal(bad.ok, false);
});
