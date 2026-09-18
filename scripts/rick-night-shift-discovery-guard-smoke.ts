#!/usr/bin/env npx tsx
/**
 * Night Shift discovery-guard smoke — duplicate prevention for completed #129–#138.
 */
import assert from "node:assert/strict";
import {
  COMPLETED_FINGERPRINT_REGISTRY,
  matchDiscoveryAgainstCompleted,
  listActiveOrdinaryBacklogIds,
} from "../src/lib/rick-night-shift";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

function main() {
  assert.equal(
    COMPLETED_FINGERPRINT_REGISTRY.schema,
    "rick.night-shift.completed-fingerprints.v1",
  );
  assert.equal(COMPLETED_FINGERPRINT_REGISTRY.fingerprints.length, 12);
  ok("registry loads 12 completed fingerprints (#129–#138, #140, #141)");

  const prs = COMPLETED_FINGERPRINT_REGISTRY.fingerprints.map((f) => f.pr).sort(
    (a, b) => (a || 0) - (b || 0),
  );
  assert.deepEqual(prs, [129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 140, 141]);
  ok("completed PRs include 129–138 plus 140–141");

  for (const fp of COMPLETED_FINGERPRINT_REGISTRY.fingerprints) {
    assert.equal(fp.status, "COMPLETED");
    assert.equal(fp.ACTIVE_PLAN, false);
    assert.equal(fp.ELIGIBLE_FOR_REDISCOVERY, false);
    assert.equal(fp.ELIGIBLE_FOR_REEXECUTION, false);
    assert.ok(fp.mergeCommit && fp.mergeCommit.length >= 40);
  }
  ok("all fingerprints terminal + rediscovery disabled");

  const liveRead = matchDiscoveryAgainstCompleted({
    problemSignature: "ordinary_tsc:control_deck_live_read_metrics_json_unknown",
    diagnostics: ["TS18046 metrics.json unknown"],
    affectedFiles: ["scripts/rick-control-deck-live-read-stage2-smoke.ts"],
  });
  assert.equal(liveRead.disposition, "ALREADY_COMPLETED");
  assert.equal(liveRead.matchedFingerprintId, "fp-pr-135");
  ok("live-read TS18046 → ALREADY_COMPLETED (#135)");

  const booksAssert = matchDiscoveryAgainstCompleted({
    rootCauseSignature: "assert:books-stage6/7 status drift vs durable/fixture",
    affectedFiles: [
      "scripts/rick-dev-automation-stage2-1-unattended-smoke.ts",
      "scripts/rick-dev-notifications-production-readiness-smoke.ts",
    ],
  });
  assert.equal(booksAssert.disposition, "ALREADY_COMPLETED");
  assert.equal(booksAssert.matchedFingerprintId, "fp-pr-138");
  ok("books-stage assert align → ALREADY_COMPLETED (#138)");

  const unused = matchDiscoveryAgainstCompleted({
    problemSignature: "ordinary_lint:unused_vars_batch_smokes_libs",
  });
  assert.equal(unused.disposition, "ALREADY_COMPLETED");
  assert.equal(unused.matchedFingerprintId, "fp-pr-136");
  ok("unused-vars batch → ALREADY_COMPLETED (#136)");

  const stage231 = matchDiscoveryAgainstCompleted({
    problemSignature: "ordinary_typing:stage2_3_1_baseStage_any_to_RoadmapStage",
    diagnostics: ["@typescript-eslint/no-explicit-any", "baseStage(): any"],
    affectedFiles: ["scripts/rick-dev-automation-stage2-3-1-smoke.ts"],
  });
  assert.equal(stage231.disposition, "ALREADY_COMPLETED");
  assert.equal(stage231.matchedFingerprintId, "fp-pr-140");
  ok("stage2-3-1 RoadmapStage typing → ALREADY_COMPLETED (#140)");

  const guard = matchDiscoveryAgainstCompleted({
    problemSignature:
      "ordinary_bookkeeping:night_shift_completed_fingerprint_registry_and_discovery_guard",
    affectedFiles: ["src/lib/rick-night-shift/completed-fingerprints.ts"],
  });
  assert.equal(guard.disposition, "ALREADY_COMPLETED");
  assert.equal(guard.matchedFingerprintId, "fp-pr-141");
  ok("duplicate-discovery guard → ALREADY_COMPLETED (#141)");

  const phase12 = matchDiscoveryAgainstCompleted({
    problemSignature: "stray_smoke:phase12_15_skip_to_phase_outdated_assertions",
    relatedPr: 114,
  });
  assert.equal(phase12.disposition, "PARKED_HUMAN");
  ok("Phase12/PR #114 → PARKED_HUMAN (investigation done, fix waiting)");

  const inv = COMPLETED_FINGERPRINT_REGISTRY.investigations?.[0];
  assert.ok(inv);
  assert.equal(inv?.fingerprintId, "fp-phase12-investigation");
  assert.equal(inv?.fixStatus, "WAITING_HUMAN_PR_114");
  ok("PHASE12_INVESTIGATION completed; PHASE12_FIX waiting PR #114");

  const regression = matchDiscoveryAgainstCompleted({
    problemSignature: "ordinary_tsc:control_deck_live_read_metrics_json_unknown",
    provesRegression: true,
    recurrenceReason: "TS18046 reappeared on tip after merge",
    currentEvidence: "npx tsc --noEmit shows metrics.json unknown again",
  });
  assert.equal(regression.disposition, "REAL_REGRESSION");
  assert.equal(regression.matchedFingerprintId, "fp-pr-135");
  ok("proven regression → REAL_REGRESSION (allowed new task)");

  const novel = matchDiscoveryAgainstCompleted({
    problemSignature: "ordinary_tsc:brand_new_widget_type_error_xyz",
    affectedFiles: ["scripts/rick-brand-new-widget-smoke.ts"],
    diagnostics: ["TS2304 Cannot find name WidgetX"],
  });
  assert.equal(novel.disposition, "NEW_ORDINARY_CANDIDATE");
  ok("novel signature → NEW_ORDINARY_CANDIDATE");

  const active = listActiveOrdinaryBacklogIds([
    { taskId: "NS-P9-001", status: "COMPLETE", classification: "ORDINARY_DEVELOPMENT" },
    { taskId: "NS-P9-002", status: "PARKED", classification: "HUMAN_REQUIRED" },
    { taskId: "NS-NEW", status: "PLANNED", classification: "ORDINARY_DEVELOPMENT" },
  ]);
  assert.deepEqual(active, ["NS-NEW"]);
  ok("active ordinary backlog excludes COMPLETE + PARKED");

  console.log("\n=== night-shift discovery-guard smoke PASS ===");
  console.log("DUPLICATE_DISCOVERY_GUARD = PASS");
  console.log("PHASE12_INVESTIGATION = COMPLETED");
  console.log("PHASE12_FIX = WAITING_HUMAN_PR_114");
}

main();
