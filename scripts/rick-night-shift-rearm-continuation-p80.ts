#!/usr/bin/env npx tsx
/** Re-arm ACCEPTED continuation receipt for NS-P80 process boundary. */
import fs from "node:fs";
import path from "node:path";
import {
  loadSessionFile,
  loadContinuationStore,
  saveContinuationStore,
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
const s = loadSessionFile(SESSION);
if (!s) throw new Error("no session");
let store =
  loadContinuationStore(paths.canonical) ||
  loadContinuationStore(paths.hermesMirror);
if (!store) throw new Error("no store");

store = {
  ...store,
  continuationGeneration: store.continuationGeneration + 1,
  armedMechanism: "cursor_subscribe_timer",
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
if (claimed.receipt.status !== "ACCEPTED") {
  console.error(JSON.stringify(claimed.receipt, null, 2));
  throw new Error("claim_not_accepted:" + claimed.receipt.status);
}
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
  HANDOFF_CLAIM_OK: handoff.handoffClaimOk,
  TIMER_ARMED: "PENDING_SUBSCRIBE",
};
fs.writeFileSync(
  "/opt/cursor/artifacts/ns_p80_continuation_arm_meta.json",
  JSON.stringify(meta, null, 2) + "\n",
);
fs.writeFileSync(
  "/opt/cursor/artifacts/ns_process_exit_handoff_p80.json",
  JSON.stringify(handoff, null, 2) + "\n",
);
fs.writeFileSync(
  "/opt/cursor/artifacts/ns_p80_timer_arm_receipt.json",
  JSON.stringify(
    {
      receiptId: claimed.receipt.receiptId,
      eventId: committed.event.eventId,
      status: claimed.receipt.status,
      mechanism: "cursor_subscribe_timer",
      once: true,
      generation: store.continuationGeneration,
    },
    null,
    2,
  ) + "\n",
);
console.log(JSON.stringify(meta, null, 2));
