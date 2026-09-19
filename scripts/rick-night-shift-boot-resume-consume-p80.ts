#!/usr/bin/env npx tsx
/** PROCESS_B — bootResume + consume NS-P80 continuation receipt (idempotent). */
import fs from "node:fs";
import path from "node:path";
import {
  bootResumeNightShiftFromDurableState,
  loadContinuationStore,
  saveContinuationStore,
  claimContinuationTrigger,
  defaultContinuationStorePaths,
  loadSessionFile,
  saveSessionFile,
} from "../src/lib/rick-night-shift";

const EXPECTED_RECEIPT = "nsrc_b33fa55ba500";
const EXPECTED_EVENT = "nsev_137889c17b05";
const SESSION = path.join(
  process.cwd(),
  "rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json",
);
const paths = defaultContinuationStorePaths();

const boot = bootResumeNightShiftFromDurableState({
  filePath: SESSION,
  workerId: "nsw_p80",
  nowMs: Date.now(),
});

let store =
  loadContinuationStore(paths.canonical) ||
  loadContinuationStore(paths.hermesMirror);
if (!store) throw new Error("continuation_store_missing");

const priorClaim = store.claimedByEventId[EXPECTED_EVENT];
const claimed = claimContinuationTrigger(store, {
  eventId: EXPECTED_EVENT,
  mechanism: "cursor_subscribe_timer",
});
store = claimed.store;
// Disarm after consume — consumed timer must not remain armed
store = { ...store, armedMechanism: null };
saveContinuationStore(paths.canonical, store);
saveContinuationStore(paths.hermesMirror, store);

// STATE TIMER_ARMED=NO
for (const rel of [
  "rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json",
  ".hermes/development/night-shift/RICK_NIGHT_SHIFT_STATE.json",
]) {
  const p = path.join(process.cwd(), rel);
  if (!fs.existsSync(p)) continue;
  const st = JSON.parse(fs.readFileSync(p, "utf8"));
  st.NIGHT_SHIFT_TIMER_ARMED = "NO";
  st.updatedAt = new Date().toISOString();
  st.CURRENT_TASK_ID = boot.nextTaskId || "NS-P80-001";
  st.NEXT_ELIGIBLE_TASK = "NS-P80-001";
  fs.writeFileSync(p, JSON.stringify(st, null, 2) + "\n");
}

const session = loadSessionFile(SESSION);
const p80 = session?.tasks.find((t) => t.taskId === "NS-P80-001");
// Ensure P80 is RUNNING with our worker if boot left it ready/running
if (session && p80 && p80.state === "RUNNING") {
  saveSessionFile(SESSION, {
    ...session,
    currentTaskId: "NS-P80-001",
    lastProgressAt: new Date().toISOString(),
  });
}

const out = {
  CLAIM_STATUS: claimed.receipt.status,
  CLAIM_DETAIL: claimed.receipt.detail,
  PRIOR_CLAIMED_BY: priorClaim || null,
  EXPECTED_RECEIPT,
  EXPECTED_EVENT,
  TIMER_ARMED: "NO",
  ARMED_MECHANISM: store.armedMechanism,
  bootOk: boot.ok,
  bootReason: boot.reason,
  started: boot.started,
  nextTaskId: boot.nextTaskId,
  p80State: p80?.state ?? null,
  activeWorkMs: boot.session?.activeWorkMs ?? null,
  status: boot.session?.status ?? null,
  DUPLICATE_OK:
    claimed.receipt.status === "DUPLICATE_IGNORED" ||
    (claimed.receipt.status === "ACCEPTED" && Boolean(priorClaim)),
};
fs.writeFileSync(
  "/opt/cursor/artifacts/ns_p80_boot_resume_consume.json",
  JSON.stringify(out, null, 2) + "\n",
);
console.log(JSON.stringify(out, null, 2));
if (!boot.ok) process.exit(1);
if (
  claimed.receipt.status !== "DUPLICATE_IGNORED" &&
  claimed.receipt.status !== "ACCEPTED"
) {
  process.exit(2);
}
