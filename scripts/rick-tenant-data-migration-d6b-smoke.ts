#!/usr/bin/env npx tsx
/**
 * TI-D6B smoke — APPROVED_SCHEMA_MIGRATION_ONLY on fixtures/copies.
 * NEVER mutates live control-center/data/app.db in this suite.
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
  D6B_AUTHORIZATION,
  applyControlCenterSchemaMigration,
  auditD6BScope,
  createIsolatedLiveDbCopy,
  d6aAuthorizesD6B,
  d6bAuthorizesD6C,
  d6bAuthorizesD6D,
  d6bAuthorizesD6E,
  d6bLetterLockStamp,
  d6bReopensC2B,
  executeD6BLiveSchemaMigrationAfterMerge,
  executeD6BSchemaMigration,
  getD6BSchemaMigrationStatusReadonly,
  hashFileSha256,
  precheckLiveD6BSafety,
  runD6BFixtureMigrationSuite,
  validateBindingPair,
  validateMigratedCopy,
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

const livePath = path.resolve("control-center/data/app.db");
const liveBefore = hashFileSha256(livePath);

const locks = d6bLetterLockStamp();
assert(locks.TI_D6B_CC_SCHEMA === "APPROVED", "d6b_approved");
assert(D6B_AUTHORIZATION === "APPROVED_SCHEMA_MIGRATION_ONLY", "auth_scope");
assert(
  CHECK_ENFORCEMENT_MECHANISM === "APPLICATION_VALIDATION_PLUS_SCHEMA_GATE",
  "check_mechanism",
);
assert(
  locks.TI_D6C_HERMES_REPARTITION === "NOT_AUTHORIZED" ||
    locks.TI_D6C_HERMES_REPARTITION === "APPROVED",
  "d6c_locked_or_approved",
);
assert(
  locks.TI_D6D_LEDGER_RECOVERY === "NOT_AUTHORIZED" ||
    locks.TI_D6D_LEDGER_RECOVERY === "APPROVED",
  "d6d_locked_or_approved",
);
assert(
  locks.TI_D6E_HISTORICAL_RECONCILE === "NOT_AUTHORIZED" ||
    locks.TI_D6E_HISTORICAL_RECONCILE === "APPROVED",
  "d6e_locked_or_approved",
);
assert(
  locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D",
  "c2b_deferred",
);
assert(locks.TENANT_ISOLATION_VERIFIED === "NO", "ti_no");
assert(BUSINESS_OPERATIONS_GATE_STATE === "CLOSED", "bog_closed");
assert(BUSINESS_OPERATIONS_GATE === true, "bog_bool");
assert(TENANT_ISOLATION_VERIFIED === false, "ti_bool");
assert(d6aAuthorizesD6B() === false, "d6a_alone_no_d6b");
assert(d6bAuthorizesD6C() === false, "no_d6c");
assert(d6bAuthorizesD6D() === false, "no_d6d");
assert(d6bAuthorizesD6E() === false, "no_d6e");
assert(d6bReopensC2B() === false, "no_c2b");

const status = getD6BSchemaMigrationStatusReadonly();
assert(status.realAppDbSchemaMutationThisPr === "NO", "no_live_mutation_flag");
assert(status.claimsOverallTiD6Pass === false, "no_overall_d6_pass");

const audit = auditD6BScope();
assert(audit.ok, "audit_d6b", audit.failures.join(";"));

// Copy migrate
const copy = createIsolatedLiveDbCopy();
assert(copy.COPY_CREATED_SUCCESSFULLY, "copy_ok");
const applied = applyControlCenterSchemaMigration(copy.COPY_DB_PATH);
assert(applied.ok, "apply_copy", applied.detail);
const validation = validateMigratedCopy(copy.COPY_DB_PATH);
assert(validation.TENANT_COLUMNS_PRESENT === "PASS", "cols");
assert(validation.INDEXES_PRESENT === "PASS", "indexes");
assert(validation.NO_SILENT_RICK_BIND === "PASS", "no_rick");
assert(validation.SCHEMA_VERSION_3_PRESENT === "PASS", "v3");
assert(validation.BINDING_PAIR_INVARIANTS === "PASS", "pairs");

const copy2 = createIsolatedLiveDbCopy();
const suite2 = runD6BFixtureMigrationSuite(copy2.COPY_DB_PATH);
assert(suite2.ok, "fixture_suite", suite2.detail);

const execLiveRoot = executeD6BSchemaMigration("control-center/data");
assert(execLiveRoot.ok === false, "refuse_live_root");
assert(execLiveRoot.mode === "REFUSED_LIVE", "mode_refused_live");

const pre = precheckLiveD6BSafety();
assert(pre.ok === false, "precheck_blocked_without_env");

delete process.env.RICK_TI_D6B_LIVE_DDL;
const liveExec = executeD6BLiveSchemaMigrationAfterMerge();
assert(liveExec.ok === false, "live_exec_blocked");
assert(liveExec.LIVE_APP_DB_SCHEMA_MUTATION === "NO", "live_not_mutated_by_exec");

assert(validateBindingPair(null, "BOUND").ok === false, "bound_null_fail");
assert(validateBindingPair("x", "LEGACY_UNBOUND").ok === false, "legacy_id_fail");
assert(validateBindingPair(null, "LEGACY_UNBOUND").ok === true, "legacy_ok");
assert(validateBindingPair("t1", "BOUND").ok === true, "bound_ok");

assert(hashFileSha256(livePath) === liveBefore, "live_sha_unchanged");
assert(!fs.existsSync(livePath + "-wal") || fs.statSync(livePath + "-wal").size === 0, "no_wal_growth");

console.log(`\nSUMMARY passed=${passed} failed=${failed}`);
if (failed > 0) process.exit(1);
console.log("D6B_SMOKE=PASS");
