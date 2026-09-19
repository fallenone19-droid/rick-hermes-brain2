#!/usr/bin/env npx tsx
/**
 * Night Shift hash-binding + observability smoke (Phases 5 / 11).
 */
import assert from "node:assert/strict";
import {
  advanceReviseLoop,
  detectSourceChangedAfterReview,
  evaluateHashBinding,
  bindingVerdictReceiptDigest,
  hashBindingDigest,
} from "../src/lib/rick-night-shift/hash-binding";
import {
  buildStatusFromSession,
  loadNightShiftStatus,
} from "../src/lib/rick-night-shift/status";
import {
  admitCandidate,
  createNightShiftSession,
  startTask,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  // --- Phase 5 hash binding ---
  assert.equal(
    evaluateHashBinding({
      reviewedDiffHash: "aaa",
      finalDiffHash: "aaa",
      currentPrDiffHash: "aaa",
      openaiDecision: "APPROVE",
    }).allowMerge,
    true,
  );
  ok("exact triple + APPROVE → allowMerge");

  const approveVerdict = evaluateHashBinding({
    reviewedDiffHash: "aaa",
    finalDiffHash: "aaa",
    currentPrDiffHash: "aaa",
    openaiDecision: "APPROVE",
  });
  const d1 = bindingVerdictReceiptDigest(
    {
      reviewedDiffHash: "aaa",
      finalDiffHash: "aaa",
      currentPrDiffHash: "aaa",
      openaiDecision: "APPROVE",
    },
    approveVerdict,
  );
  const d2 = bindingVerdictReceiptDigest(
    {
      reviewedDiffHash: "aaa",
      finalDiffHash: "aaa",
      currentPrDiffHash: "aaa",
      openaiDecision: "APPROVE",
    },
    approveVerdict,
  );
  assert.equal(d1, d2);
  assert.equal(d1.length, 64);
  assert.equal(hashBindingDigest(["a", "b"]), hashBindingDigest(["a", "b"]));
  assert.notEqual(hashBindingDigest(["a"]), hashBindingDigest(["b"]));
  ok("bindingVerdictReceiptDigest deterministic");

  const mismatch = evaluateHashBinding({
    reviewedDiffHash: "aaa",
    finalDiffHash: "bbb",
    currentPrDiffHash: "bbb",
    openaiDecision: "APPROVE",
  });
  assert.equal(mismatch.HASH_MATCH, "FAIL");
  assert.equal(mismatch.allowMerge, false);
  assert.equal(mismatch.requireReReview, true);
  ok("hash mismatch rejected");

  const stale = evaluateHashBinding({
    reviewedDiffHash: "ccc",
    finalDiffHash: "ccc",
    currentPrDiffHash: "ccc",
    openaiDecision: "APPROVE",
    priorApprovedHash: "aaa",
  });
  assert.equal(stale.reason, "stale_approval_rejected");
  assert.equal(stale.allowMerge, false);
  ok("stale approval for different hash rejected");

  const priorSame = evaluateHashBinding({
    reviewedDiffHash: "same",
    finalDiffHash: "same",
    currentPrDiffHash: "same",
    openaiDecision: "APPROVE",
    priorApprovedHash: "same",
  });
  assert.equal(priorSame.allowMerge, true);
  ok("priorApprovedHash==reviewed still allows merge");

  const missing = evaluateHashBinding({
    reviewedDiffHash: null,
    finalDiffHash: "x",
    currentPrDiffHash: "x",
    openaiDecision: "APPROVE",
  });
  assert.equal(missing.reason, "missing_hash");
  assert.equal(missing.allowMerge, false);
  ok("missing_hash rejected");

  const notApprove = evaluateHashBinding({
    reviewedDiffHash: "z",
    finalDiffHash: "z",
    currentPrDiffHash: "z",
    openaiDecision: "BLOCK",
  });
  assert.equal(notApprove.reason, "decision_not_approve:BLOCK");
  assert.equal(notApprove.allowMerge, false);
  ok("decision_not_approve rejected");

  const mutated = evaluateHashBinding({
    reviewedDiffHash: "ddd",
    finalDiffHash: "ddd",
    currentPrDiffHash: "ddd",
    openaiDecision: "APPROVE",
    sourceChangedAfterReview: true,
  });
  assert.equal(mutated.reason, "source_changed_after_review");
  ok("source-changed-after-review rejected");

  const det = detectSourceChangedAfterReview({
    reviewedDiffHash: "eee",
    currentTipDiffHash: "fff",
  });
  assert.equal(det.changed, true);
  ok("tip≠reviewed → source changed");

  const detMissing = detectSourceChangedAfterReview({
    reviewedDiffHash: "",
    currentTipDiffHash: "fff",
  });
  assert.equal(detMissing.changed, true);
  assert.equal(detMissing.reason, "missing_hash_for_comparison");
  ok("detectSourceChanged missing hash → changed");

  let loop = { cycle: 0, maxCycles: 2, lastDecision: null as string | null, lastReviewedHash: null as string | null };
  let adv = advanceReviseLoop(loop, "REVISE", "h1");
  assert.equal(adv.action, "CONTINUE_REPAIR");
  loop = adv.state;
  adv = advanceReviseLoop(loop, "REVISE", "h2");
  assert.equal(adv.action, "CONTINUE_REPAIR");
  loop = adv.state;
  adv = advanceReviseLoop(loop, "REVISE", "h3");
  assert.equal(adv.action, "ESCALATE_BUDGET");
  ok("REVISE loop respects budget");

  adv = advanceReviseLoop(
    { cycle: 0, maxCycles: 3, lastDecision: null, lastReviewedHash: null },
    "APPROVE",
    "hxx",
  );
  assert.equal(adv.action, "APPROVE_GATE");
  ok("APPROVE advances to hash gate");

  // --- Phase 11 observability ---
  let session = createNightShiftSession({
    startingMainCommit: "11754970cd7fec255908ab98bdeda2bb25b3f168",
  });
  let r = admitCandidate(session, {
    taskId: "NS-HASH-OBS-SMOKE-001",
    description: "hash+obs",
    problemSignature: "night_shift:hash_obs_hardening_smoke_isolated",
  });
  session = r.state;
  const started = startTask(session, {
    taskId: "NS-HASH-OBS-SMOKE-001",
    workerId: "nsw_obs",
    branch: "cursor/night-shift-hash-obs-hardening-8b32",
  });
  session = started.state;
  r = admitCandidate(session, {
    taskId: "TI-D6C",
    description: "parked",
  });
  session = r.state;

  const snap = buildStatusFromSession(session, {
    handoffPath: "rick/reviews/night-shift/RICK_NIGHT_SHIFT_HANDOFF__2026-09-18T22-08-54Z__IN_PROGRESS.md",
  });
  assert.equal(snap.schema, "rick.night-shift.status.v1");
  assert.equal(snap.hourlyPolling, "OFF");
  assert.equal(snap.currentTaskId, "NS-HASH-OBS-SMOKE-001");
  assert.equal(snap.activeWorkerId, "nsw_obs");
  assert.equal(snap.currentBranch, "cursor/night-shift-hash-obs-hardening-8b32");
  assert.ok(snap.queueDepthParkedHuman >= 1);
  assert.equal(snap.walls?.STAGE_605_STATUS, "PARKED_HUMAN");
  assert.equal(snap.walls?.BUSINESS_OPERATIONS_GATE, "CLOSED");
  assert.ok(snap.completedFingerprintCount >= 19);
  ok("status snapshot exposes task/queue/worker/walls");

  const disk = loadNightShiftStatus(process.cwd());
  assert.equal(disk.hourlyPolling, "OFF");
  assert.ok(disk.handoffPath === null || disk.handoffPath.includes("RICK_NIGHT_SHIFT_HANDOFF__"));
  ok("loadNightShiftStatus reads repo without mutation");

  console.log(`\n=== night-shift hash+obs smoke PASS (${passed}) ===`);
  console.log("HASH_BINDING_HARDENING = PASS");
  console.log("NIGHT_SHIFT_OBSERVABILITY = PASS");
  console.log("HOURLY_POLLING = OFF");
  console.log("STAGE_605_STATUS = PARKED_HUMAN");
}

main();
