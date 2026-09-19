#!/usr/bin/env npx tsx
/**
 * Process A — fixture Night Shift turn 1 (real OS process).
 * Start task A → complete with activeWorkMs → admit B READY → persist → exit.
 *
 * Usage: npx tsx scripts/rick-night-shift-continuity-process-a.ts <sessionPath>
 */
import fs from "node:fs";
import {
  createNightShiftSession,
  admitCandidate,
  startTask,
  completeTask,
  recordActiveWorkMs,
  saveSessionFile,
} from "../src/lib/rick-night-shift";

const file = process.argv[2];
if (!file) {
  console.error("usage: continuity-process-a <sessionPath>");
  process.exit(2);
}

const t0 = Date.parse("2026-09-19T12:00:00.000Z");
let s = createNightShiftSession({
  sessionId: "ns_continuity_boundary",
  sessionStart: "2026-09-19T12:00:00.000Z",
  startingMainCommit: "deadbeefcontinuity01",
});

s = admitCandidate(s, {
  taskId: "NS-CONT-A",
  description: "ordinary task A",
  problemSignature: "night_shift:continuity_task_a",
  nowMs: t0,
}).state;
s = startTask(s, {
  taskId: "NS-CONT-A",
  workerId: "nsw_proc_a",
  nowMs: t0,
  leaseMs: 60 * 60 * 1000,
}).state;

// Blocked / idle wall-clock must NOT accrue — only explicit active deltas do.
const beforeIdle = s.activeWorkMs;
// Simulate idle gap: no recordActiveWorkMs / no completeTask delta.
s = recordActiveWorkMs(s, 0);
s = recordActiveWorkMs(s, -5000); // negative ignored
if (s.activeWorkMs !== beforeIdle) {
  console.error("FAIL idle_or_negative_accrued", s.activeWorkMs);
  process.exit(3);
}

const ACTIVE_DELTA = 45 * 60 * 1000; // 45 min active work only
s = completeTask(s, {
  taskId: "NS-CONT-A",
  workerId: "nsw_proc_a",
  activeWorkMsDelta: ACTIVE_DELTA,
  fingerprintId: "fp-cont-a",
  openaiDecision: "APPROVE",
});

s = admitCandidate(s, {
  taskId: "NS-CONT-B",
  description: "ordinary task B — must auto-start after process restart",
  problemSignature: "night_shift:continuity_task_b",
  nowMs: t0 + ACTIVE_DELTA,
}).state;

const saved = saveSessionFile(file, s);
if (!saved.ok) {
  console.error("FAIL save", saved.reason);
  process.exit(5);
}

const out = {
  process: "A",
  pid: process.pid,
  sessionPath: file,
  activeWorkMs: s.activeWorkMs,
  taskA: s.tasks.find((t) => t.taskId === "NS-CONT-A")?.state,
  taskB: s.tasks.find((t) => t.taskId === "NS-CONT-B")?.state,
  running: s.tasks.filter((t) => t.state === "RUNNING" || t.state === "REPAIRING")
    .length,
  hourlyPolling: s.hourlyPolling,
  blockedTimeExcluded: true,
  idleTimeExcluded: true,
};
fs.writeFileSync(`${file}.process-a.json`, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out));
process.exit(0);
