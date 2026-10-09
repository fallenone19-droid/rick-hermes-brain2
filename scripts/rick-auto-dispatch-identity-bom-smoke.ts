#!/usr/bin/env npx tsx
/**
 * Smoke: planner identity load strips UTF-8 BOM + resolves WSL Hermes path.
 * Reproduces PC failure: PowerShell writes DISCORD_RICK_IDENTITY.json with BOM;
 * Node JSON.parse without strip → identity=null → DISCORD_RICK_IDENTITY_MISSING.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  assertIdentityCurrentForDispatch,
  loadDiscordIdentityForAutoDispatch,
  resolveHermesHomeForWsl,
  stripUtf8Bom,
} from "../src/lib/rick-discord-human-gate";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

function main(): void {
  assert.equal(stripUtf8Bom("\uFEFF{\"a\":1}"), '{"a":1}');
  assert.equal(stripUtf8Bom('{"a":1}'), '{"a":1}');
  pass("stripUtf8Bom");

  assert.equal(
    resolveHermesHomeForWsl("C:\\Users\\falle\\AppData\\Local\\hermes"),
    "/mnt/c/Users/falle/AppData/Local/hermes",
  );
  assert.equal(
    resolveHermesHomeForWsl("/mnt/c/Users/falle/AppData/Local/hermes"),
    "/mnt/c/Users/falle/AppData/Local/hermes",
  );
  pass("resolveHermesHomeForWsl Windows→WSL");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-id-bom-"));
  // Mimic PC layout: HERMES_HOME → DISCORD_RICK_IDENTITY.json
  // Real PC path (WSL): /mnt/c/Users/falle/AppData/Local/hermes/DISCORD_RICK_IDENTITY.json
  // Cloud has no /mnt/c — use faithful PowerShell Write-JsonAtomic replica (Set-Content -Encoding UTF8 → BOM).
  // Optional: RICK_REAL_IDENTITY_PATH=/mnt/c/.../DISCORD_RICK_IDENTITY.json to test the live file.
  const hermes = path.join(tmp, "hermes");
  fs.mkdirSync(hermes, { recursive: true });
  const realOverride = String(process.env.RICK_REAL_IDENTITY_PATH || "").trim();
  const body = {
    schemaVersion: 2,
    kind: "discord_rick_identity",
    installedCommit: "8fb2226e26366020e9a5db42cb5ce13117d66bc4",
    commit: "8fb2226e26366020e9a5db42cb5ce13117d66bc4",
    identityRoot: "C:\\Users\\falle\\AppData\\Local\\hermes",
    model: "glm-5.3",
    provider: "ollama-cloud",
    activationState: "ACTIVE_VERIFIED_CURRENT",
    verifiedCommit: "8fb2226e26366020e9a5db42cb5ce13117d66bc4",
    source: "controlled_live_activation_windows",
    autoUpdateAttempted: false,
  };
  const json = `${JSON.stringify(body, null, 2)}\n`;
  // PowerShell 5.1 Set-Content -Encoding UTF8 writes EF BB BF
  const bomBytes = Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    Buffer.from(json, "utf8"),
  ]);
  const idPath = path.join(hermes, "DISCORD_RICK_IDENTITY.json");
  if (realOverride && fs.existsSync(realOverride)) {
    fs.copyFileSync(realOverride, idPath);
    pass(`real identity copied from ${realOverride}`);
  } else {
    fs.writeFileSync(idPath, bomBytes);
    pass("faithful BOM identity replica (PC /mnt/c unavailable in cloud)");
  }

  // Prove naive JSON.parse fails (the old planner bug)
  let naiveFailed = false;
  try {
    JSON.parse(fs.readFileSync(idPath, "utf8"));
  } catch {
    naiveFailed = true;
  }
  assert.equal(naiveFailed, true, "naive parse must fail on BOM file");
  pass("naive JSON.parse fails on BOM (repro)");

  const loaded = loadDiscordIdentityForAutoDispatch({
    env: { HERMES_HOME: hermes } as NodeJS.ProcessEnv,
  });
  assert.equal(loaded.reason, "LOADED");
  assert.equal(loaded.identity?.activationState, "ACTIVE_VERIFIED_CURRENT");
  assert.equal(assertIdentityCurrentForDispatch(loaded.identity).ok, true);
  pass("loadDiscordIdentityForAutoDispatch strips BOM");

  // Windows-style HERMES_HOME string → WSL normalize (when path exists under /mnt)
  // Simulate by writing under resolved path and passing Windows form that maps to it.
  // Here we only assert path conversion; load uses converted path when under Linux.
  const winForm = "C:\\Users\\falle\\AppData\\Local\\hermes";
  assert.equal(
    resolveHermesHomeForWsl(winForm),
    "/mnt/c/Users/falle/AppData/Local/hermes",
  );
  pass("Windows HERMES_HOME form maps to /mnt/c/...");

  // End-to-end: run planner CLI against BOM identity → must NOT report MISSING
  const prev = process.env.HERMES_HOME;
  process.env.HERMES_HOME = hermes;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = path.join(tmp, "gates");
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  fs.mkdirSync(process.env.RICK_DISCORD_HUMAN_GATE_DIR, { recursive: true });
  const planner = path.join(
    process.cwd(),
    "scripts/rick-discord-auto-dispatch-planner.ts",
  );
  const r = spawnSync(
    process.execPath,
    [path.join(process.cwd(), "node_modules/tsx/dist/cli.mjs"), planner],
    {
      encoding: "utf8",
      env: process.env,
      cwd: process.cwd(),
    },
  );
  if (prev === undefined) delete process.env.HERMES_HOME;
  else process.env.HERMES_HOME = prev;
  const out = (r.stdout || "") + (r.stderr || "");
  assert.match(out, /identity=ACTIVE_VERIFIED_CURRENT/);
  assert.match(out, /identity_load=LOADED/);
  assert.doesNotMatch(out, /DISCORD_RICK_IDENTITY_MISSING/);
  // Empty gates → NO_PENDING (not identity missing)
  const decision = JSON.parse((r.stdout || "").trim().split("\n").pop() || "{}");
  assert.ok(
    decision.reason === "NO_PENDING_GATE_READY" ||
      decision.reason === "NO_PENDING" ||
      String(decision.reason || "").includes("NO_PENDING") ||
      decision.action === "REPORT",
  );
  assert.notEqual(decision.reason, "DISCORD_RICK_IDENTITY_MISSING");
  pass("planner CLI reads BOM identity (not MISSING)");

  // Planner source must use loader (not raw JSON.parse of identity)
  const plannerSrc = fs.readFileSync(planner, "utf8");
  assert.match(plannerSrc, /loadDiscordIdentityForAutoDispatch/);
  assert.doesNotMatch(
    plannerSrc,
    /JSON\.parse\(\s*fs\.readFileSync\(idPath/,
  );
  pass("planner uses loadDiscordIdentityForAutoDispatch");

  console.log("AUTO_DISPATCH_IDENTITY_BOM_SMOKE=PASS");
}

main();
