import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildAiderArgs, buildStatusRows, loadToolkitConfig, repoMap } from "./index";
import { scanPythonVenv } from "./license-scan";

const repoRoot = process.cwd();

test("aider args: safe defaults, dry run on unless turned off, files cannot be flags", () => {
  const a = buildAiderArgs({ model: "ollama/x", files: ["a.py"], message: "fix it" });
  for (const f of ["--no-analytics", "--no-check-update", "--no-auto-commits", "--no-gitignore", "--dry-run"]) assert.ok(a.includes(f), f);
  assert.ok(!a.includes("--yes-always"));
  assert.deepEqual(a.slice(-3), ["--message", "fix it", "a.py"]);
  assert.ok(!buildAiderArgs({ model: "m", dryRun: false }).includes("--dry-run"));
  assert.throws(() => buildAiderArgs({ model: "m", files: ["--yes-always"] }), /bad_file/);
  assert.throws(() => buildAiderArgs({ model: " " }), /model_required/);
});

test("OpenHands app is license-blocked; its SDK and Cline are framework-only rows, never launched", () => {
  const e = loadToolkitConfig(repoRoot).capabilities["rick-code"]!.engines;
  assert.match(e.openhands.blocked ?? "", /GPL/);
  assert.match(e["openhands-sdk"].unavailable ?? "", /3090/);
  assert.match(e.cline.unavailable ?? "", /VS Code/);
  assert.equal(loadToolkitConfig(repoRoot).capabilities["rick-code"]!.engine, "aider");
});

test("mock repo map needs no engine", () => {
  assert.equal(repoMap("/nonexistent", { repoRoot, mock: true }).mock, true);
});

const aider = path.join(os.homedir(), ".rick-toolkit/venvs/code/bin/aider");
test("real Aider: repo map of a sandbox git repo (no model call)", { skip: !fs.existsSync(aider), timeout: 180_000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-aider-"));
  try {
    fs.writeFileSync(path.join(dir, "shop.py"), "def add(a, b):\n    return a + b\n\n\nclass Cart:\n    def total(self, prices):\n        return sum(prices)\n");
    const g = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir });
    g("init", "-q");
    g("add", "-A");
    g("commit", "-q", "-m", "init");
    const r = repoMap(dir, { repoRoot });
    assert.equal(r.mock, false);
    assert.match(r.map, /class Cart/);
    assert.match(r.map, /def add/);
    assert.equal(fs.readFileSync(path.join(dir, "shop.py"), "utf8").includes("Cart"), true); // nothing rewritten
    assert.equal(execFileSync("git", ["log", "--oneline"], { cwd: dir }).toString().trim().split("\n").length, 1); // no commits made
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test("the code venv (Aider) has no copyleft package", { skip: !fs.existsSync(aider) }, () => {
  assert.deepEqual(scanPythonVenv(path.join(os.homedir(), ".rick-toolkit/venvs/code/bin/python"), repoRoot), []);
});
test("status rows still build", () => {
  assert.ok(buildStatusRows(loadToolkitConfig(repoRoot), { repoRoot, gpu: false }).length >= 6);
});
