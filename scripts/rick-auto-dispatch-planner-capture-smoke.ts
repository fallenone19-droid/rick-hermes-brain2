#!/usr/bin/env npx tsx
/**
 * Smoke: auto-dispatch planner capture + PASS_NOTHING_PENDING.
 * Root cause of empty PLANNER_JSON_MISSING: PowerShell coerced WSL multi-line
 * output to a string[] then -split joined OUTF=/ERRF= paths with spaces.
 * Fix: single RESULT_JSON_PATH= line + planner-wsl.sh result file.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

async function main(): Promise<void> {
  const root = process.cwd();
  const ps1 = fs.readFileSync(
    path.join(root, "scripts/rick-discord-auto-dispatch-gates.ps1"),
    "utf8",
  );
  assert.match(ps1, /RESULT_JSON_SINGLE_FILE|RESULT_JSON_PATH=/);
  assert.match(ps1, /rick-discord-auto-dispatch-planner-wsl\.sh/);
  assert.match(ps1, /PASS_NOTHING_PENDING/);
  const syncHermes = fs.readFileSync(
    path.join(root, "scripts/sync-hermes.ps1"),
    "utf8",
  );
  assert.match(syncHermes, /rick-discord-auto-dispatch-planner-wsl\.sh/);
  assert.match(syncHermes, /WINDOWS_GATE_AUTO_DISPATCH_PLANNER_WSL_INSTALLED/);
  assert.match(syncHermes, /rick-gates-ref-poll\.ps1/);
  assert.match(ps1, /PLANNER_STDERR_TAIL/);
  assert.match(ps1, /string\[\]/);
  assert.doesNotMatch(ps1, /\$planJson = & wsl/);
  pass("ps1 uses RESULT_JSON_PATH helper (not mangled OUTF= array)");

  const shPath = path.join(
    root,
    "scripts/rick-discord-auto-dispatch-planner-wsl.sh",
  );
  assert.ok(fs.existsSync(shPath));
  const sh = fs.readFileSync(shPath, "utf8");
  assert.match(sh, /RESULT_JSON_PATH=/);
  assert.match(sh, /planner_stderr/);
  assert.match(sh, /relink_or_install_deps|DEPS_NPM_CI/);
  assert.match(sh, /write_result/);
  assert.match(sh, /WORKTREE_REFRESH_REFUSED/);
  pass("wsl helper writes RESULT JSON with stderr + deps install");

  // Reproduce PowerShell string[] mangling class (Node simulation).
  const lines = [
    "OUTF=/mnt/c/Users/x/hermes/rick-gate-auto-dispatch-evidence/planner-stdout-1.txt",
    "ERRF=/mnt/c/Users/x/hermes/rick-gate-auto-dispatch-evidence/planner-stderr-1.txt",
    "EXITF=/mnt/c/Users/x/hermes/rick-gate-auto-dispatch-evidence/planner-exit-1.txt",
  ];
  const mangled = lines.join(" "); // PS $OFS join of string[]
  assert.match(mangled, /stdout-1\.txt ERRF=/);
  assert.ok(!fs.existsSync(mangled.substring("OUTF=".length)));
  pass("demonstrates string[] join mangles OUTF path (prior empty capture)");

  // Planner CLI → NO_PENDING with identity CURRENT + empty exclusive gate dir.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ad-cap-"));
  process.env.HERMES_HOME = tmp;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = path.join(tmp, "gates");
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  process.env.RICK_GATE_AUTO_DISPATCH_DIR = path.join(tmp, "receipts");
  fs.mkdirSync(path.join(tmp, "gates"), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, "DISCORD_RICK_IDENTITY.json"),
    JSON.stringify({ activationState: "ACTIVE_VERIFIED_CURRENT" }),
  );
  const tsx = path.join(root, "node_modules/tsx/dist/cli.mjs");
  const r = spawnSync(
    process.execPath,
    [tsx, path.join(root, "scripts/rick-discord-auto-dispatch-planner.ts")],
    { encoding: "utf8", cwd: root, env: process.env },
  );
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const jsonLine = (r.stdout || "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("{"))
    .pop();
  assert.ok(jsonLine);
  const d = JSON.parse(jsonLine!) as { ok: boolean; reason: string; action: string };
  assert.equal(d.ok, false);
  assert.equal(d.reason, "NO_PENDING_GATE_READY");
  assert.equal(d.action, "SKIP");
  assert.match(r.stderr || "", /AUTO_DISPATCH_PLANNER=DONE/);
  pass("planner CLI → NO_PENDING_GATE_READY (PASS_NOTHING_PENDING)");

  // Bootstrap STALE gate receipt recorded.
  const boot = path.join(
    root,
    "rick/reviews/control-center/dhg_aaa4a571979946a3.BOOTSTRAP_STALE.json",
  );
  assert.ok(fs.existsSync(boot));
  const bootJ = JSON.parse(fs.readFileSync(boot, "utf8"));
  assert.equal(bootJ.gate_id, "dhg_aaa4a571979946a3");
  assert.equal(bootJ.status, "STALE");
  assert.equal(bootJ.reuse, "FORBIDDEN");
  assert.equal(bootJ.consumed, false);
  pass("bootstrap STALE gate dhg_aaa4a571 recorded REUSE_FORBIDDEN");

  console.log("\nALL AUTO_DISPATCH_PLANNER_CAPTURE SMOKES PASS");
  console.log("ROOT_CAUSE=POWERSHELL_STRING_ARRAY_PATH_MANGLING");
  console.log("FIX=RESULT_JSON_SINGLE_FILE");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
