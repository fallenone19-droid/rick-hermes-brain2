#!/usr/bin/env npx tsx
/** PROCESS_A — NS-P71 live one-shot arm setup (fixture session + ACCEPTED receipt). */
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
  MINIMUM_ACTIVE_WORK_MS,
} from "../src/lib/rick-night-shift";

const dir = process.argv[2] || "/opt/cursor/artifacts/ns-p71-live-proof";
fs.mkdirSync(dir, { recursive: true });
const sessionPath = path.join(dir, "RICK_NIGHT_SHIFT_SESSION.json");
const storePath = path.join(dir, "CONTINUATION_STORE.json");
const handoffPath = path.join(dir, "PROCESS_EXIT_HANDOFF.json");
const metaPath = path.join(dir, "PROCESS_A_META.json");

const t0 = Date.now();
let s = createNightShiftSession({
  sessionId: "ns_p71_live_arm_once",
  sessionStart: new Date(t0).toISOString(),
  startingMainCommit: "48c3e45412454b8cba4b0345d5a0c47134a284cb",
});
s = admitCandidate(s, {
  taskId: "NS-P71-LIVE-A",
  description: "NS-P71 live proof task A (fixture ordinary)",
  problemSignature: "night_shift:ns_p71_live_a",
  nowMs: t0,
}).state;
s = startTask(s, {
  taskId: "NS-P71-LIVE-A",
  workerId: "nsw_p71_a",
  nowMs: t0,
}).state;
s = completeTask(s, {
  taskId: "NS-P71-LIVE-A",
  workerId: "nsw_p71_a",
  activeWorkMsDelta: 25 * 60 * 1000,
  fingerprintId: "fp-ns-p71-live-a",
  openaiDecision: "APPROVE",
});
s = admitCandidate(s, {
  taskId: "NS-P71-LIVE-B",
  description: "NS-P71 live proof task B — must auto-start after one-shot timer",
  problemSignature: "night_shift:ns_p71_live_b",
  nowMs: t0 + 1,
}).state;

if (!needsProcessRestart(s)) throw new Error("needsProcessRestart false");
if (s.activeWorkMs >= MINIMUM_ACTIVE_WORK_MS) throw new Error("activeWorkMs too high");

let store = createContinuationStore(s.sessionId);
store = { ...store, armedMechanism: "cursor_subscribe_timer" };

const ev = makeContinuationEvent({
  sessionId: s.sessionId,
  kind: "PROCESS_RESTART_REQUIRED",
  continuationGeneration: store.continuationGeneration,
  taskId: "NS-P71-LIVE-B",
  detail: "APPROVE_NS_P71_ARM_CURSOR_SUBSCRIBE_TIMER_ONCE live proof",
});
const committed = commitContinuationEvent(store, ev);
store = committed.store;

const claimed = claimContinuationTrigger(store, {
  eventId: committed.event.eventId,
  mechanism: "cursor_subscribe_timer",
});
store = claimed.store;
if (claimed.receipt.status !== "ACCEPTED") {
  throw new Error("claim failed: " + JSON.stringify(claimed.receipt));
}

saveSessionFile(sessionPath, s);
saveContinuationStore(storePath, store);

const handoff = buildProcessExitHandoff({
  session: s,
  pendingEvents: [committed.event],
  continuationGeneration: committed.event.continuationGeneration,
  triggerReceipt: claimed.receipt,
  nextEligibleTaskId: "NS-P71-LIVE-B",
});
if (!handoff.handoffClaimOk) throw new Error("handoffClaimOk false");
fs.writeFileSync(handoffPath, JSON.stringify(handoff, null, 2) + "\n");

const meta = {
  PROCESS: "A",
  pid: process.pid,
  sessionId: s.sessionId,
  sessionPath,
  storePath,
  handoffPath,
  eventId: committed.event.eventId,
  receiptId: claimed.receipt.receiptId,
  receiptStatus: claimed.receipt.status,
  continuationGeneration: committed.event.continuationGeneration,
  nextEligibleTaskId: "NS-P71-LIVE-B",
  activeWorkMs: s.activeWorkMs,
  minimumActiveWorkMs: MINIMUM_ACTIVE_WORK_MS,
  TIMER_MODE: "ONE_SHOT",
  AUTHORIZATION: "APPROVE_NS_P71_ARM_CURSOR_SUBSCRIBE_TIMER_ONCE",
  HOURLY_POLLING: "OFF",
  handoffClaimOk: handoff.handoffClaimOk,
  exitedAt: new Date().toISOString(),
};
fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + "\n");
console.log(JSON.stringify(meta, null, 2));
