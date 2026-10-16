import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { checkPhaserGame, loadToolkitConfig, runGodotHeadless } from "./index";
import { scanNodeModules } from "./license-scan";

const repoRoot = process.cwd();
const phaserDir = path.join(repoRoot, "rick/toolkit/games/phaser-starter");
const researchPy = path.join(os.homedir(), ".rick-toolkit/venvs/research/bin/python");

test("mock games checks answer without a browser or engine", () => {
  assert.equal(checkPhaserGame({ repoRoot, mock: true }).mock, true);
  assert.equal(runGodotHeadless("/x", "res://check.gd", { repoRoot, mock: true }).mock, true);
});

test("games config pins Phaser and Godot (MIT)", () => {
  const e = loadToolkitConfig(repoRoot).capabilities["rick-games"]!.engines;
  assert.equal(e.phaser.license, "MIT");
  assert.equal(e.godot.license, "MIT");
  assert.match(e.godot.pinned, /^4\.7\.2/);
});

test("godot refuses a script path that is not a res:// .gd file", () => {
  const godot = loadToolkitConfig(repoRoot).capabilities["rick-games"]!.engines.godot;
  if (!fs.existsSync(godot.installedAt!)) return; // not installed here
  assert.throws(() => runGodotHeadless("/tmp", "--quit-after 1", { repoRoot }), /bad_script/);
});

const phaserInstalled = fs.existsSync(path.join(phaserDir, "node_modules/phaser/dist/phaser.min.js")) && fs.existsSync(researchPy);
test("real Phaser starter: loads in headless Chromium, player collects a coin", { skip: !phaserInstalled, timeout: 120_000 }, () => {
  const r = checkPhaserGame({ repoRoot });
  assert.equal(r.mock, false);
  assert.equal(r.ready, true);
  assert.equal(r.scoreBefore, 0);
  assert.equal(r.scoreAfter, 10);
  assert.equal(r.coinsAfter, 3);
  assert.deepEqual(r.canvas, [640, 480]);
  assert.deepEqual(r.errors, []);
});

test("Phaser's npm tree has no copyleft package", { skip: !fs.existsSync(path.join(phaserDir, "node_modules")) }, () => {
  const { disallowed, unusual } = scanNodeModules(path.join(phaserDir, "node_modules"));
  assert.deepEqual(disallowed, []);
  assert.deepEqual(unusual, []);
});

const godotExe = loadToolkitConfig(repoRoot).capabilities["rick-games"]!.engines.godot.installedAt!;
test("real Godot 4.7.2: runs the starter script headless", { skip: !fs.existsSync(godotExe), timeout: 150_000 }, () => {
  const r = runGodotHeadless(path.join(repoRoot, "rick/toolkit/games/godot-starter"), "res://check.gd", { repoRoot });
  assert.equal(r.mock, false);
  assert.match(r.version, /^4\.7\.2/);
  assert.match(r.output, /RICK_GODOT_OK engine=4\.7\.2-stable .* total=100/);
});
