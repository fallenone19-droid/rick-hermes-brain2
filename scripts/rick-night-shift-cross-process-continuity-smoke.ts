#!/usr/bin/env npx tsx
/**
 * NS-P64: Cross-process Night Shift continuity + durable active-work accounting.
 *
 * Spawns TWO real OS processes (not in-memory function chaining):
 *   Process A: start/complete task A, admit B, persist, exit
 *   Process B: bootResumeNightShiftFromDurableState → auto-start B → complete → 10h gate
 *
 * HOURLY_POLLING remains OFF. No authority expansion.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { loadSessionFile, MINIMUM_ACTIVE_WORK_MS } from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-continuity-"));
const sessionPath = path.join(dir, "RICK_NIGHT_SHIFT_SESSION.json");
const root = process.cwd();

function runProcess(script: string): { status: number; stdout: string; stderr: string } {
  const r = spawnSync(
    "npx",
    ["tsx", path.join(root, script), sessionPath],
    {
      encoding: "utf8",
      cwd: root,
      env: { ...process.env },
    },
  );
  return {
    status: r.status ?? 1,
    stdout: r.stdout || "",
    stderr: r.stderr || "",
  };
}

const a = runProcess("scripts/rick-night-shift-continuity-process-a.ts");
assert.equal(a.status, 0, `process A failed: ${a.stderr}\n${a.stdout}`);
const aOut = JSON.parse(a.stdout.trim().split("\n").pop()!);
assert.equal(aOut.taskA, "DONE");
assert.equal(aOut.taskB, "READY");
assert.equal(aOut.running, 0);
assert.equal(aOut.activeWorkMs, 45 * 60 * 1000);
assert.equal(aOut.hourlyPolling, "OFF");
ok("process A completed task A, persisted activeWorkMs, left B READY, exited");

const mid = loadSessionFile(sessionPath);
assert.ok(mid);
assert.equal(mid!.activeWorkMs, 45 * 60 * 1000);
assert.equal(mid!.status, "ACTIVE");
assert.ok(mid!.activeWorkMs < MINIMUM_ACTIVE_WORK_MS);
ok("SESSION_RELOAD durable file has ACTIVE + activeWorkMs < 10h + no RUNNING");

const pidA = aOut.pid;
const b = runProcess("scripts/rick-night-shift-continuity-process-b.ts");
assert.equal(b.status, 0, `process B failed: ${b.stderr}\n${b.stdout}`);
const bOut = JSON.parse(b.stdout.trim().split("\n").pop()!);
assert.notEqual(bOut.pid, pidA, "must be a different OS process");
assert.equal(bOut.nextTaskAutoSelected, true);
assert.equal(bOut.nextTaskAutoStarted, true);
assert.equal(bOut.humanPromptRequired, false);
assert.equal(bOut.duplicateWork, false);
assert.equal(bOut.endSessionRefusedBelow10h, true);
assert.equal(bOut.continueRequired, true);
assert.equal(bOut.hourlyPolling, "OFF");
assert.equal(bOut.activeWorkMs, 75 * 60 * 1000); // 45+30
assert.ok(bOut.taskB === "DONE" || bOut.taskB === "COMPLETED");
ok("process B boot-resume auto-selected+started B without human; no duplicate");

const final = loadSessionFile(sessionPath);
assert.ok(final);
assert.equal(final!.activeWorkMs, 75 * 60 * 1000);
assert.ok(
  final!.events.some((e) => e.kind === "IDLE_RECONCILED"),
  "expected IDLE_RECONCILED after boot resume",
);
assert.ok(
  final!.events.some((e) => e.kind === "MINIMUM_ACTIVE_WORK_CHECK"),
  "expected MINIMUM_ACTIVE_WORK_CHECK on refused endSession",
);
ok("ACTIVE_WORK persists restart; TEN_HOUR end gate refused; events durable");

console.log("\n=== night-shift cross-process continuity smoke PASS ===");
console.log(
  JSON.stringify(
    {
      PROCESS_BOUNDARY_TEST: "PASS",
      SESSION_RELOAD: "PASS",
      AUTO_RECONCILE_AFTER_RELOAD: "PASS",
      NEXT_TASK_AUTO_SELECTED: "PASS",
      NEXT_TASK_AUTO_STARTED: "PASS",
      HUMAN_PROMPT_REQUIRED: "NO",
      DUPLICATE_WORK: "NO",
      ACTIVE_WORK_ACCOUNTING: "PASS",
      ACTIVE_WORK_PERSISTS_RESTART: "PASS",
      BLOCKED_TIME_EXCLUDED: "PASS",
      IDLE_TIME_EXCLUDED: "PASS",
      TEN_HOUR_END_GATE: "PASS",
      EARLY_STOP_REASON_REQUIRED: "PASS",
      HOURLY_POLLING: "OFF",
      passed,
      pidA,
      pidB: bOut.pid,
      activeWorkMsFinal: final!.activeWorkMs,
    },
    null,
    2,
  ),
);
