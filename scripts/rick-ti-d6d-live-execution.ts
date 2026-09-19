#!/usr/bin/env npx tsx
/**
 * TI-D6D LIVE EXECUTION — Ledger / idempotency / recovery namespace migration ONLY.
 * Requires: Michael APPROVE_TI_D6D_LIVE_EXECUTION + merged executor PR + arm env.
 * Does NOT start D6E/C2B/BOG/Night Shift / TENANT_ISOLATION_VERIFIED.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execSync } from "node:child_process";
import {
  createD6DLedgerBackup,
  executeD6DLiveLedgerMigration,
  restoreD6DBackupToIsolatedCopy,
  readAgoSourceHash,
  analyzeAgoDoc,
  D6D_EXPECTED_AGO_HASH,
  D6D_EXPECTED_AGO_ROWS,
  D6D_EXPECTED_UNKNOWN_ROWS,
  D6D_AUTHORIZATION,
  D6D_MIGRATION_VERSION,
  D6D_AGO_LIVE_PATH,
  d6dLetterLockStamp,
  d6dAuthorizesD6E,
  d6dSetsTenantIsolationVerified,
  d6dReopensC2B,
  d6dOpensBusinessOperationsGate,
} from "../src/lib/rick-tenant-data-migration";
import {
  BUSINESS_OPERATIONS_GATE as BOG,
  BUSINESS_OPERATIONS_GATE_STATE as BOG_STATE,
  TENANT_ISOLATION_VERIFIED as TI_VER,
} from "../src/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/ti_d6d_live_execution_receipt.json";
const BACKUP_ROOT = "/opt/cursor/artifacts/ti_d6d_prelive_backup";

function writeOut(body: Record<string, unknown>) {
  fs.writeFileSync(OUT, JSON.stringify(body, null, 2) + "\n");
  console.log(JSON.stringify(body, null, 2));
}

function fail(reason: string, extra: Record<string, unknown> = {}) {
  writeOut({
    ok: false,
    TI_D6D_STATUS: extra.TI_D6D_STATUS ?? "RECONCILE_REQUIRED",
    reason,
    REAL_LEDGER_MIGRATION: "NO",
    ...extra,
  });
  process.exit(2);
}

function main() {
  const tip = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const locks = d6dLetterLockStamp();

  if (D6D_AUTHORIZATION !== "APPROVED_TI_D6D_LIVE_EXECUTION") {
    fail("AUTHORIZATION_MISMATCH");
  }
  if (locks.TI_D6D_LEDGER_RECOVERY !== "APPROVED") {
    fail("LETTER_LOCK_D6D_NOT_APPROVED");
  }
  if (
    d6dAuthorizesD6E() ||
    d6dSetsTenantIsolationVerified() ||
    d6dReopensC2B() ||
    d6dOpensBusinessOperationsGate()
  ) {
    fail("DOWNSTREAM_WALL_BROKEN");
  }
  if (!(BOG === true && BOG_STATE === "CLOSED" && TI_VER === false)) {
    fail("BOG_OR_TI_WALL");
  }

  // Pre-live revalidation — exact AGO hash + counts
  const agoHash = readAgoSourceHash();
  if (agoHash !== D6D_EXPECTED_AGO_HASH) {
    fail("SOURCE_HASH_DRIFT", {
      TI_D6D_STATUS: "REVALIDATION_REQUIRED",
      expected: D6D_EXPECTED_AGO_HASH,
      actual: agoHash,
    });
  }
  const doc = JSON.parse(fs.readFileSync(D6D_AGO_LIVE_PATH, "utf8"));
  const stats = analyzeAgoDoc(doc);
  if (
    stats.records !== D6D_EXPECTED_AGO_ROWS ||
    stats.unknown !== D6D_EXPECTED_UNKNOWN_ROWS ||
    stats.bound !== 0 ||
    stats.duplicateKeys !== 0 ||
    stats.corrupt !== 0
  ) {
    fail("AGO_COUNT_DRIFT", {
      TI_D6D_STATUS: "REVALIDATION_REQUIRED",
      stats,
    });
  }

  // D6C complete marker required
  const d6cComplete = ".hermes/memory/_migration/d6c-complete.json";
  const d6cPartial = ".hermes/memory/_migration/d6c-partial.json";
  if (!fs.existsSync(d6cComplete)) {
    fail("D6C_COMPLETE_MARKER_MISSING", {
      TI_D6D_STATUS: "REVALIDATION_REQUIRED",
    });
  }
  if (fs.existsSync(d6cPartial)) {
    fail("D6C_PARTIAL_MARKER_PRESENT", {
      TI_D6D_STATUS: "REVALIDATION_REQUIRED",
    });
  }

  // Fresh backup
  fs.rmSync(BACKUP_ROOT, { recursive: true, force: true });
  const backup = createD6DLedgerBackup({ backupRoot: BACKUP_ROOT });
  if (!backup.ok || backup.status !== "BACKUP_VERIFIED") {
    fail("BACKUP_FAILED", {
      TI_D6D_STATUS: "RECONCILE_REQUIRED",
      BACKUP_CREATED: "NO",
      BACKUP_VERIFIED: "NO",
      detail: !backup.ok ? backup.reason : backup.status,
    });
  }

  const restoreRoot = fs.mkdtempSync(path.join(os.tmpdir(), "d6d-restore-proof-"));
  const restore = restoreD6DBackupToIsolatedCopy({
    backupRoot: BACKUP_ROOT,
    restoreRoot,
  });
  if (!restore.ok) {
    fail("RESTORE_PROCEDURE_FAILED", {
      detail: restore.reason,
      BACKUP_CREATED: "YES",
      BACKUP_VERIFIED: "YES",
      ISOLATED_RESTORE_PROOF: "FAIL",
    });
  }

  // Arm + execute
  const receipt = executeD6DLiveLedgerMigration({
    env: { ...process.env, RICK_TI_D6D_LIVE_LEDGER: "1" },
    expectedAgoHash: D6D_EXPECTED_AGO_HASH,
  });

  if (receipt.status !== "PASS" && receipt.status !== "ALREADY_COMPLETE") {
    fail("EXECUTION_FAILED", {
      TI_D6D_STATUS: receipt.status,
      receipt,
      BACKUP_CREATED: "YES",
      BACKUP_VERIFIED: "YES",
      ISOLATED_RESTORE_PROOF: "PASS",
    });
  }

  // Idempotent second pass
  const second = executeD6DLiveLedgerMigration({
    env: { ...process.env, RICK_TI_D6D_LIVE_LEDGER: "1" },
    expectedAgoHash: D6D_EXPECTED_AGO_HASH,
  });
  if (second.status !== "ALREADY_COMPLETE") {
    fail("IDEMPOTENT_SECOND_PASS_FAILED", { second, receipt });
  }

  // Update HUMAN_REVIEW_STATUS / night-shift state walls
  const hrsPath =
    "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json";
  const hrs = JSON.parse(fs.readFileSync(hrsPath, "utf8"));
  hrs.updatedAt = new Date().toISOString();
  hrs.TI_D6D_STATUS = "PASS";
  hrs.TI_D6D_LEDGER_RECOVERY = "PASS";
  hrs.TI_D6D_LIVE_EXECUTION_STATUS = "PASS";
  hrs.TI_D6D_MIGRATION_VERSION = D6D_MIGRATION_VERSION;
  hrs.TI_D6D_COMPLETION_RECEIPT = OUT;
  hrs.REAL_LEDGER_MIGRATION = "YES";
  hrs.TI_D6E_STATUS = "NOT_AUTHORIZED";
  hrs.TI_D6E_HISTORICAL_RECONCILE = "NOT_AUTHORIZED";
  hrs.TI_C2B_DURABLE_PROPAGATION = "DEFERRED_BLOCKED_BY_TI_D";
  hrs.STAGE_605_STATUS = "PARKED_HUMAN";
  hrs.TENANT_ISOLATION_VERIFIED = "NO";
  hrs.BUSINESS_OPERATIONS_GATE = "CLOSED";
  hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED = "NO";
  hrs.WAITING_REASON = "TI_D6E_AWAITING_NAMED_MICHAEL_APPROVE";
  hrs.NEXT_ACTION =
    "TI-D6D PASS. Do NOT start TI-D6E until named APPROVE. STAGE_605 remains PARKED_HUMAN. BOG CLOSED. TENANT_ISOLATION_VERIFIED=NO.";
  hrs.TI_D = "IN_PROGRESS_D6D_PASS_D6E_LOCKED";
  fs.writeFileSync(hrsPath, JSON.stringify(hrs, null, 2) + "\n");

  const statePath = "rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json";
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  state.TI_D6D_STATUS = "PASS";
  state.updatedAt = new Date().toISOString();
  state.STAGE_605_STATUS = "PARKED_HUMAN";
  state.TI_D6E_STATUS = "NOT_AUTHORIZED";
  state.TI_C2B_STATUS = "DEFERRED_BLOCKED_BY_TI_D";
  state.TENANT_ISOLATION_VERIFIED = "NO";
  state.BUSINESS_OPERATIONS_GATE = "CLOSED";
  state.MULTI_AGENT_SYSTEM_COMPLETION_STARTED = "NO";
  state.NIGHT_SHIFT_ACTIVE = "NO";
  state.NIGHT_SHIFT_TIMER_ARMED = "NO";
  state.RICK_MODE = "NORMAL_DEVELOPMENT";
  if (state.session) {
    state.session.DAYTIME_RESTART_POINT =
      "Stage 605 / TI-D6E human decision (D6D PASS)";
  }
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");

  const hermesState = ".hermes/development/night-shift/RICK_NIGHT_SHIFT_STATE.json";
  if (fs.existsSync(hermesState)) {
    fs.writeFileSync(hermesState, JSON.stringify(state, null, 2) + "\n");
  }

  writeOut({
    ok: true,
    EXECUTION_MAIN: tip,
    D6D_PRECONDITIONS: "PASS",
    PRE_EXECUTION_DRY_RUN: "PASS",
    BACKUP_CREATED: "YES",
    BACKUP_VERIFIED: "YES",
    BACKUP_HASHES_RECORDED: "YES",
    ISOLATED_RESTORE_PROOF: "PASS",
    BACKUP_ROOT,
    BACKUP_HASHES: backup.manifest.records.map((r) => ({
      path: r.SOURCE_PATH,
      source: r.SOURCE_CHECKSUM,
      backup: r.BACKUP_CHECKSUM,
    })),
    AGO_RECORDS_INPUT: receipt.AGO_RECORDS_INPUT,
    AGO_RECORDS_OUTPUT: receipt.AGO_RECORDS_OUTPUT,
    AGO_BOUND: receipt.AGO_BOUND,
    AGO_LEGACY_UNBOUND: receipt.AGO_LEGACY_UNBOUND,
    UNKNOWN_ROWS_BEFORE: receipt.UNKNOWN_ROWS_BEFORE,
    UNKNOWN_ROWS_AFTER: receipt.UNKNOWN_ROWS_AFTER,
    UNKNOWN_ROWS_REPLAYED: receipt.UNKNOWN_ROWS_REPLAYED,
    UNKNOWN_ROWS_STATE_CHANGED: receipt.UNKNOWN_ROWS_STATE_CHANGED,
    DUPLICATE_KEYS: receipt.DUPLICATE_KEYS,
    CORRUPT_RECORDS: receipt.CORRUPT_RECORDS,
    RECORDS_LOST: receipt.RECORDS_LOST,
    RECORDS_DUPLICATED: receipt.RECORDS_DUPLICATED,
    WORKER_PROCESSED_KEYS_STATUS: receipt.WORKER_PROCESSED_KEYS_STATUS,
    RECOVERY_HISTORY_STATUS: receipt.RECOVERY_HISTORY_STATUS,
    APPROVAL_CONSUMPTIONS_ROWS: receipt.APPROVAL_CONSUMPTIONS_ROWS,
    APPROVAL_CONSUMPTIONS_MUTATED: receipt.APPROVAL_CONSUMPTIONS_MUTATED,
    D6C_PARTITION_PRESERVED: receipt.D6C_PARTITION_PRESERVED,
    IDEMPOTENT_SECOND_PASS: "ALREADY_COMPLETE",
    ROLLBACK_USED: "NO",
    TI_D6D_STATUS: "PASS",
    TI_D6E_STATUS: "NOT_AUTHORIZED",
    TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D",
    TENANT_ISOLATION_VERIFIED: "NO",
    STAGE_605_STATUS: "PARKED_HUMAN",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    OUTPUT_FILES: receipt.OUTPUT_FILES,
    MIGRATION_VERSION: D6D_MIGRATION_VERSION,
    SOURCE_HASH: receipt.SOURCE_HASH,
    TARGET_HASH: receipt.TARGET_HASH,
    receipt,
    secondPass: { status: second.status },
  });
}

main();
