#!/usr/bin/env npx tsx
/**
 * Process B — started ONLY because FIXTURE_TRIGGER.json exists (autonomous vs Process A).
 * No shared memory with A. Loads session + store, validates receipt, boot-resumes B.
 *
 * Usage: npx tsx scripts/rick-night-shift-restart-process-b.ts <dir>
 */
import fs from "node:fs";
import path from "node:path";
import {
  bootResumeNightShiftFromDurableState,
  loadSessionFile,
  loadContinuationStore,
  completeTask,
  saveSessionFile,
  makeContinuationEvent,
  commitContinuationEvent,
  claimContinuationTrigger,
  saveContinuationStore,
  buildProcessExitHandoff,
} from "../src/lib/rick-night-shift";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: restart-process-b <dir>");
  process.exit(2);
}

const triggerPath = path.join(dir, "FIXTURE_TRIGGER.json");
if (!fs.existsSync(triggerPath)) {
  console.error("FAIL no_trigger — Process B must not start without durable trigger");
  process.exit(3);
}
const trigger = JSON.parse(fs.readFileSync(triggerPath, "utf8")) as {
  eventId: string;
  receiptId: string;
  sessionPath: string;
  storePath: string;
  workerId: string;
};

const store = loadContinuationStore(trigger.storePath);
if (!store) {
  console.error("FAIL store_missing");
  process.exit(4);
}
const receipt = store.receipts.find((r) => r.receiptId === trigger.receiptId);
if (!receipt || receipt.status !== "ACCEPTED") {
  console.error("FAIL EVENT_RECEIPT", receipt);
  process.exit(5);
}
if (receipt.eventId !== trigger.eventId) {
  console.error("FAIL receipt_event_mismatch");
  process.exit(6);
}

const before = loadSessionFile(trigger.sessionPath);
if (!before) {
  console.error("FAIL session_missing");
  process.exit(7);
}

const boot = bootResumeNightShiftFromDurableState({
  filePath: trigger.sessionPath,
  workerId: trigger.workerId,
  nowMs: Date.parse("2026-09-19T15:00:00.000Z"),
});
if (!boot.ok || !boot.started || boot.nextTaskId !== "NS-RST-B") {
  console.error("FAIL auto_start", boot);
  process.exit(8);
}

let s = boot.session!;
const running = s.tasks.filter((t) => t.state === "RUNNING" || t.state === "REPAIRING");
if (running.length !== 1 || running[0].ownerWorkerId !== trigger.workerId) {
  console.error("FAIL lease/running", running);
  process.exit(9);
}

s = completeTask(s, {
  taskId: "NS-RST-B",
  workerId: trigger.workerId,
  nowMs: Date.parse("2026-09-19T15:00:00.000Z") + 15 * 60 * 1000,
});
saveSessionFile(trigger.sessionPath, s);

// Emit next continuation for chain proof (still DISARMED for production mechanisms)
let nextStore = store;
const nextEv = makeContinuationEvent({
  sessionId: s.sessionId,
  kind: "TASK_COMPLETED",
  continuationGeneration: nextStore.continuationGeneration,
  taskId: "NS-RST-B",
  detail: "B completed; chain continuation",
});
const c = commitContinuationEvent(nextStore, nextEv);
nextStore = c.store;
const chainClaim = claimContinuationTrigger(nextStore, {
  eventId: c.event.eventId,
  mechanism: "cursor_subscribe_timer",
});
nextStore = chainClaim.store;
saveContinuationStore(trigger.storePath, nextStore);

const handoff = buildProcessExitHandoff({
  session: s,
  pendingEvents: [c.event],
  continuationGeneration: c.event.continuationGeneration,
  triggerReceipt: chainClaim.receipt,
});
fs.writeFileSync(
  path.join(dir, "PROCESS_B_EXIT_HANDOFF.json"),
  JSON.stringify(handoff, null, 2) + "\n",
);

const out = {
  process: "B",
  pid: process.pid,
  eventReceipt: "PASS",
  sessionReload: "PASS",
  autoReconcile: "PASS",
  taskBAutoStarted: true,
  taskBState: s.tasks.find((t) => t.taskId === "NS-RST-B")?.state,
  leaseOwner: running[0].ownerWorkerId,
  duplicateWork: false,
  humanPromptRequired: false,
  chainTriggerDisarmed: chainClaim.receipt.status === "DISARMED_REFUSED",
  activeWorkMs: s.activeWorkMs,
  sharedMemoryDependency: false,
};
fs.writeFileSync(path.join(dir, "process-b.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out));
process.exit(0);
