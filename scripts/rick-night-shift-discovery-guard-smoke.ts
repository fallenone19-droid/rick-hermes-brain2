#!/usr/bin/env npx tsx
/**
 * Night Shift discovery-guard smoke — durable completed fingerprints.
 * Reconciled for PR #143 (Phase12/15) + PR #146 (NS-P13-001).
 * BOOKKEEPING_ONLY closeouts are NOT fingerprinted as new engineering.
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
  assert.equal(COMPLETED_FINGERPRINT_REGISTRY.fingerprints.length, 78);
  ok("registry loads 78 completed fingerprints (#129–#158 prior + #161–#228 NS ordinary)");

  const prs = COMPLETED_FINGERPRINT_REGISTRY.fingerprints.map((f) => f.pr).sort(
    (a, b) => (a || 0) - (b || 0),
  );
  assert.ok(prs.includes(158));
  assert.ok(prs.includes(161));
  assert.ok(prs.includes(203));
  assert.ok(prs.includes(207));
  assert.ok(prs.includes(208));
  assert.ok(prs.includes(209));
  assert.ok(prs.includes(210));
  assert.ok(prs.includes(211));
  assert.ok(prs.includes(213));
  assert.ok(prs.includes(214));
  assert.ok(prs.includes(215));
  assert.ok(prs.includes(216));
  assert.ok(prs.includes(217));
  assert.ok(prs.includes(218));
  assert.ok(prs.includes(219));
  assert.ok(prs.includes(220));
  assert.ok(prs.includes(225));
  assert.ok(prs.includes(228));
  assert.equal(prs.includes(202), false, "closeout stamp #202 not fingerprinted");
  assert.equal(prs.includes(204), false, "closeout stamp #204 not fingerprinted");
  assert.deepEqual(COMPLETED_FINGERPRINT_REGISTRY.completedPrRange, [129, 228]);
  ok("completed PRs include NS stack through #228; range=[129,228]; stamps excluded");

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
  assert.equal(phase12.disposition, "ALREADY_COMPLETED");
  assert.equal(phase12.matchedFingerprintId, "fp-pr-143");
  ok("Phase12/PR #114 superseded → ALREADY_COMPLETED (#143)");

  const phase12Sig = matchDiscoveryAgainstCompleted({
    problemSignature: "stray_smoke:phase12_15_skip_to_phase_outdated_assertions",
    affectedFiles: [
      "scripts/phase12-hybrid-smoke.ts",
      "scripts/phase15-command-smoke.ts",
    ],
  });
  assert.equal(phase12Sig.disposition, "ALREADY_COMPLETED");
  ok("Phase12/15 stale assertion signature → ALREADY_COMPLETED");

  const inv = COMPLETED_FINGERPRINT_REGISTRY.investigations?.[0];
  assert.ok(inv);
  assert.equal(inv?.fingerprintId, "fp-phase12-investigation");
  assert.equal(inv?.fixStatus, "COMPLETED");
  ok("PHASE12_INVESTIGATION + PHASE12_FIX COMPLETED via #143");

  const nsP13 = matchDiscoveryAgainstCompleted({
    taskId: "NS-P13-001",
    problemSignature: "control_deck:first_run_fresh_db_no_such_table_settings",
    rootCauseSignature: "applyOAuthEnvFromStore invoked before runMigrations",
    affectedFiles: ["control-deck/server.js"],
    diagnostics: ["no such table: settings"],
  });
  assert.equal(nsP13.disposition, "ALREADY_COMPLETED");
  assert.equal(nsP13.matchedFingerprintId, "fp-pr-146");
  ok("NS-P13-001 first-run crash → ALREADY_COMPLETED (#146)");

  const parked = COMPLETED_FINGERPRINT_REGISTRY.parkedHumanRefs || [];
  assert.ok(!parked.includes("PR-114"));
  assert.ok(!parked.includes("NS-P9-003"));
  assert.ok(!parked.includes("NS-P13-001"));
  assert.ok(!parked.includes("TI-D3"));
  assert.ok(!parked.includes("TI-D4"));
  assert.ok(!parked.includes("TI-D5"));
  assert.ok(!parked.includes("TI-D6A"));
  assert.ok(!parked.includes("TI-D6B"));
  assert.ok(!parked.includes("TI-D6"));
  assert.deepEqual(
    [...parked].sort(),
    [
      "NS-P17-003",
      "NS-P18-002",
      "NS-P2-004",
      "NS-P9-002",
      "NS-P9-004",
      "PR-65",
      "TI-C2B",
      "TI-D6C",
    ].sort(),
  );
  ok("canonical PARKED_HUMAN: TI-D6B completed; TI-D6C next wall; excludes PR-114 / NS-P9-003 / NS-P13-001");

  const tiD3 = matchDiscoveryAgainstCompleted({
    taskId: "TI-D3",
    problemSignature: "stage605:ti-d3-hermes-partition-design",
    rootCauseSignature: "hermes_shared_unscoped_json_jsonl_partition_design",
    affectedFiles: ["src/lib/rick-tenant-data-migration/partition-design.ts"],
    diagnostics: ["TI-D3 design-only"],
  });
  assert.equal(tiD3.disposition, "ALREADY_COMPLETED");
  assert.equal(tiD3.matchedFingerprintId, "fp-pr-149");
  ok("TI-D3 hermes partition design → ALREADY_COMPLETED (#149)");

  const tiD4 = matchDiscoveryAgainstCompleted({
    taskId: "TI-D4",
    problemSignature: "stage605:ti-d4-ledger-idempotency-design",
    rootCauseSignature: "shared_unscoped_durable_ledger_idempotency_partition_design",
    affectedFiles: ["src/lib/rick-tenant-data-migration/ledger-design.ts"],
    diagnostics: ["TI-D4 design-only"],
  });
  assert.equal(tiD4.disposition, "ALREADY_COMPLETED");
  assert.equal(tiD4.matchedFingerprintId, "fp-pr-151");
  ok("TI-D4 ledger/idempotency design → ALREADY_COMPLETED (#151)");

  const tiD5 = matchDiscoveryAgainstCompleted({
    taskId: "TI-D5",
    problemSignature: "stage605:ti-d5-historical-reconciliation-design",
    rootCauseSignature: "historical_unbound_reconcile_disposition_evidence_design",
    affectedFiles: ["src/lib/rick-tenant-data-migration/reconcile-design.ts"],
    diagnostics: ["TI-D5 design-only"],
  });
  assert.equal(tiD5.disposition, "ALREADY_COMPLETED");
  assert.equal(tiD5.matchedFingerprintId, "fp-pr-153");
  ok("TI-D5 historical reconciliation design → ALREADY_COMPLETED (#153)");

  const tiD6a = matchDiscoveryAgainstCompleted({
    taskId: "TI-D6A",
    problemSignature: "stage605:ti-d6a-backup-markers",
    rootCauseSignature: "ti_d6a_backup_checksum_restore_copy_marker_infrastructure",
    affectedFiles: ["src/lib/rick-tenant-data-migration/backup-design.ts"],
    diagnostics: ["BACKUP_VERIFIED checksum match"],
  });
  assert.equal(tiD6a.disposition, "ALREADY_COMPLETED");
  assert.equal(tiD6a.matchedFingerprintId, "fp-pr-155");
  ok("TI-D6A backup/markers → ALREADY_COMPLETED (#155)");

  const tiD6b = matchDiscoveryAgainstCompleted({
    taskId: "TI-D6B",
    problemSignature: "stage605:ti-d6b-cc-schema",
    rootCauseSignature: "ti_d6b_cc_app_db_schema_v2_to_v3_tenant_columns",
    affectedFiles: ["src/lib/rick-tenant-data-migration/d6b-ops.ts"],
    diagnostics: ["SCHEMA_VERSION_3_PRESENT"],
  });
  assert.equal(tiD6b.disposition, "ALREADY_COMPLETED");
  assert.equal(tiD6b.matchedFingerprintId, "fp-pr-158");
  ok("TI-D6B CC schema migration → ALREADY_COMPLETED (#158)");

  const superseded = COMPLETED_FINGERPRINT_REGISTRY.supersededPrs?.[0];
  assert.ok(superseded);
  assert.equal(superseded?.pr, 114);
  assert.equal(superseded?.status, "SUPERSEDED");
  assert.equal(superseded?.REPLACED_BY, 143);
  ok("PR #114 history retained as SUPERSEDED / REPLACED_BY=143");

  const regression = matchDiscoveryAgainstCompleted({
    problemSignature: "ordinary_tsc:control_deck_live_read_metrics_json_unknown",
    provesRegression: true,
    recurrenceReason: "TS18046 reappeared on tip after merge",
    currentEvidence: "npx tsc --noEmit shows metrics.json unknown again",
  });
  assert.equal(regression.disposition, "REAL_REGRESSION");
  assert.equal(regression.matchedFingerprintId, "fp-pr-135");
  ok("proven regression → REAL_REGRESSION");

  const phase12Regression = matchDiscoveryAgainstCompleted({
    problemSignature: "stray_smoke:phase12_15_skip_to_phase_outdated_assertions",
    provesRegression: true,
    recurrenceReason: "smoke:phase12 skip-to-phase failing again after #143",
    currentEvidence: "npm run smoke:phase12 FAIL",
  });
  assert.equal(phase12Regression.disposition, "REAL_REGRESSION");
  assert.equal(phase12Regression.matchedFingerprintId, "fp-pr-143");
  ok("Phase12 proven regression after #143 → REAL_REGRESSION");

  const nsP13Regression = matchDiscoveryAgainstCompleted({
    problemSignature: "control_deck:first_run_fresh_db_no_such_table_settings",
    provesRegression: true,
    recurrenceReason: "fresh CONTROL_DECK_DATA_DIR crashes again after #146",
    currentEvidence: "no such table: settings on server.js start",
  });
  assert.equal(nsP13Regression.disposition, "REAL_REGRESSION");
  assert.equal(nsP13Regression.matchedFingerprintId, "fp-pr-146");
  ok("NS-P13-001 proven regression after #146 → REAL_REGRESSION");

  // NS-P65 rediscovery guard for #161–#208
  const nsP19 = matchDiscoveryAgainstCompleted({ taskId: "NS-P19-001" });
  assert.equal(nsP19.disposition, "ALREADY_COMPLETED");
  assert.equal(nsP19.matchedFingerprintId, "fp-pr-161");
  ok("NS-P19-001 taskId → ALREADY_COMPLETED (#161)");

  const nsP61 = matchDiscoveryAgainstCompleted({ taskId: "NS-P61-001" });
  assert.equal(nsP61.disposition, "ALREADY_COMPLETED");
  assert.equal(nsP61.matchedFingerprintId, "fp-pr-203");
  ok("NS-P61-001 taskId → ALREADY_COMPLETED (#203)");

  const nsP71 = matchDiscoveryAgainstCompleted({ taskId: "NS-P71-001" });
  assert.equal(nsP71.disposition, "ALREADY_COMPLETED");
  assert.equal(nsP71.matchedFingerprintId, "fp-pr-207");
  ok("NS-P71-001 taskId → ALREADY_COMPLETED (#207)");

  const nsP63 = matchDiscoveryAgainstCompleted({ taskId: "NS-P63-001" });
  assert.equal(nsP63.disposition, "ALREADY_COMPLETED");
  assert.equal(nsP63.matchedFingerprintId, "fp-pr-208");
  ok("NS-P63-001 taskId → ALREADY_COMPLETED (#208)");

  const nsP64 = matchDiscoveryAgainstCompleted({ taskId: "NS-P64-001" });
  assert.equal(nsP64.disposition, "ALREADY_COMPLETED");
  assert.equal(nsP64.matchedFingerprintId, "fp-pr-205");
  ok("NS-P64-001 (clean-reset continuity) → ALREADY_COMPLETED (#205)");

  const pr207 = matchDiscoveryAgainstCompleted({ relatedPr: 207 });
  assert.equal(pr207.disposition, "ALREADY_COMPLETED");
  assert.equal(pr207.matchedFingerprintId, "fp-pr-207");
  ok("relatedPr #207 → ALREADY_COMPLETED");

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
  console.log("NS_P65_REDISCOVERY_GUARD = PASS");
  console.log("PHASE12_FIX = COMPLETED");
  console.log("PHASE15_ASSERTION_FIX = COMPLETED");
  console.log("NS_P13_001_STATUS = COMPLETED");
  console.log("PR143_COMPLETION_FINGERPRINT = fp-pr-143");
  console.log("PR146_COMPLETION_FINGERPRINT = fp-pr-146");
  console.log("PR149_COMPLETION_FINGERPRINT = fp-pr-149");
  console.log("PR151_COMPLETION_FINGERPRINT = fp-pr-151");
  console.log("PR153_COMPLETION_FINGERPRINT = fp-pr-153");
  console.log("PR155_COMPLETION_FINGERPRINT = fp-pr-155");
  console.log("PR158_COMPLETION_FINGERPRINT = fp-pr-158");
  console.log("PR208_COMPLETION_FINGERPRINT = fp-pr-208");
  console.log("PR213_COMPLETION_FINGERPRINT = fp-pr-213");
  console.log("COMPLETED_PR_RANGE = [129,225]");
  console.log("TI_D3_STATUS = COMPLETED");
  console.log("TI_D4_STATUS = COMPLETED");
  console.log("TI_D5_STATUS = COMPLETED");
  console.log("TI_D6A_STATUS = COMPLETED");
  console.log("TI_D6B_STATUS = COMPLETED");
  console.log("BOOKKEEPING_ONLY_RULE = ACTIVE");
}

main();
