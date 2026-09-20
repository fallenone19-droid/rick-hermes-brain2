#!/usr/bin/env npx tsx
/**
 * Night Shift session/backlog observability sync — structural (no tip hardcoding).
 * Post-stack: ACTIVE session with current task; tip-stack fields optional when cleared.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadNightShiftStatus } from "../src/lib/rick-night-shift/status";
import { COMPLETED_FINGERPRINT_REGISTRY } from "../src/lib/rick-night-shift";

const s = loadNightShiftStatus();
assert.equal(s.hourlyPolling, "OFF");
assert.ok(
  s.walls?.STAGE_605_STATUS === "COMPLETE" ||
    s.walls?.STAGE_605_STATUS === "PARKED_HUMAN",
  `STAGE_605_STATUS COMPLETE|PARKED_HUMAN, got ${s.walls?.STAGE_605_STATUS}`,
);
assert.ok(
  s.sessionStatus === "ACTIVE" ||
    s.sessionStatus === "PARKED_HUMAN_CONTINUE" ||
    s.sessionStatus === "SESSION_COMPLETE",
  `sessionStatus ACTIVE|PARKED_HUMAN_CONTINUE|SESSION_COMPLETE, got ${s.sessionStatus}`,
);
assert.ok(
  s.completedFingerprintCount >= COMPLETED_FINGERPRINT_REGISTRY.fingerprints.length,
);
assert.deepEqual(
  s.completedPrRange,
  COMPLETED_FINGERPRINT_REGISTRY.completedPrRange,
);
assert.ok(s.completedPrRange[1]! >= 225);

const stateRick = JSON.parse(
  fs.readFileSync("rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json", "utf8"),
);
const postBlockFixed = stateRick.POST_BLOCK_RESUME_DEFECT_STATUS === "FIXED";

// Tip-stack obs: parked merge stack OR cleared (null) OR informational tip after merge
if (s.mergeStackParked && s.mergeStackParked !== "NO") {
  assert.ok(s.queueDepthParkedHuman >= 1, "parked union non-empty while stack waits merge");
  assert.equal(typeof s.tipStackPr, "number");
  assert.ok(s.tipStackPr! >= 161);
  assert.ok(typeof s.tipStackHead === "string" && s.tipStackHead.length >= 7);
  assert.ok(s.mergeStackParked.includes("#161") || s.mergeStackParked.includes("PARK"));
  console.log(
    `ok  tip-stack obs tip=#${s.tipStackPr} range=${JSON.stringify(s.completedPrRange)}`,
  );
} else if (s.tipStackPr != null) {
  assert.equal(typeof s.tipStackPr, "number");
  assert.ok(s.tipStackPr! >= 161);
  assert.ok(typeof s.tipStackHead === "string" && s.tipStackHead!.length >= 7);
  console.log(
    `ok  tip-stack informational tip=#${s.tipStackPr} (stack not parked); range=${JSON.stringify(s.completedPrRange)}`,
  );
} else {
  assert.equal(s.tipStackPr, null);
  assert.equal(s.mergeStackParked, null);
  console.log(
    `ok  tip-stack cleared after merge recovery; range=${JSON.stringify(s.completedPrRange)}`,
  );
}

const backlog = fs.readFileSync(
  "rick/reviews/night-shift/NIGHT_SHIFT_ACTIVE_BACKLOG.md",
  "utf8",
);
assert.match(backlog, /fp-pr-146/);
assert.match(backlog, /NS-P13-001 \| fp-pr-146/);
assert.doesNotMatch(backlog, /NS-P13-001 \| Control Deck/);

const session = JSON.parse(
  fs.readFileSync("rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json", "utf8"),
);
const running = (session.tasks || []).find(
  (t: { state: string }) => t.state === "RUNNING" || t.state === "REPAIRING",
);
if (running) {
  assert.ok(s.currentTaskId, "must have RUNNING/REPAIRING current task");
  assert.match(String(s.currentTaskId), /^NS-P\d+/);
  assert.equal(running.taskId, s.currentTaskId);
  assert.match(backlog, new RegExp(String(s.currentTaskId).replace(/-001$/, "")));
} else {
  // Intentional STOP / between-tasks / SESSION_COMPLETE morning closeout.
  assert.equal(s.currentTaskId, null);
  assert.ok(postBlockFixed, "no tip requires POST_BLOCK_RESUME_DEFECT_STATUS=FIXED");
  if (s.sessionStatus === "SESSION_COMPLETE") {
    assert.match(backlog, /SESSION_COMPLETE|HUMAN_ENDED_FOR_MORNING|NORMAL_DEVELOPMENT/);
    console.log("ok  SESSION_COMPLETE morning closeout; no current task");
  } else {
    assert.match(backlog, /fp-pr-203|NS-P61/);
    console.log("ok  tip cleared post-#203 COMPLETED; post-block FIXED (STOP before next run)");
  }
}

console.log("ok  structural session/backlog obs sync");
console.log("\n=== night-shift session/backlog obs sync PASS ===");
console.log(
  JSON.stringify(
    {
      sessionStatus: s.sessionStatus,
      currentTaskId: s.currentTaskId,
      queueDepthParkedHuman: s.queueDepthParkedHuman,
      completedFingerprintCount: s.completedFingerprintCount,
      completedPrRange: s.completedPrRange,
      tipStackPr: s.tipStackPr,
      mergeStackParked: s.mergeStackParked,
    },
    null,
    2,
  ),
);
