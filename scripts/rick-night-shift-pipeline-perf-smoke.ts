#!/usr/bin/env npx tsx
/**
 * Night Shift pipeline reliability + performance smoke (Phases 6 / 9).
 */
import assert from "node:assert/strict";
import {
  advancePipeline,
  bridgePipelineFailureToSession,
  createPipelineState,
  mapFixtureKindToPipelineFailure,
  mapPipelineFailureToFixtureKind,
  resumePipelineAfterRepair,
  runOrdinaryPipelineHappyPath,
} from "../src/lib/rick-night-shift/pipeline";
import {
  __resetTaskIdFingerprintIndexForTests,
  buildTaskIdFingerprintIndex,
  createNightShiftSession,
  seedRunningTaskForRecovery,
} from "../src/lib/rick-night-shift";
import {
  benchDiscoveryGuard,
  benchTaskIdIndex,
  registrySize,
} from "../src/lib/rick-night-shift/perf";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  const happy = runOrdinaryPipelineHappyPath();
  assert.equal(happy.step, "DONE");
  assert.equal(happy.fingerprintId, "fp-pr-test");
  assert.equal(happy.mergeEligible, true);
  ok("ordinary happy-path pipeline → DONE");

  let state = createPipelineState();
  state = advancePipeline(state).state; // IMPLEMENT→TEST
  const failTest = advancePipeline(state, { failure: "test_fail" });
  assert.equal(failTest.ok, false);
  assert.equal(failTest.reason, "test_fail");
  ok("test failure → repair");

  state = createPipelineState();
  state = advancePipeline(state).state;
  state = advancePipeline(state).state; // REVIEW
  const revise = advancePipeline(state, { failure: "review_revise" });
  assert.equal(revise.ok, false);
  assert.equal(revise.reason, "review_revise");
  ok("REVISE at review → repair");

  state = createPipelineState();
  for (const _ of ["IMPLEMENT", "TEST", "REVIEW"]) {
    state = advancePipeline(state, {
      decision: "APPROVE",
      reviewedHash: "aaa",
    }).state;
  }
  // now HASH_VALIDATE
  const mismatch = advancePipeline(state, {
    tipHash: "bbb",
    failure: "hash_mismatch",
  });
  assert.equal(mismatch.ok, false);
  assert.ok(
    mismatch.reason === "hash_mismatch" || mismatch.reason.includes("hash"),
  );
  ok("hash mismatch blocks merge");

  state = createPipelineState();
  state.sensitiveClass = true;
  for (let i = 0; i < 5; i++) {
    const r = advancePipeline(state, {
      decision: "APPROVE",
      reviewedHash: "zzz",
      tipHash: "zzz",
    });
    state = r.state;
    if (!r.ok && r.reason === "sensitive_human_only") {
      ok("sensitive class never auto-merges");
      break;
    }
  }
  assert.equal(state.sensitiveClass, true);

  state = createPipelineState();
  // IMPLEMENT → TEST → REVIEW → HASH_VALIDATE → AUTO_MERGE
  for (let i = 0; i < 4; i++) {
    const r = advancePipeline(state, {
      decision: "APPROVE",
      reviewedHash: "m1",
      tipHash: "m1",
    });
    assert.equal(r.ok, true, r.reason);
    state = r.state;
  }
  assert.equal(state.step, "AUTO_MERGE");
  const conflict = advancePipeline(state, { failure: "merge_conflict" });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.reason, "merge_conflict");
  ok("merge conflict → repair");

  state = createPipelineState();
  for (let i = 0; i < 5; i++) {
    const r = advancePipeline(state, {
      decision: "APPROVE",
      reviewedHash: "pm1",
      tipHash: "pm1",
    });
    assert.equal(r.ok, true, r.reason);
    state = r.state;
  }
  assert.equal(state.step, "POST_MERGE_VERIFY");
  const pmFail = advancePipeline(state, { failure: "postmerge_fail" });
  assert.equal(pmFail.ok, false);
  assert.equal(pmFail.reason, "postmerge_fail");
  ok("postmerge_fail blocks fingerprint");

  // Repair → retest → re-review → DONE (same candidate)
  state = createPipelineState();
  state = advancePipeline(state).state; // TEST
  const failThen = advancePipeline(state, { failure: "test_fail" });
  assert.equal(failThen.state.phase, "REPAIR");
  const resumed = resumePipelineAfterRepair(failThen.state, {
    reviewedHash: "fixed",
    tipHash: "fixed",
    decision: "APPROVE",
    fingerprintId: "fp-pr-repair",
  });
  assert.equal(resumed.ok, true, resumed.reason);
  assert.equal(resumed.state.step, "DONE");
  assert.equal(resumed.state.fingerprintId, "fp-pr-repair");
  ok("repair resume → retest/re-review → DONE");

  const notRepair = resumePipelineAfterRepair(createPipelineState());
  assert.equal(notRepair.ok, false);
  assert.equal(notRepair.reason, "not_in_repair");
  ok("resumePipelineAfterRepair requires REPAIR phase");

  state = createPipelineState();
  state.sensitiveClass = true;
  state = advancePipeline(state).state;
  const sensFail = advancePipeline(state, { failure: "test_fail" });
  assert.equal(sensFail.state.phase, "REPAIR");
  const sensResume = resumePipelineAfterRepair(sensFail.state, {
    reviewedHash: "nope",
    tipHash: "nope",
  });
  assert.equal(sensResume.ok, false);
  assert.equal(sensResume.reason, "sensitive_human_only");
  ok("sensitive class cannot resumePipelineAfterRepair");

  // Pipeline ↔ failure-fixture bridge (single recovery story)
  assert.equal(mapPipelineFailureToFixtureKind("hash_mismatch"), "stale_hash");
  assert.equal(mapPipelineFailureToFixtureKind("merge_conflict"), "merge_conflict");
  assert.equal(mapPipelineFailureToFixtureKind("postmerge_fail"), "unknown_effect");
  assert.equal(mapFixtureKindToPipelineFailure("stale_hash"), "hash_mismatch");
  assert.equal(mapFixtureKindToPipelineFailure("partial_write"), null);
  let sess = createNightShiftSession({
    sessionId: "ns_pipe_bridge",
    sessionStart: "2026-09-18T22:08:54.000Z",
    startingMainCommit: "11754970cd7fec255908ab98bdeda2bb25b3f168",
  });
  const nowMs = Date.parse("2026-09-18T23:10:00.000Z");
  sess = seedRunningTaskForRecovery(sess, {
    taskId: "NS-BRIDGE",
    workerId: "nsw_br",
    nowMs,
  });
  const bridged = bridgePipelineFailureToSession(
    sess,
    "NS-BRIDGE",
    "hash_mismatch",
    { nowMs },
  );
  assert.equal(bridged.fixtureKind, "stale_hash");
  assert.equal(bridged.action, "HALT_RETRY");
  assert.equal(bridged.blindRetry, false);
  ok("pipeline failure bridges to session recovery (hash_mismatch→stale_hash)");

  // Memoized fingerprint index hygiene (NS-P45)
  __resetTaskIdFingerprintIndexForTests();
  const idxA = buildTaskIdFingerprintIndex();
  assert.ok(idxA.get("TI-D6B"));
  __resetTaskIdFingerprintIndexForTests();
  const idxB = buildTaskIdFingerprintIndex();
  assert.equal(idxA.get("TI-D6B"), idxB.get("TI-D6B"));
  ok("fingerprint index reset helper rebuilds equivalent map");

  assert.ok(registrySize() >= 19);
  const bench = benchDiscoveryGuard(1500);
  assert.ok(bench.avgMs < 5, `avgMs too high: ${bench.avgMs}`);
  ok(`discovery guard bench avgMs=${bench.avgMs.toFixed(4)}`);

  const idx = benchTaskIdIndex(3000);
  assert.ok(idx.speedup > 1, `expected index speedup, got ${idx.speedup}`);
  ok(
    `taskId index speedup=${idx.speedup.toFixed(1)}x (scan ${idx.scan.avgMs.toFixed(4)} vs idx ${idx.indexed.avgMs.toFixed(4)})`,
  );

  console.log(`\n=== night-shift pipeline+perf smoke PASS (${passed}) ===`);
  console.log("PIPELINE_RELIABILITY = PASS");
  console.log("PERFORMANCE_PASS = PASS");
  console.log(JSON.stringify({ bench, idx }, null, 2));
}

main();
