#!/usr/bin/env npx tsx
/**
 * Night Shift failure-mode fixture library smoke (Phases 4 / 8).
 */
import assert from "node:assert/strict";
import {
  allFailureModeKinds,
  applyFailureRecovery,
  buildFailureFixture,
  fixtureDigest,
} from "../src/lib/rick-night-shift/failure-fixtures";
import { hashesMatch } from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  const kinds = allFailureModeKinds();
  assert.equal(kinds.length, 15);
  ok("15 failure-mode kinds registered");

  for (const kind of kinds) {
    const f = buildFailureFixture(kind, "NS-FM-TEST");
    assert.equal(f.blindRetryAllowed, false);
    const rec = applyFailureRecovery(f);
    assert.equal(rec.blindRetry, false);
    assert.equal(rec.ok, true);
    assert.ok(fixtureDigest(f).length === 16);
    ok(`${kind} → ${rec.action}`);
  }

  const afterApprove = buildFailureFixture("crash_after_approve", "NS-FM-AA");
  assert.equal(afterApprove.recovery, "RESUME");
  assert.equal(afterApprove.checkpoint.mergeAttempted, false);
  ok("crash_after_approve → RESUME (no re-review / no merge yet)");

  const beforeFp = buildFailureFixture("crash_before_fingerprint", "NS-FM-BF");
  assert.equal(beforeFp.recovery, "RESUME");
  assert.equal(beforeFp.checkpoint.fingerprintWritten, false);
  ok("crash_before_fingerprint → RESUME fingerprint only");

  const duringHandoff = buildFailureFixture("crash_during_handoff", "NS-FM-CH");
  assert.equal(duringHandoff.recovery, "REPAIR");
  assert.equal(duringHandoff.checkpoint.handoffPartialWrite, true);
  ok("crash_during_handoff → REPAIR partial handoff");

  const unknown = buildFailureFixture("unknown_effect", "NS-FM-UNK");
  assert.equal(unknown.recovery, "RECONCILE_REQUIRED");
  ok("unknown_effect ⇒ RECONCILE_REQUIRED");

  const stale = buildFailureFixture("stale_hash", "NS-FM-HASH");
  const hm = hashesMatch({
    reviewedDiffHash: String(stale.checkpoint.reviewedDiffHash),
    finalDiffHash: String(stale.checkpoint.finalDiffHash),
    currentPrDiffHash: String(stale.checkpoint.currentPrDiffHash),
  });
  assert.equal(hm.ok, false);
  ok("stale_hash fixture fails hash gate");

  console.log(`\n=== night-shift failure-fixtures smoke PASS (${passed}) ===`);
  console.log("FAILURE_MODE_LIBRARY = PASS");
  console.log("NO_BLIND_RETRY = PASS");
}

main();
