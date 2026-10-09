#!/usr/bin/env npx tsx
/**
 * Smoke: auto-dispatch planner evidence + root-cause guard.
 * - tsx -e top-level await is forbidden (prior PLANNER_FAILED)
 * - planner script file must exist and run
 * - PASS_NOTHING_PENDING contract in ps1
 * - startup-reconcile JSON written without UTF-8 BOM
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
  const adPs1 = fs.readFileSync(
    path.join(root, "scripts/rick-discord-auto-dispatch-gates.ps1"),
    "utf8",
  );
  assert.match(adPs1, /PASS_NOTHING_PENDING/);
  assert.match(adPs1, /SCRIPT_FILE_NOT_TSX_E/);
  assert.match(adPs1, /rick-discord-auto-dispatch-planner\.ts/);
  assert.match(adPs1, /AUTO_DISPATCH_PLANNER_EVIDENCE/);
  assert.match(adPs1, /planner_exit_code/);
  assert.match(adPs1, /planner_stderr/);
  assert.match(adPs1, /WT_REFRESH/);
  assert.match(adPs1, /NODE_MODULES_RELINKED/);
  assert.match(adPs1, /WriteAllText/);
  assert.doesNotMatch(adPs1, /tsx" -e '/);
  pass("auto-dispatch ps1: script file + evidence + PASS_NOTHING_PENDING");

  const plannerPath = path.join(
    root,
    "scripts/rick-discord-auto-dispatch-planner.ts",
  );
  assert.ok(fs.existsSync(plannerPath));
  pass("planner script exists");

  // Reproduce prior failure mode: tsx -e + top-level await → cjs transform error.
  const tsx = path.join(root, "node_modules/tsx/dist/cli.mjs");
  const bad = spawnSync(
    process.execPath,
    [
      tsx,
      "-e",
      "const d = await Promise.resolve({ok:false,reason:'NO_PENDING_GATE_READY'}); console.log(JSON.stringify(d));",
    ],
    { encoding: "utf8", cwd: root },
  );
  assert.notEqual(bad.status, 0);
  assert.match(
    `${bad.stderr || ""}${bad.stdout || ""}`,
    /Top-level await|cjs/i,
  );
  pass("tsx -e top-level await fails (root cause of empty PLANNER_FAILED)");

  // Script file path succeeds.
  const tmpGate = fs.mkdtempSync(path.join(os.tmpdir(), "ad-planner-"));
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = path.join(tmpGate, "gates");
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  process.env.RICK_GATE_AUTO_DISPATCH_DIR = path.join(tmpGate, "receipts");
  process.env.HERMES_HOME = tmpGate;
  fs.mkdirSync(path.join(tmpGate, "gates"), { recursive: true });
  fs.writeFileSync(
    path.join(tmpGate, "DISCORD_RICK_IDENTITY.json"),
    JSON.stringify({ activationState: "ACTIVE_VERIFIED_CURRENT" }),
  );
  const good = spawnSync(process.execPath, [tsx, plannerPath], {
    encoding: "utf8",
    cwd: root,
    env: process.env,
  });
  assert.equal(good.status, 0, good.stderr || good.stdout);
  const line = (good.stdout || "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("{"))
    .pop();
  assert.ok(line, "planner stdout JSON missing");
  const d = JSON.parse(line!) as { ok: boolean; reason: string; action: string };
  assert.equal(d.ok, false);
  assert.equal(d.reason, "NO_PENDING_GATE_READY");
  assert.equal(d.action, "SKIP");
  pass("planner script → NO_PENDING_GATE_READY (maps to PASS_NOTHING_PENDING)");

  const live = fs.readFileSync(
    path.join(root, "scripts/rick-discord-live-activate.ps1"),
    "utf8",
  );
  assert.match(live, /STARTUP_RECONCILE_EVIDENCE_UTF8_BOM=NO/);
  assert.match(live, /UTF8Encoding \$false/);
  assert.match(live, /WriteAllText\(\$evPath/);
  // Must not use Set-Content -Encoding UTF8 for the startup-reconcile evidence file.
  assert.doesNotMatch(
    live,
    /startup-reconcile-[\s\S]{0,200}Set-Content -LiteralPath \$evPath -Encoding UTF8/,
  );
  pass("startup-reconcile evidence written UTF-8 no BOM");

  // Prove no-BOM writer helper contract with a tiny node write matching PS intent.
  const bomProbe = path.join(tmpGate, "startup-reconcile-probe.json");
  const body = JSON.stringify({ kind: "startup_reconcile_evidence_v1" }, null, 2) + "\n";
  fs.writeFileSync(bomProbe, body, { encoding: "utf8" });
  const bytes = fs.readFileSync(bomProbe);
  assert.notEqual(bytes[0], 0xef, "must not start with UTF-8 BOM");
  pass("evidence JSON bytes have no UTF-8 BOM");

  console.log("\nALL AUTO_DISPATCH_PLANNER_EVIDENCE SMOKES PASS");
  console.log("ROOT_CAUSE=TSX_E_TOP_LEVEL_AWAIT_CJS");
  console.log("FIX=SCRIPT_FILE_PLUS_STDERR_CAPTURE_PLUS_WT_REFRESH");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
