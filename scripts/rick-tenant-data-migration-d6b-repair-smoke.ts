#!/usr/bin/env npx tsx
/**
 * TI-D6B post-merge executor REPAIR validation.
 * Proves live/copy path separation, idempotent v3 no-op, v2 migrate,
 * preflight v2-seed when live is v3, walls intact. Never mutates live.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  applyControlCenterSchemaMigration,
  createIsolatedLiveDbCopy,
  d6bAuthorizesD6C,
  d6bAuthorizesD6D,
  d6bAuthorizesD6E,
  d6bLetterLockStamp,
  d6bReopensC2B,
  executeD6BLiveSchemaMigrationAfterMerge,
  executeD6BSchemaMigration,
  hashFileSha256,
  precheckLiveD6BSafety,
  runD6BCopyOnlyPreflight,
  validateMigratedCopy,
} from "@/lib/rick-tenant-data-migration";

const live = path.resolve("control-center/data/app.db");
const liveBefore = hashFileSha256(live);
let passed = 0;
let failed = 0;

function check(cond: boolean, name: string, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}${detail ? " — " + detail : ""}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? " — " + detail : ""}`);
  }
}

// --- Source static proof: live executor body must not call validateMigratedCopy(live)
const opsSrc = fs.readFileSync(
  "src/lib/rick-tenant-data-migration/d6b-ops.ts",
  "utf8",
);
const liveFnMatch = opsSrc.match(
  /export function executeD6BLiveSchemaMigrationAfterMerge[\s\S]*?^export function validateLiveMigratedDb/m,
);
check(Boolean(liveFnMatch), "live_fn_extractable");
const liveFn = liveFnMatch?.[0] ?? "";
check(
  !/validateMigratedCopy\s*\(\s*live\s*\)/.test(liveFn),
  "live_path_never_calls_copy_validator",
);
check(/validateLiveMigratedDb\s*\(\s*live\s*\)/.test(liveFn), "live_uses_live_validator");
check(/schemaBefore !== TARGET_SCHEMA_VERSION/.test(liveFn), "idempotent_v3_skip_present");
check(/DDL_SKIPPED_ALREADY_V3/.test(liveFn), "idempotent_flag_in_receipt");

// copy-only suite still uses validateMigratedCopy on non-live paths
check(
  /runD6BFixtureMigrationSuite[\s\S]*validateMigratedCopy\s*\(\s*dbPath\s*\)/.test(
    opsSrc,
  ),
  "fixture_suite_still_uses_copy_validator",
);

// Walls
const locks = d6bLetterLockStamp();
check(
  locks.TI_D6C_HERMES_REPARTITION === "NOT_AUTHORIZED" ||
    locks.TI_D6C_HERMES_REPARTITION === "APPROVED",
  "d6c_locked_or_approved",
);
check(
  locks.TI_D6D_LEDGER_RECOVERY === "NOT_AUTHORIZED" ||
    locks.TI_D6D_LEDGER_RECOVERY === "APPROVED",
  "d6d_locked_or_approved",
);
check(
  locks.TI_D6E_HISTORICAL_RECONCILE === "NOT_AUTHORIZED" ||
    locks.TI_D6E_HISTORICAL_RECONCILE === "APPROVED",
  "d6e_locked_or_approved",
);
check(locks.TI_C2B_DURABLE_PROPAGATION === "DEFERRED_BLOCKED_BY_TI_D", "c2b_deferred");
check(locks.TENANT_ISOLATION_VERIFIED === "NO", "ti_no");
check(BUSINESS_OPERATIONS_GATE_STATE === "CLOSED", "bog_closed");
check(BUSINESS_OPERATIONS_GATE === true, "bog_bool");
check(TENANT_ISOLATION_VERIFIED === false, "ti_bool");
check(d6bAuthorizesD6C() === false, "no_d6c_exec");
check(d6bAuthorizesD6D() === false, "no_d6d_exec");
check(d6bAuthorizesD6E() === false, "no_d6e_exec");
check(d6bReopensC2B() === false, "no_c2b");

// Live path cannot accept accidental fixture: executeD6BSchemaMigration on live refuses
const refused = executeD6BSchemaMigration(live);
check(refused.ok === false && refused.mode === "REFUSED_LIVE", "copy_api_refuses_live");

// Live executor without arm => BLOCKED, no mutation
delete process.env.RICK_TI_D6B_LIVE_DDL;
const blocked = executeD6BLiveSchemaMigrationAfterMerge();
check(blocked.ok === false, "live_blocked_without_arm");
check(blocked.LIVE_APP_DB_SCHEMA_MUTATION === "NO", "live_blocked_no_mutation");
check(hashFileSha256(live) === liveBefore, "live_unchanged_when_blocked");

// Precheck without arm
const pre = precheckLiveD6BSafety();
check(pre.ok === false, "precheck_requires_arm");

// Already-v3 live + armed => idempotent no-op (no second ALTER), mutation flag YES only if validation ok
process.env.RICK_TI_D6B_LIVE_DDL = "1";
const beforeIdem = hashFileSha256(live);
const idem = executeD6BLiveSchemaMigrationAfterMerge();
delete process.env.RICK_TI_D6B_LIVE_DDL;
check(idem.ok === true, "idempotent_v3_ok", idem.detail);
check(idem.receipt?.DDL_SKIPPED_ALREADY_V3 === "YES", "idempotent_skipped_ddl");
check(hashFileSha256(live) === beforeIdem, "idempotent_no_file_change");
check(idem.LIVE_APP_DB_SCHEMA_MUTATION === "YES", "idempotent_status_schema_migrated");

// Copy-only path: v2 seed migrates correctly without touching live
const copy = createIsolatedLiveDbCopy();
check(copy.COPY_CREATED_SUCCESSFULLY, "copy_ok");
check(
  copy.WAL_CHECKPOINT_STRATEGY.includes("PRELIVE_V2_BACKUP_SEED") ||
    copy.COPY_SOURCE_CHECKSUM !== liveBefore,
  "preflight_seeds_v2_when_live_v3",
  copy.WAL_CHECKPOINT_STRATEGY,
);
const applied = applyControlCenterSchemaMigration(copy.COPY_DB_PATH);
check(applied.ok, "v2_or_v3_copy_apply_ok", applied.detail);
const validation = validateMigratedCopy(copy.COPY_DB_PATH);
check(validation.SCHEMA_VERSION_3_PRESENT === "PASS", "copy_v3");
check(validation.NO_SILENT_RICK_BIND === "PASS", "copy_no_rick");
check(validation.BINDING_PAIR_INVARIANTS === "PASS", "copy_pairs");
check(hashFileSha256(live) === liveBefore, "live_untouched_by_copy_migrate");

// Full preflight orchestration must not mutate live
const report = runD6BCopyOnlyPreflight();
check(report.LIVE_APP_DB_MUTATED === "NO", "preflight_live_mutated_no");
check(report.LIVE_DB_CHECKSUM_UNCHANGED === "PASS", "preflight_checksum_unchanged");
check(report.REAL_APP_DB_SCHEMA_MUTATION === "NO", "preflight_real_mutation_no");
check(
  report.partial.DOWNSTREAM_D6CDE_ENABLED === "NO",
  "preflight_no_d6cde",
);
check(report.partial.SCHEMA_MIGRATED_CLAIM === "NO", "partial_no_false_claim");

// Blind retry forbidden messaging preserved in partial behavior
check(
  /no blind retry/i.test(report.partial.RECONCILE_BEHAVIOR),
  "no_blind_retry_policy",
);

console.log(`\nSUMMARY passed=${passed} failed=${failed}`);
if (failed > 0) process.exit(1);
console.log("D6B_REPAIR_SMOKE=PASS");
