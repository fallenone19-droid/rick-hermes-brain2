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
  assert.equal(kinds.length, 12);
  ok("12 failure-mode kinds registered");

  for (const kind of kinds) {
    const f = buildFailureFixture(kind, "NS-FM-TEST");
    assert.equal(f.blindRetryAllowed, false);
    const rec = applyFailureRecovery(f);
    assert.equal(rec.blindRetry, false);
    assert.equal(rec.ok, true);
    assert.ok(fixtureDigest(f).length === 16);
    ok(`${kind} → ${rec.action}`);
  }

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
