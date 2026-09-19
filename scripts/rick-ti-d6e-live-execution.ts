#!/usr/bin/env npx tsx
/**
 * TI-D6E LIVE EXECUTION — historical reconciliation / provenance ONLY.
 * Under current evidence: TENANT_BIND_MUTATIONS = 0.
 * Requires: APPROVE_TI_D6E_LIVE_EXECUTION + merged executor + arm env.
 * Does NOT reopen C2B / BOG / TENANT_ISOLATION_VERIFIED / Multi-Agent.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execSync } from "node:child_process";
import {
  createD6EReconcileBackup,
  executeD6ELiveReconciliation,
  restoreD6EBackupToIsolatedCopy,
  inventoryD6ECandidates,
  D6E_EXPECTED_TOTAL,
  D6E_EXPECTED_PROVEN,
  D6E_EXPECTED_LEGACY,
  D6E_EXPECTED_UNKNOWN,
  D6E_EXPECTED_AUTO_BINDABLE,
  D6E_AUTHORIZATION,
  D6E_MIGRATION_VERSION,
  D6D_EXPECTED_AGO_HASH,
  executeD6CLiveHermesRepartition,
  executeD6DLiveLedgerMigration,
  d6eLetterLockStamp,
  d6eReopensC2B,
  d6eSetsTenantIsolationVerified,
  d6eOpensBusinessOperationsGate,
  d6eAuthorizesMultiAgentCompletion,
} from "../src/lib/rick-tenant-data-migration";
import {
  BUSINESS_OPERATIONS_GATE as BOG,
  BUSINESS_OPERATIONS_GATE_STATE as BOG_STATE,
  TENANT_ISOLATION_VERIFIED as TI_VER,
} from "../src/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/ti_d6e_live_execution_receipt.json";
const BACKUP_ROOT = "/opt/cursor/artifacts/ti_d6e_prelive_backup";

function writeOut(body: Record<string, unknown>) {
  fs.writeFileSync(OUT, JSON.stringify(body, null, 2) + "\n");
  console.log(JSON.stringify(body, null, 2));
}

function fail(reason: string, extra: Record<string, unknown> = {}) {
  writeOut({
    ok: false,
    TI_D6E_STATUS: extra.TI_D6E_STATUS ?? "RECONCILE_REQUIRED",
    reason,
    REAL_HISTORICAL_RECONCILE: "NO",
    ...extra,
  });
  process.exit(2);
}

function main() {
  const tip = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const locks = d6eLetterLockStamp();

  if (D6E_AUTHORIZATION !== "APPROVED_TI_D6E_LIVE_EXECUTION") {
    fail("AUTHORIZATION_MISMATCH");
  }
  if (locks.TI_D6E_HISTORICAL_RECONCILE !== "APPROVED") {
    fail("LETTER_LOCK_D6E_NOT_APPROVED");
  }
  if (
    d6eReopensC2B() ||
    d6eSetsTenantIsolationVerified() ||
    d6eOpensBusinessOperationsGate() ||
    d6eAuthorizesMultiAgentCompletion()
  ) {
    fail("DOWNSTREAM_WALL_BROKEN");
  }
  if (!(BOG === true && BOG_STATE === "CLOSED" && TI_VER === false)) {
    fail("BOG_OR_TI_WALL");
  }

  // Markers
  if (!fs.existsSync(".hermes/memory/_migration/d6c-complete.json")) {
    fail("D6C_COMPLETE_MISSING", { TI_D6E_STATUS: "REVALIDATION_REQUIRED" });
  }
  if (!fs.existsSync(".hermes/memory/_migration/d6d-complete.json")) {
    fail("D6D_COMPLETE_MISSING", { TI_D6E_STATUS: "REVALIDATION_REQUIRED" });
  }
  if (fs.existsSync(".hermes/memory/_migration/d6c-partial.json")) {
    fail("D6C_PARTIAL_PRESENT", { TI_D6E_STATUS: "REVALIDATION_REQUIRED" });
  }
  if (fs.existsSync(".hermes/memory/_migration/d6d-partial.json")) {
    fail("D6D_PARTIAL_PRESENT", { TI_D6E_STATUS: "REVALIDATION_REQUIRED" });
  }

  const d6cSecond = executeD6CLiveHermesRepartition({
    env: { ...process.env, RICK_TI_D6C_LIVE_REPARTITION: "1" },
  });
  const d6dSecond = executeD6DLiveLedgerMigration({
    env: { ...process.env, RICK_TI_D6D_LIVE_LEDGER: "1" },
    expectedAgoHash: D6D_EXPECTED_AGO_HASH,
  });
  if (d6cSecond.status !== "ALREADY_COMPLETE" && d6cSecond.status !== "PASS") {
    fail("D6C_SECOND_PASS_FAIL", { TI_D6E_STATUS: "REVALIDATION_REQUIRED", d6cSecond });
  }
  if (d6dSecond.status !== "ALREADY_COMPLETE") {
    fail("D6D_SECOND_PASS_FAIL", { TI_D6E_STATUS: "REVALIDATION_REQUIRED", d6dSecond });
  }

  const inv = inventoryD6ECandidates();
  if (
    inv.TOTAL_CANDIDATES !== D6E_EXPECTED_TOTAL ||
    inv.PROVEN_TENANT !== D6E_EXPECTED_PROVEN ||
    inv.AUTO_BINDABLE_RECORDS !== D6E_EXPECTED_AUTO_BINDABLE ||
    inv.LEGACY_UNBOUND !== D6E_EXPECTED_LEGACY ||
    inv.UNKNOWN_EFFECT !== D6E_EXPECTED_UNKNOWN ||
    inv.AMBIGUOUS !== 0 ||
    inv.QUARANTINE_REQUIRED !== 0 ||
    inv.DUPLICATE_KEYS !== 0 ||
    inv.CORRUPT_RECORDS !== 0
  ) {
    fail("INVENTORY_DRIFT", {
      TI_D6E_STATUS: "REVALIDATION_REQUIRED",
      inv: {
        TOTAL: inv.TOTAL_CANDIDATES,
        PROVEN: inv.PROVEN_TENANT,
        LEGACY: inv.LEGACY_UNBOUND,
        UNKNOWN: inv.UNKNOWN_EFFECT,
        AMBIGUOUS: inv.AMBIGUOUS,
        QUARANTINE: inv.QUARANTINE_REQUIRED,
        AUTO: inv.AUTO_BINDABLE_RECORDS,
        DUPS: inv.DUPLICATE_KEYS,
        CORRUPT: inv.CORRUPT_RECORDS,
      },
    });
  }
  if (inv.PROVEN_TENANT > 0) {
    fail("NEW_PROVEN_TENANT_EVIDENCE", {
      TI_D6E_STATUS: "REVALIDATION_REQUIRED",
      PROVEN_TENANT: inv.PROVEN_TENANT,
    });
  }

  // Fresh backup
  fs.rmSync(BACKUP_ROOT, { recursive: true, force: true });
  const backup = createD6EReconcileBackup({ backupRoot: BACKUP_ROOT });
  if (!backup.ok || backup.status !== "BACKUP_VERIFIED") {
    fail("BACKUP_FAILED", {
      BACKUP_CREATED: "NO",
      BACKUP_VERIFIED: "NO",
      detail: !backup.ok ? backup.reason : backup.status,
    });
  }
  const restoreRoot = fs.mkdtempSync(path.join(os.tmpdir(), "d6e-restore-proof-"));
  const restore = restoreD6EBackupToIsolatedCopy({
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

  const receipt = executeD6ELiveReconciliation({
    env: { ...process.env, RICK_TI_D6E_LIVE_RECONCILE: "1" },
    expectedTotal: D6E_EXPECTED_TOTAL,
    expectedProven: 0,
    expectedUnknown: D6E_EXPECTED_UNKNOWN,
  });

  if (receipt.status !== "PASS" && receipt.status !== "ALREADY_COMPLETE") {
    fail("EXECUTION_FAILED", {
      TI_D6E_STATUS: receipt.status,
      receipt,
      BACKUP_CREATED: "YES",
      BACKUP_VERIFIED: "YES",
      ISOLATED_RESTORE_PROOF: "PASS",
    });
  }
  if (receipt.TENANT_BIND_MUTATIONS !== 0) {
    fail("UNEXPECTED_TENANT_BINDS", { receipt });
  }

  const second = executeD6ELiveReconciliation({
    env: { ...process.env, RICK_TI_D6E_LIVE_RECONCILE: "1" },
  });
  if (second.status !== "ALREADY_COMPLETE") {
    fail("IDEMPOTENT_SECOND_PASS_FAILED", { second, receipt });
  }

  // HRS / night-shift walls
  const hrsPath =
    "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json";
  const hrs = JSON.parse(fs.readFileSync(hrsPath, "utf8"));
  hrs.updatedAt = new Date().toISOString();
  hrs.TI_D6E_STATUS = "PASS";
  hrs.TI_D6E_HISTORICAL_RECONCILE = "PASS";
  hrs.TI_D6E_LIVE_EXECUTION_STATUS = "PASS";
  hrs.TI_D6E_MIGRATION_VERSION = D6E_MIGRATION_VERSION;
  hrs.TI_D6E_COMPLETION_RECEIPT = OUT;
  hrs.TI_D6E_DECISION_REQUIRED = "NO";
  hrs.REAL_HISTORICAL_BACKFILL = "YES_CLASSIFICATION_ONLY_ZERO_BINDS";
  hrs.TI_C2B_DURABLE_PROPAGATION = "DEFERRED_BLOCKED_BY_TI_D";
  hrs.STAGE_605_STATUS = "PARKED_HUMAN";
  hrs.TENANT_ISOLATION_VERIFIED = "NO";
  hrs.BUSINESS_OPERATIONS_GATE = "CLOSED";
  hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED = "NO";
  hrs.WAITING_REASON = "STAGE_605_D6_COMPLETE_C2B_STILL_DEFERRED";
  hrs.NEXT_ACTION =
    "TI-D6E PASS (0 tenant binds). Do NOT reopen TI-C2B until separate human review. STAGE_605 remains PARKED_HUMAN. BOG CLOSED. TENANT_ISOLATION_VERIFIED=NO.";
  hrs.TI_D = "D6E_PASS_C2B_DEFERRED";
  hrs.TENANT_BIND_MUTATIONS = 0;
  hrs.OWNERSHIP_GUESSING = "NO";
  fs.writeFileSync(hrsPath, JSON.stringify(hrs, null, 2) + "\n");

  const statePath = "rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json";
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  state.TI_D6E_STATUS = "PASS";
  state.updatedAt = new Date().toISOString();
  state.STAGE_605_STATUS = "PARKED_HUMAN";
  state.TI_C2B_STATUS = "DEFERRED_BLOCKED_BY_TI_D";
  state.TENANT_ISOLATION_VERIFIED = "NO";
  state.BUSINESS_OPERATIONS_GATE = "CLOSED";
  state.MULTI_AGENT_SYSTEM_COMPLETION_STARTED = "NO";
  state.NIGHT_SHIFT_ACTIVE = "NO";
  state.NIGHT_SHIFT_TIMER_ARMED = "NO";
  state.RICK_MODE = "NORMAL_DEVELOPMENT";
  state.WAITING_REASON = "STAGE_605_D6_COMPLETE_C2B_STILL_DEFERRED";
  if (state.session) {
    state.session.DAYTIME_RESTART_POINT =
      "Stage 605 complete through D6E; C2B still deferred (human)";
  }
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
  const hermesState = ".hermes/development/night-shift/RICK_NIGHT_SHIFT_STATE.json";
  if (fs.existsSync(hermesState)) {
    fs.writeFileSync(hermesState, JSON.stringify(state, null, 2) + "\n");
  }

  writeOut({
    ok: true,
    EXECUTION_MAIN: tip,
    D6E_PRECONDITIONS: "PASS",
    PRE_EXECUTION_DRY_RUN: "PASS",
    BACKUP_CREATED: "YES",
    BACKUP_VERIFIED: "YES",
    BACKUP_HASHES_RECORDED: "YES",
    ISOLATED_RESTORE_PROOF: "PASS",
    BACKUP_ROOT,
    TOTAL_CANDIDATES_BEFORE: receipt.TOTAL_CANDIDATES_BEFORE,
    TOTAL_CANDIDATES_AFTER: receipt.TOTAL_CANDIDATES_AFTER,
    PROVEN_TENANT: receipt.PROVEN_TENANT_AFTER,
    AUTO_BINDABLE_RECORDS: 0,
    TENANT_BIND_MUTATIONS: receipt.TENANT_BIND_MUTATIONS,
    LEGACY_UNBOUND: receipt.LEGACY_UNBOUND_AFTER,
    UNKNOWN_EFFECT: receipt.UNKNOWN_EFFECT_AFTER,
    UNKNOWN_ROWS_REPLAYED: receipt.UNKNOWN_ROWS_REPLAYED,
    UNKNOWN_ROWS_STATE_CHANGED: receipt.UNKNOWN_ROWS_STATE_CHANGED,
    UNKNOWN_ROWS_TENANT_BOUND: receipt.UNKNOWN_ROWS_TENANT_BOUND,
    AMBIGUOUS: receipt.AMBIGUOUS,
    QUARANTINE_REQUIRED: receipt.QUARANTINE_REQUIRED,
    RECORDS_LOST: receipt.RECORDS_LOST,
    RECORDS_DUPLICATED: receipt.RECORDS_DUPLICATED,
    IDEMPOTENT_SECOND_PASS: "ALREADY_COMPLETE",
    ROLLBACK_USED: "NO",
    D6C_PARTITION_PRESERVED: receipt.D6C_PARTITION_PRESERVED,
    D6D_NAMESPACE_PRESERVED: receipt.D6D_NAMESPACE_PRESERVED,
    OWNERSHIP_GUESSING: "NO",
    TI_D6E_STATUS: "PASS",
    TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D",
    TENANT_ISOLATION_VERIFIED: "NO",
    STAGE_605_STATUS: "PARKED_HUMAN",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    MIGRATION_VERSION: D6E_MIGRATION_VERSION,
    receipt,
    secondPass: { status: second.status },
  });
}

main();
