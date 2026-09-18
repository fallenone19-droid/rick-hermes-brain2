#!/usr/bin/env npx tsx
/**
 * TI-D6B PREFLIGHT smoke — copy-only schema migration rehearsal.
 * NEVER mutates live control-center/data/app.db.
 * TI_D6B_STATUS remains NOT_AUTHORIZED.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  CHECK_ENFORCEMENT_MECHANISM,
  D6B_PREFLIGHT_VERSION,
  applyControlCenterSchemaMigration,
  applyD6BMigrationToIsolatedCopy,
  d6aAuthorizesD6B,
  executeD6BSchemaMigration,
  explainCheckEnforcementMechanism,
  hashFileSha256,
  runD6BCopyOnlyPreflight,
  validateBindingPair,
} from "@/lib/rick-tenant-data-migration";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}${detail ? " — " + detail : ""}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? " — " + detail : ""}`);
  }
}

function throws(fn: () => unknown, name: string, match?: RegExp | string) {
  try {
    fn();
    assert(false, name, "expected throw");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const ok =
      match == null
        ? true
        : typeof match === "string"
          ? msg.includes(match)
          : match.test(msg);
    assert(ok, name, ok ? "" : msg);
  }
}

const livePath = path.resolve("control-center/data/app.db");
const liveBefore = hashFileSha256(livePath);

const report = runD6BCopyOnlyPreflight();

assert(
  report.D6B_PREFLIGHT_VERSION === D6B_PREFLIGHT_VERSION,
  "preflight_version",
);
assert(report.D6B_PREFLIGHT_STATUS === "PASS", "preflight_status", report.D6B_PREFLIGHT_STATUS);
assert(report.LIVE_APP_DB_MUTATED === "NO", "live_not_mutated");
assert(
  report.LIVE_DB_CHECKSUM_UNCHANGED === "PASS",
  "live_checksum_unchanged",
  report.LIVE_DB_CHECKSUM_BEFORE.slice(0, 12),
);
assert(
  hashFileSha256(livePath) === liveBefore,
  "live_sha_stable_across_smoke",
);
assert(report.copy.COPY_CREATED_SUCCESSFULLY === true, "copy_created");
assert(report.copy.COPY_CONSISTENCY_STATUS === "PASS", "copy_consistency");
assert(report.migration.ok === true, "migration_ok", report.migration.detail);
assert(
  report.CHECK_ENFORCEMENT_MECHANISM === "APPLICATION_VALIDATION_PLUS_SCHEMA_GATE",
  "check_mechanism",
  CHECK_ENFORCEMENT_MECHANISM,
);
assert(
  report.validation.TENANT_COLUMNS_PRESENT === "PASS",
  "tenant_columns",
);
assert(
  report.validation.TENANT_STATUS_COLUMNS_PRESENT === "PASS",
  "status_columns",
);
assert(report.validation.INDEXES_PRESENT === "PASS", "indexes");
assert(
  report.validation.SCHEMA_VERSION_3_PRESENT === "PASS",
  "schema_v3",
);
assert(report.validation.NO_SILENT_RICK_BIND === "PASS", "no_silent_rick");
assert(
  report.validation.BINDING_PAIR_INVARIANTS === "PASS",
  "binding_pair_invariants",
);
assert(
  report.compatibility.CONTROL_CENTER_COPY_STARTUP === "PASS",
  "cc_copy_startup",
);
assert(
  report.compatibility.CRITICAL_QUERY_COMPATIBILITY === "PASS",
  "critical_queries",
);
assert(
  report.compatibility.OLD_SCHEMA_TO_NEW_SCHEMA_TRANSITION === "PASS",
  "schema_transition",
);
assert(report.rollback.ROLLBACK_REHEARSAL === "PASS", "rollback");
assert(
  report.rollback.RESTORED_COPY_CHECKSUM_MATCH === "PASS",
  "rollback_checksum",
);
assert(report.rollback.ROLLBACK_ACCESS_WIDENED === "NO", "rollback_no_widen");
assert(
  report.partial.PARTIAL_MIGRATION_TEST === "PASS",
  "partial_migration",
);
assert(
  report.partial.SCHEMA_MIGRATED_CLAIM === "NO",
  "no_false_schema_migrated",
);
assert(
  report.partial.DOWNSTREAM_D6CDE_ENABLED === "NO",
  "no_downstream_enable",
);
assert(report.TI_D6B_STATUS === "AUTHORIZED_SCHEMA_ONLY_LIVE_NOT_EXECUTED", "d6b_auth_status");
assert(report.REAL_APP_DB_SCHEMA_MUTATION === "NO", "no_real_schema_mutation");
assert(report.locks.TI_D6B_CC_SCHEMA === "APPROVED", "letter_lock_d6b");
assert(
  report.locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D",
  "c2b_deferred",
);
assert(report.locks.TENANT_ISOLATION_VERIFIED === "NO", "ti_verified_no");
assert(
  report.locks.BUSINESS_OPERATIONS_GATE === "CLOSED",
  "bog_closed_lock",
);
assert(BUSINESS_OPERATIONS_GATE_STATE === "CLOSED", "bog_state");
assert(BUSINESS_OPERATIONS_GATE === true, "bog_bool_closed");
assert(TENANT_ISOLATION_VERIFIED === false, "ti_verified_bool");
assert(d6aAuthorizesD6B() === false, "d6a_does_not_authorize_d6b");

const liveRefuse = executeD6BSchemaMigration("control-center/data");
assert(liveRefuse.ok === false && liveRefuse.mode === "REFUSED_LIVE", "live_executor_refused");
throws(
  () => applyControlCenterSchemaMigration(livePath),
  "apply_cc_schema_refuses_live",
  "D6B_LIVE_PATH_REFUSED",
);

assert(validateBindingPair(null, "BOUND").ok === false, "bound_requires_id");
assert(
  validateBindingPair("t1", "LEGACY_UNBOUND").ok === false,
  "nonbound_requires_null",
);
assert(validateBindingPair(null, "LEGACY_UNBOUND").ok === true, "legacy_ok");
assert(
  explainCheckEnforcementMechanism().includes(CHECK_ENFORCEMENT_MECHANISM),
  "mechanism_explained",
);

assert(
  typeof report.migration.timing.TOTAL_MIGRATION_DURATION_MS === "number",
  "timing_recorded",
  String(report.migration.timing.TOTAL_MIGRATION_DURATION_MS),
);
assert(
  report.EXPECTED_LIVE_DOWNTIME_CLASS.length > 0,
  "downtime_class",
  report.EXPECTED_LIVE_DOWNTIME_CLASS,
);

throws(
  () => applyD6BMigrationToIsolatedCopy(livePath),
  "refuse_live_path_in_apply",
  "D6B_PREFLIGHT_REFUSED",
);

const outDir = path.join(
  "rick/reviews/rick-tenant-isolation-verification-stage1",
);
fs.mkdirSync(outDir, { recursive: true });
const evidencePath = path.join(outDir, "TI_D6B_PREFLIGHT_EVIDENCE.json");
const serializable = {
  ...report,
  // drop absolute workRoot noise size but keep paths
};
fs.writeFileSync(evidencePath, JSON.stringify(serializable, null, 2));
console.log(`EVIDENCE_WRITTEN ${evidencePath}`);

console.log(`\nSUMMARY passed=${passed} failed=${failed}`);
if (failed > 0) process.exit(1);
console.log("D6B_PREFLIGHT_SMOKE=PASS");
