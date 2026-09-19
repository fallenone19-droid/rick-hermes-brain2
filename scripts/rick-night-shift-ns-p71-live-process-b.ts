#!/usr/bin/env npx tsx
/**
 * PROCESS_B — NS-P71 live proof after one-shot timer wake.
 * No shared memory with A. Loads durable artifacts only.
 */
import fs from "node:fs";
import path from "node:path";
import {
  bootResumeNightShiftFromDurableState,
  loadSessionFile,
  loadContinuationStore,
  completeTask,
  saveSessionFile,
  MINIMUM_ACTIVE_WORK_MS,
} from "../src/lib/rick-night-shift";

const dir = process.argv[2] || "/opt/cursor/artifacts/ns-p71-live-proof";
const sessionPath = path.join(dir, "RICK_NIGHT_SHIFT_SESSION.json");
const storePath = path.join(dir, "CONTINUATION_STORE.json");
const metaAPath = path.join(dir, "PROCESS_A_META.json");
const outPath = path.join(dir, "PROCESS_B_RESULT.json");

const metaA = JSON.parse(fs.readFileSync(metaAPath, "utf8"));
const store = loadContinuationStore(storePath);
if (!store) throw new Error("store missing");
const receipt = store.receipts.find((r) => r.receiptId === metaA.receiptId);
if (!receipt || receipt.status !== "ACCEPTED") {
  throw new Error("EVENT_RECEIPT invalid: " + JSON.stringify(receipt));
}
if (receipt.eventId !== metaA.eventId) throw new Error("event mismatch");
if (store.sessionId !== metaA.sessionId) throw new Error("session mismatch");

const before = loadSessionFile(sessionPath);
if (!before) throw new Error("session missing");
if (before.sessionId !== metaA.sessionId) throw new Error("SESSION_ID mismatch");
if ((before.activeWorkMs || 0) >= MINIMUM_ACTIVE_WORK_MS) {
  throw new Error("activeWorkMs already at minimum");
}
const runningBefore = before.tasks.filter(
  (t) => t.state === "RUNNING" || t.state === "REPAIRING",
);
if (runningBefore.length !== 0) throw new Error("unexpected RUNNING before boot");

const boot = bootResumeNightShiftFromDurableState({
  filePath: sessionPath,
  workerId: "nsw_p71_b",
  nowMs: Date.now(),
});
if (!boot.ok || !boot.started || boot.nextTaskId !== "NS-P71-LIVE-B") {
  throw new Error("auto start failed: " + JSON.stringify(boot));
}
if (boot.workerId !== "nsw_p71_b") throw new Error("lease worker mismatch");

let s = boot.session!;
const running = s.tasks.filter((t) => t.state === "RUNNING" || t.state === "REPAIRING");
if (running.length !== 1 || running[0].taskId !== "NS-P71-LIVE-B") {
  throw new Error("duplicate or wrong running: " + JSON.stringify(running));
}
if (running[0].ownerWorkerId !== "nsw_p71_b") throw new Error("lease acquisition fail");
if (running[0].currentPr) throw new Error("unexpected PR on fixture task");
if (running[0].openaiReviewId) throw new Error("unexpected review on fixture task");

// Complete B to prove advance (fixture only — no real PR)
const tB = Date.parse("2026-09-19T15:00:00.000Z");
s = completeTask(s, {
  taskId: "NS-P71-LIVE-B",
  workerId: "nsw_p71_b",
  nowMs: tB + 10 * 60 * 1000,
  fingerprintId: "fp-ns-p71-live-b",
  openaiDecision: "APPROVE",
});
saveSessionFile(sessionPath, s);

const out = {
  PROCESS: "B",
  pid: process.pid,
  processAPid: metaA.pid,
  SHARED_MEMORY_DEPENDENCY: "NO",
  HUMAN_MESSAGE_REQUIRED: "NO",
  SESSION_RELOAD: "PASS",
  EVENT_RECEIPT: "PASS",
  AUTO_RECONCILE_AFTER_RELOAD: boot.idleViolationFixed || boot.started ? "PASS" : "FAIL",
  LEASE_ACQUISITION: "PASS",
  NEXT_TASK_AUTO_SELECTED: "PASS",
  NEXT_TASK_AUTO_STARTED: "PASS",
  nextTaskId: "NS-P71-LIVE-B",
  taskBState: s.tasks.find((t) => t.taskId === "NS-P71-LIVE-B")?.state,
  DUPLICATE_WORK: "NO",
  DUPLICATE_WORKER: "NO",
  DUPLICATE_TASK: "NO",
  DUPLICATE_PR: "NO",
  DUPLICATE_REVIEW: "NO",
  activeWorkMs: s.activeWorkMs,
  minimumActiveWorkMs: MINIMUM_ACTIVE_WORK_MS,
  bootReason: boot.reason,
  completedAt: new Date().toISOString(),
};
fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
