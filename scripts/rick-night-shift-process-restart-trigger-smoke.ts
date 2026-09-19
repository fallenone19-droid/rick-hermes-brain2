#!/usr/bin/env npx tsx
/**
 * NS-P71 prep: continuation event/receipt + fixture cross-process restart smoke.
 *
 * Production PROCESS_RESTART_TRIGGER remains DISARMED (HUMAN_GATE).
 * Fixture file trigger proves exit→receipt→fresh process→bootResume contract only.
 * HOURLY_POLLING = OFF.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  RESTART_TRIGGER_CAPABILITY_INVENTORY,
  bestExistingTrigger,
  newInfraRequiredForProductionRestart,
  createNightShiftSession,
  admitCandidate,
  startTask,
  saveSessionFile,
  bootResumeNightShiftFromDurableState,
  MINIMUM_ACTIVE_WORK_MS,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

const root = process.cwd();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-restart-"));

function run(script: string): { status: number; stdout: string; stderr: string } {
  const r = spawnSync("npx", ["tsx", path.join(root, script), dir], {
    encoding: "utf8",
    cwd: root,
    env: { ...process.env },
  });
  return { status: r.status ?? 1, stdout: r.stdout || "", stderr: r.stderr || "" };
}

// --- Inventory honesty ---
const best = bestExistingTrigger();
assert.equal(best.mechanism, "cursor_subscribe_timer");
assert.equal(best.alreadyExists, true);
assert.equal(best.armed, false);
assert.equal(best.requiresHumanApproval, true);
assert.equal(newInfraRequiredForProductionRestart(), false);
assert.ok(RESTART_TRIGGER_CAPABILITY_INVENTORY.every((c) => c.armed === false));
ok("inventory: best existing = cursor_subscribe_timer DISARMED; NEW_INFRA_REQUIRED=NO to call MCP");

// --- Process A exits with ACCEPTED fixture receipt ---
const a = run("scripts/rick-night-shift-restart-process-a.ts");
assert.equal(a.status, 0, `A failed: ${a.stderr}\n${a.stdout}`);
const aOut = JSON.parse(a.stdout.trim().split("\n").pop()!);
assert.equal(aOut.receiptStatus, "ACCEPTED");
assert.equal(aOut.disarmedStatus, "DISARMED_REFUSED");
assert.equal(aOut.handoffClaimOk, true);
assert.ok(fs.existsSync(path.join(dir, "FIXTURE_TRIGGER.json")));
ok("PROCESS_A exit contract: event committed, production DISARMED, fixture receipt ACCEPTED");

const pidA = aOut.pid;

// --- Process B starts from durable trigger only (no shared memory) ---
const b = run("scripts/rick-night-shift-restart-process-b.ts");
assert.equal(b.status, 0, `B failed: ${b.stderr}\n${b.stdout}`);
const bOut = JSON.parse(b.stdout.trim().split("\n").pop()!);
assert.notEqual(bOut.pid, pidA);
assert.equal(bOut.eventReceipt, "PASS");
assert.equal(bOut.sessionReload, "PASS");
assert.equal(bOut.autoReconcile, "PASS");
assert.equal(bOut.taskBAutoStarted, true);
assert.equal(bOut.humanPromptRequired, false);
assert.equal(bOut.duplicateWork, false);
assert.equal(bOut.sharedMemoryDependency, false);
assert.equal(bOut.chainTriggerDisarmed, true);
assert.ok(bOut.activeWorkMs < MINIMUM_ACTIVE_WORK_MS);
ok("PROCESS_B started from fixture trigger; boot-resumed B; chain still DISARMED for production");

// --- Without trigger file, B must refuse ---
const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "ns-restart-notrig-"));
const noTrig = spawnSync(
  "npx",
  ["tsx", path.join(root, "scripts/rick-night-shift-restart-process-b.ts"), dir2],
  { encoding: "utf8", cwd: root },
);
assert.notEqual(noTrig.status, 0);
ok("Process B refuses to start without durable trigger file");

// --- Crash case: RUNNING task left on disk, no continuation receipt ---
const crashDir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-crash-"));
const crashSession = path.join(crashDir, "RICK_NIGHT_SHIFT_SESSION.json");
let crash = createNightShiftSession({
  sessionId: "ns_crash",
  startingMainCommit: "deadbeefcrash",
});
crash = admitCandidate(crash, {
  taskId: "NS-CRASH",
  description: "crash mid-run",
  problemSignature: "night_shift:crash",
}).state;
crash = startTask(crash, {
  taskId: "NS-CRASH",
  workerId: "nsw_crash",
  nowMs: Date.parse("2026-09-19T14:00:00.000Z"),
  leaseMs: 1,
}).state;
saveSessionFile(crashSession, crash);
// No FIXTURE_TRIGGER / no ACCEPTED receipt — unexpected death cannot self-wake.
assert.equal(fs.existsSync(path.join(crashDir, "FIXTURE_TRIGGER.json")), false);
const bootCrash = bootResumeNightShiftFromDurableState({
  filePath: crashSession,
  nowMs: Date.parse("2026-09-19T16:00:00.000Z"),
  workerId: "nsw_recover",
});
// Library can reclaim+reconcile IF something invokes it — but nothing schedules that call.
assert.equal(bootCrash.ok, true);
ok("crash reclaim works when invoked; no autonomous wake without armed trigger (documented)");

console.log("\n=== night-shift process-restart-trigger smoke PASS ===");
console.log(
  JSON.stringify(
    {
      PROCESS_A_EXITED: "YES",
      PROCESS_B_STARTED_AUTONOMOUSLY: "YES_FIXTURE_ONLY",
      SHARED_MEMORY_DEPENDENCY: "NO",
      EVENT_RECEIPT: "PASS",
      SESSION_RELOAD: "PASS",
      AUTO_RECONCILE_AFTER_RELOAD: "PASS",
      TASK_B_AUTO_STARTED: "PASS",
      HUMAN_PROMPT_REQUIRED: "NO",
      DUPLICATE_WORK: "NO",
      PRODUCTION_TRIGGER_ARMED: "NO",
      BEST_EXISTING_TRIGGER: best.mechanism,
      UNEXPECTED_CRASH_RECOVERY:
        "LIBRARY_OK_WHEN_INVOKED; AUTONOMOUS_WAKE_UNSUPPORTED_UNTIL_ARMED",
      HOURLY_POLLING: "OFF",
      passed,
      pidA,
      pidB: bOut.pid,
    },
    null,
    2,
  ),
);
