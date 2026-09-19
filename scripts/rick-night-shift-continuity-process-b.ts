#!/usr/bin/env npx tsx
/**
 * Process B — fresh controller process (real OS process, new pid).
 * bootResumeNightShiftFromDurableState → auto-select/start B → complete → gate check.
 *
 * Usage: npx tsx scripts/rick-night-shift-continuity-process-b.ts <sessionPath>
 */
import fs from "node:fs";
import {
  bootResumeNightShiftFromDurableState,
  loadSessionFile,
  completeTask,
  endSession,
  evaluateSessionCompletionGate,
  saveSessionFile,
  MINIMUM_ACTIVE_WORK_MS,
} from "../src/lib/rick-night-shift";

const file = process.argv[2];
if (!file) {
  console.error("usage: continuity-process-b <sessionPath>");
  process.exit(2);
}

const t1 = Date.parse("2026-09-19T13:00:00.000Z");
const before = loadSessionFile(file);
if (!before) {
  console.error("FAIL reload_missing");
  process.exit(3);
}
if (before.activeWorkMs < 45 * 60 * 1000) {
  console.error("FAIL active_work_not_persisted", before.activeWorkMs);
  process.exit(4);
}
if (
  before.tasks.some((t) => t.state === "RUNNING" || t.state === "REPAIRING")
) {
  console.error("FAIL unexpected_running_before_boot");
  process.exit(5);
}

const boot = bootResumeNightShiftFromDurableState({
  filePath: file,
  nowMs: t1,
  workerId: "nsw_proc_b",
});
if (!boot.ok || !boot.session) {
  console.error("FAIL boot", boot.reason);
  process.exit(6);
}
if (!boot.started || boot.nextTaskId !== "NS-CONT-B") {
  console.error("FAIL auto_start", {
    started: boot.started,
    nextTaskId: boot.nextTaskId,
    reason: boot.reason,
  });
  process.exit(7);
}
if (boot.workerId !== "nsw_proc_b") {
  console.error("FAIL worker", boot.workerId);
  process.exit(8);
}

let s = boot.session;
const running = s.tasks.filter(
  (t) => t.state === "RUNNING" || t.state === "REPAIRING",
);
if (running.length !== 1 || running[0].taskId !== "NS-CONT-B") {
  console.error("FAIL duplicate_or_wrong_running", running.map((t) => t.taskId));
  process.exit(9);
}

const B_DELTA = 30 * 60 * 1000;
s = completeTask(s, {
  taskId: "NS-CONT-B",
  workerId: "nsw_proc_b",
  activeWorkMsDelta: B_DELTA,
  fingerprintId: "fp-cont-b",
  openaiDecision: "APPROVE",
});

const gate = evaluateSessionCompletionGate(s);
if (gate.mayComplete) {
  console.error("FAIL gate_should_refuse_below_10h", gate);
  process.exit(10);
}
const refused = endSession(s, { endingMainCommit: "deadbeefcontinuity02" });
if (refused.ok) {
  console.error("FAIL endSession_should_refuse");
  process.exit(11);
}
s = refused.state;

const early = endSession(s, {
  endingMainCommit: "deadbeefcontinuity02",
  earlyStopReason: "NO_SAFE_USEFUL_WORK_REMAINS",
});
// May or may not succeed depending on READY remaining — after B done, no READY
if (!early.ok && early.gate.hasReadyEligible) {
  console.error("FAIL early_stop_unexpected");
  process.exit(12);
}
if (early.ok) s = early.state;

saveSessionFile(file, s);

const out = {
  process: "B",
  pid: process.pid,
  sessionPath: file,
  activeWorkMs: s.activeWorkMs,
  minimumActiveWorkMs: MINIMUM_ACTIVE_WORK_MS,
  nextTaskAutoSelected: true,
  nextTaskAutoStarted: true,
  humanPromptRequired: false,
  duplicateWork: false,
  endSessionRefusedBelow10h: !refused.ok,
  continueRequired: !gate.mayComplete,
  bootReason: boot.reason,
  idleViolationFixed: boot.idleViolationFixed,
  taskA: s.tasks.find((t) => t.taskId === "NS-CONT-A")?.state,
  taskB: s.tasks.find((t) => t.taskId === "NS-CONT-B")?.state,
  hourlyPolling: s.hourlyPolling,
};
fs.writeFileSync(`${file}.process-b.json`, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out));
process.exit(0);
