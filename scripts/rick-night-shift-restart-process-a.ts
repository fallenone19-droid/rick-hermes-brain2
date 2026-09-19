#!/usr/bin/env npx tsx
/**
 * Process A — commit continuation event + fixture trigger receipt, then EXIT.
 * Usage: npx tsx scripts/rick-night-shift-restart-process-a.ts <dir>
 */
import fs from "node:fs";
import path from "node:path";
import {
  createNightShiftSession,
  admitCandidate,
  startTask,
  completeTask,
  saveSessionFile,
  createContinuationStore,
  makeContinuationEvent,
  commitContinuationEvent,
  claimContinuationTrigger,
  buildProcessExitHandoff,
  needsProcessRestart,
  saveContinuationStore,
} from "../src/lib/rick-night-shift";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: restart-process-a <dir>");
  process.exit(2);
}

const sessionPath = path.join(dir, "RICK_NIGHT_SHIFT_SESSION.json");
const storePath = path.join(dir, "CONTINUATION_STORE.json");
const handoffPath = path.join(dir, "PROCESS_EXIT_HANDOFF.json");
const triggerPath = path.join(dir, "FIXTURE_TRIGGER.json");

const t0 = Date.parse("2026-09-19T14:00:00.000Z");
let s = createNightShiftSession({
  sessionId: "ns_restart_trigger_fixture",
  sessionStart: "2026-09-19T14:00:00.000Z",
  startingMainCommit: "deadbeefrestart01",
});
s = admitCandidate(s, {
  taskId: "NS-RST-A",
  description: "task A",
  problemSignature: "night_shift:restart_a",
  nowMs: t0,
}).state;
s = startTask(s, {
  taskId: "NS-RST-A",
  workerId: "nsw_a",
  nowMs: t0,
}).state;
s = completeTask(s, {
  taskId: "NS-RST-A",
  workerId: "nsw_a",
  activeWorkMsDelta: 20 * 60 * 1000,
});
s = admitCandidate(s, {
  taskId: "NS-RST-B",
  description: "task B must auto-start after trigger",
  problemSignature: "night_shift:restart_b",
  nowMs: t0 + 1,
}).state;

if (!needsProcessRestart(s)) {
  console.error("FAIL needsProcessRestart false");
  process.exit(3);
}

let store = createContinuationStore(s.sessionId);
const ev = makeContinuationEvent({
  sessionId: s.sessionId,
  kind: "PROCESS_RESTART_REQUIRED",
  continuationGeneration: store.continuationGeneration,
  taskId: "NS-RST-B",
  detail: "ACTIVE below 10h; B READY; no RUNNING",
});
const committed = commitContinuationEvent(store, ev);
store = committed.store;
// Replay same logical event — must be duplicate
const replay = commitContinuationEvent(
  store,
  makeContinuationEvent({
    sessionId: s.sessionId,
    kind: "PROCESS_RESTART_REQUIRED",
    continuationGeneration: store.continuationGeneration,
    taskId: "NS-RST-B",
    detail: "ACTIVE below 10h; B READY; no RUNNING",
  }),
);
if (!replay.duplicate || replay.event.eventId !== committed.event.eventId) {
  console.error("FAIL event_idempotency");
  process.exit(4);
}

// Production mechanisms must refuse while DISARMED
const disarmed = claimContinuationTrigger(store, {
  eventId: committed.event.eventId,
  mechanism: "cursor_subscribe_timer",
});
store = disarmed.store;
if (disarmed.receipt.status !== "DISARMED_REFUSED") {
  console.error("FAIL expected DISARMED_REFUSED", disarmed.receipt);
  process.exit(5);
}

// Fixture trigger (smoke only) — ACCEPTED with receipt
const claimed = claimContinuationTrigger(store, {
  eventId: committed.event.eventId,
  mechanism: "fixture_file_trigger",
  allowFixture: true,
});
store = claimed.store;
if (claimed.receipt.status !== "ACCEPTED") {
  console.error("FAIL fixture claim", claimed.receipt);
  process.exit(6);
}
const dupClaim = claimContinuationTrigger(store, {
  eventId: committed.event.eventId,
  mechanism: "fixture_file_trigger",
  allowFixture: true,
});
store = dupClaim.store;
if (dupClaim.receipt.status !== "DUPLICATE_IGNORED") {
  console.error("FAIL duplicate claim", dupClaim.receipt);
  process.exit(7);
}

saveSessionFile(sessionPath, s);
saveContinuationStore(storePath, store);

const handoff = buildProcessExitHandoff({
  session: s,
  pendingEvents: [committed.event],
  continuationGeneration: committed.event.continuationGeneration,
  triggerReceipt: claimed.receipt,
  nextEligibleTaskId: "NS-RST-B",
});
if (!handoff.handoffClaimOk) {
  console.error("FAIL handoffClaimOk");
  process.exit(8);
}
fs.writeFileSync(handoffPath, JSON.stringify(handoff, null, 2) + "\n");

// Durable trigger payload Process B will consume autonomously (fixture stand-in)
fs.writeFileSync(
  triggerPath,
  JSON.stringify(
    {
      schema: "rick.night-shift.fixture-trigger.v1",
      eventId: committed.event.eventId,
      receiptId: claimed.receipt.receiptId,
      sessionPath,
      storePath,
      workerId: "nsw_b",
    },
    null,
    2,
  ) + "\n",
);

const out = {
  process: "A",
  pid: process.pid,
  eventId: committed.event.eventId,
  receiptId: claimed.receipt.receiptId,
  receiptStatus: claimed.receipt.status,
  disarmedStatus: disarmed.receipt.status,
  duplicateReplay: true,
  duplicateClaim: true,
  handoffClaimOk: handoff.handoffClaimOk,
  nextEligibleTaskId: "NS-RST-B",
  activeWorkMs: s.activeWorkMs,
};
fs.writeFileSync(path.join(dir, "process-a.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out));
process.exit(0);
