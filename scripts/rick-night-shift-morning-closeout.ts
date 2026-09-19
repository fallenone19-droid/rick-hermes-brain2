#!/usr/bin/env npx tsx
/**
 * Morning closeout: complete NS-P80 durable checkpoint → SESSION_COMPLETE.
 * EARLY_STOP_REASON = HUMAN_ENDED_FOR_MORNING. Does NOT admit next task.
 */
import fs from "node:fs";
import path from "node:path";
import {
  loadSessionFile,
  saveSessionFile,
  completeTaskAndPersist,
  endSession,
  defaultContinuationStorePaths,
  loadContinuationStore,
  saveContinuationStore,
  MINIMUM_ACTIVE_WORK_MS,
} from "../src/lib/rick-night-shift";

const SESSION = path.join(
  process.cwd(),
  "rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json",
);
const ENDING_MAIN = "94a35e6c8fc15a7339282de9b7ddb5a145e8d1a8";
const SESSION_END = new Date().toISOString();

const loaded = loadSessionFile(SESSION);
if (!loaded) throw new Error("session_load_failed");

const completed = completeTaskAndPersist({
  filePath: SESSION,
  session: loaded,
  taskId: "NS-P80-001",
  workerId: "nsw_p80",
  mergeCommit: ENDING_MAIN,
  fingerprintId: "fp-pr-225",
  reviewedDiffHash:
    "fd691400727ef95eb52eabb664dcc5f0f6b950718ac494fd3ca6ade70383264f",
  finalDiffHash:
    "fd691400727ef95eb52eabb664dcc5f0f6b950718ac494fd3ca6ade70383264f",
  openaiReviewId: "sup_fe622582bda045c3",
  openaiDecision: "APPROVE",
  pr: 225,
});

const ended = endSession(completed.session, {
  endingMainCommit: ENDING_MAIN,
  sessionEnd: SESSION_END,
  reason: "SESSION_COMPLETE",
  earlyStopReason: "HUMAN_ENDED_FOR_MORNING",
});
if (!ended.ok) {
  console.error(JSON.stringify(ended.gate, null, 2));
  throw new Error(`endSession_failed:${ended.reason}`);
}

const saved = saveSessionFile(SESSION, ended.state);

// Ensure continuation store disarmed
const paths = defaultContinuationStorePaths();
for (const p of [paths.canonical, paths.hermesMirror]) {
  const store = loadContinuationStore(p);
  if (!store) continue;
  if (store.armedMechanism !== null) {
    saveContinuationStore(p, { ...store, armedMechanism: null });
  }
}

const out = {
  P80_COMPLETED: completed.saved,
  P80_DELTA_MS: completed.activeWorkMsDelta,
  P80_CONTINUATION_EVENT: completed.continuationEventId,
  END_OK: ended.ok,
  END_REASON: ended.reason,
  GATE: ended.gate,
  SESSION_STATUS: ended.state.status,
  ACTIVE_WORK_MS: ended.state.activeWorkMs,
  MINIMUM_ACTIVE_WORK_MS: MINIMUM_ACTIVE_WORK_MS,
  MINIMUM_ACTIVE_WORK_TARGET_MET: false,
  EARLY_STOP_REASON: "HUMAN_ENDED_FOR_MORNING",
  CURRENT_TASK_ID: ended.state.currentTaskId,
  LAST_COMPLETED: ended.state.completedTaskIds.slice(-1)[0] ?? null,
  COMPLETED_COUNT: ended.state.completedTaskIds.length,
  SESSION_START: ended.state.sessionStart,
  SESSION_END: ended.state.sessionEnd,
  STARTING_MAIN: ended.state.startingMainCommit,
  ENDING_MAIN: ended.state.endingMainCommit,
  SAVED: saved.ok,
  TIMER_ARMED: "NO",
  ARMED_MECHANISM: null,
  NEXT_TASK_ADMITTED: false,
};
fs.writeFileSync(
  "/opt/cursor/artifacts/ns_morning_closeout_receipt.json",
  JSON.stringify(out, null, 2) + "\n",
);
console.log(JSON.stringify(out, null, 2));
