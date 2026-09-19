#!/usr/bin/env npx tsx
import fs from "node:fs";
import path from "node:path";
import {
  loadSessionFile,
  saveSessionFile,
  completeTaskAndPersist,
  admitCandidate,
  startTask,
  loadContinuationStore,
  saveContinuationStore,
  createContinuationStore,
  makeContinuationEvent,
  commitContinuationEvent,
  claimContinuationTrigger,
  buildProcessExitHandoff,
  defaultContinuationStorePaths,
  MINIMUM_ACTIVE_WORK_MS,
} from "../src/lib/rick-night-shift";

const SESSION = path.join(
  process.cwd(),
  "rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json",
);
const paths = defaultContinuationStorePaths();

const loaded = loadSessionFile(SESSION);
if (!loaded) throw new Error("session_load_failed");
let s = loaded;

const c = completeTaskAndPersist({
  filePath: SESSION,
  session: s,
  taskId: "NS-P79-001",
  workerId: "nsw_p79",
  mergeCommit: "d88ae43f92ab3b46f59eaff317c90addb6162857",
  reviewedDiffHash:
    "c8ffaa115572ca795fae22a0caccbf6e537a2197a3ee9317cd65a1999eba09c2",
  finalDiffHash:
    "c8ffaa115572ca795fae22a0caccbf6e537a2197a3ee9317cd65a1999eba09c2",
  openaiReviewId: "sup_4a7e972d2416ce09",
  openaiDecision: "APPROVE",
  pr: 223,
});
s = c.session;

const a = admitCandidate(s, {
  taskId: "NS-P80-001",
  description:
    "Lease heartbeat on live progress path (recordProgress / IMPLEMENT)",
  problemSignature: "night_shift:ns-p80-001-lease-heartbeat",
  rootCauseSignature: "night_shift:heartbeat-only-on-beginRepair",
  remediationClass: "night_shift_ordinary",
  authorityClass: "ORDINARY",
  discoveryDisposition: "NEW_ORDINARY_CANDIDATE",
});
if (!a.admitted) throw new Error("admit:" + a.action);
s = a.state;
const st = startTask(s, {
  taskId: "NS-P80-001",
  workerId: "nsw_p80",
  branch: "cursor/night-shift-ns-p80-lease-heartbeat-8b32",
});
if (!st.ok) throw new Error("start:" + st.reason);
s = st.state;
s = { ...s, lastProgressAt: new Date().toISOString() };
saveSessionFile(SESSION, s);

let store =
  loadContinuationStore(paths.canonical) ||
  loadContinuationStore(paths.hermesMirror) ||
  createContinuationStore(s.sessionId);
if (store.sessionId !== s.sessionId) {
  store = createContinuationStore(s.sessionId);
}
store = {
  ...store,
  continuationGeneration: store.continuationGeneration + 1,
};
const event = makeContinuationEvent({
  sessionId: s.sessionId,
  kind: "WORKER_EXITED_WITH_RESUMABLE_STATE",
  continuationGeneration: store.continuationGeneration,
  taskId: "NS-P80-001",
  detail:
    "ACTIVE under 10h after P79; one-shot timer continuation authorized this session; next=NS-P80-001",
});
const committed = commitContinuationEvent(store, event);
store = committed.store;
const claimed = claimContinuationTrigger(store, {
  eventId: committed.event.eventId,
  mechanism: "cursor_subscribe_timer",
});
store = claimed.store;
store = { ...store, armedMechanism: "cursor_subscribe_timer" };
saveContinuationStore(paths.canonical, store);
saveContinuationStore(paths.hermesMirror, store);

const handoff = buildProcessExitHandoff({
  session: s,
  pendingEvents: [committed.event],
  continuationGeneration: store.continuationGeneration,
  triggerReceipt: claimed.receipt,
  nextEligibleTaskId: "NS-P80-001",
});

const meta = {
  SESSION_ID: s.sessionId,
  STATUS: s.status,
  ACTIVE_WORK_MS: s.activeWorkMs,
  MINIMUM_ACTIVE_WORK_MS: MINIMUM_ACTIVE_WORK_MS,
  UNDER_10H: s.activeWorkMs < MINIMUM_ACTIVE_WORK_MS,
  CURRENT_TASK: s.currentTaskId,
  LAST_COMPLETED: "NS-P79-001",
  EVENT_ID: committed.event.eventId,
  RECEIPT_ID: claimed.receipt.receiptId,
  RECEIPT_STATUS: claimed.receipt.status,
  CONTINUATION_GENERATION: store.continuationGeneration,
  TIP_MAIN: "d88ae43f92ab3b46f59eaff317c90addb6162857",
  P79_CONTINUATION_EVENT: c.continuationEventId,
  P79_CONTINUATION_REASON: c.continuationCommitReason,
  HANDOFF_CLAIM_OK: handoff.handoffClaimOk,
};
fs.writeFileSync(
  "/opt/cursor/artifacts/ns_p80_continuation_arm_meta.json",
  JSON.stringify(meta, null, 2) + "\n",
);
fs.writeFileSync(
  "/opt/cursor/artifacts/ns_process_exit_handoff_p80.json",
  JSON.stringify(handoff, null, 2) + "\n",
);
console.log(JSON.stringify(meta, null, 2));
