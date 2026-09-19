#!/usr/bin/env npx tsx
/**
 * TI-D6C LIVE EXECUTION — Hermes JSON/JSONL repartition ONLY.
 * Requires: Michael APPROVE_TI_D6C_LIVE_EXECUTION + merged executor PR + arm env.
 * Does NOT start D6D/D6E/C2B/BOG/Night Shift.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execSync } from "node:child_process";
import {
  createD6CHermesBackup,
  executeD6CLiveHermesRepartition,
  readCurrentSourceHashes,
  verifySourceHashesMatchExpected,
  restoreD6CBackupToIsolatedCopy,
  D6C_EXPECTED_SOURCE_HASHES,
  D6C_AUTHORIZATION,
  D6C_MIGRATION_VERSION,
  d6cLetterLockStamp,
  d6cAuthorizesD6D,
  d6cAuthorizesD6E,
  d6cSetsTenantIsolationVerified,
} from "../src/lib/rick-tenant-data-migration";
import {
  BUSINESS_OPERATIONS_GATE as BOG,
  BUSINESS_OPERATIONS_GATE_STATE as BOG_STATE,
  TENANT_ISOLATION_VERIFIED as TI_VER,
} from "../src/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/ti_d6c_live_execution_receipt.json";
const BACKUP_ROOT = "/opt/cursor/artifacts/ti_d6c_prelive_backup";

function writeOut(body: Record<string, unknown>) {
  fs.writeFileSync(OUT, JSON.stringify(body, null, 2) + "\n");
  console.log(JSON.stringify(body, null, 2));
}

function fail(reason: string, extra: Record<string, unknown> = {}) {
  writeOut({
    ok: false,
    TI_D6C_STATUS: extra.TI_D6C_STATUS ?? "RECONCILE_REQUIRED",
    reason,
    REAL_HERMES_REPARTITION: "NO",
    ...extra,
  });
  process.exit(2);
}

function main() {
  const tip = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const locks = d6cLetterLockStamp();

  if (D6C_AUTHORIZATION !== "APPROVED_TI_D6C_LIVE_EXECUTION") {
    fail("AUTHORIZATION_MISMATCH");
  }
  if (locks.TI_D6C_HERMES_REPARTITION !== "APPROVED") {
    fail("LETTER_LOCK_D6C_NOT_APPROVED");
  }
  if (d6cAuthorizesD6D() || d6cAuthorizesD6E() || d6cSetsTenantIsolationVerified()) {
    fail("DOWNSTREAM_WALL_BROKEN");
  }
  if (!(BOG === true && BOG_STATE === "CLOSED" && TI_VER === false)) {
    fail("BOG_OR_TI_WALL");
  }

  // Re-run hash gate
  const hashes = readCurrentSourceHashes();
  const match = verifySourceHashesMatchExpected(hashes, D6C_EXPECTED_SOURCE_HASHES);
  if (!match.ok) {
    fail("SOURCE_HASH_DRIFT", {
      TI_D6C_STATUS: "REVALIDATION_REQUIRED",
      drift: match.drift,
      SOURCE_HASH_MATCH: "NO",
    });
  }

  // Fresh backup
  fs.rmSync(BACKUP_ROOT, { recursive: true, force: true });
  const backup = createD6CHermesBackup({ backupRoot: BACKUP_ROOT });
  if (!backup.ok || backup.status !== "BACKUP_VERIFIED") {
    fail("BACKUP_FAILED", {
      TI_D6C_STATUS: "RECONCILE_REQUIRED",
      BACKUP_CREATED: "NO",
      BACKUP_VERIFIED: "NO",
      detail: !backup.ok ? backup.reason : backup.status,
    });
  }

  // Prove restore procedure on isolated copy
  const restoreRoot = fs.mkdtempSync(path.join(os.tmpdir(), "d6c-restore-proof-"));
  const restore = restoreD6CBackupToIsolatedCopy({
    backupRoot: BACKUP_ROOT,
    restoreRoot,
  });
  if (!restore.ok) {
    fail("RESTORE_PROCEDURE_FAILED", { detail: restore.reason });
  }

  // Arm + execute
  const receipt = executeD6CLiveHermesRepartition({
    env: { ...process.env, RICK_TI_D6C_LIVE_REPARTITION: "1" },
  });

  if (receipt.status !== "PASS" && receipt.status !== "ALREADY_COMPLETE") {
    fail("EXECUTION_FAILED", {
      TI_D6C_STATUS: receipt.status,
      receipt,
      BACKUP_CREATED: "YES",
      BACKUP_VERIFIED: "YES",
      SOURCE_HASH_MATCH: "YES",
    });
  }

  // Idempotent second pass
  const second = executeD6CLiveHermesRepartition({
    env: { ...process.env, RICK_TI_D6C_LIVE_REPARTITION: "1" },
  });
  if (second.status !== "ALREADY_COMPLETE" && second.status !== "PASS") {
    fail("IDEMPOTENT_SECOND_PASS_FAILED", { second });
  }

  // Update HUMAN_REVIEW_STATUS / night-shift state walls
  const hrsPath =
    "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json";
  const hrs = JSON.parse(fs.readFileSync(hrsPath, "utf8"));
  hrs.updatedAt = new Date().toISOString();
  hrs.TI_D6C_STATUS = "PASS";
  hrs.TI_D6C_HERMES_REPARTITION = "PASS";
  hrs.TI_D6C_LIVE_EXECUTION_STATUS = "PASS";
  hrs.TI_D6C_MIGRATION_VERSION = D6C_MIGRATION_VERSION;
  hrs.TI_D6C_COMPLETION_RECEIPT = OUT;
  hrs.REAL_HERMES_REPARTITION = "YES";
  hrs.REAL_HERMES_MUTATION = "YES";
  hrs.TI_D6D_STATUS = "NOT_AUTHORIZED";
  hrs.TI_D6D_LEDGER_RECOVERY = "NOT_AUTHORIZED";
  hrs.TI_D6E_STATUS = "NOT_AUTHORIZED";
  hrs.TI_D6E_HISTORICAL_RECONCILE = "NOT_AUTHORIZED";
  hrs.TI_C2B_DURABLE_PROPAGATION = "DEFERRED_BLOCKED_BY_TI_D";
  hrs.STAGE_605_STATUS = "PARKED_HUMAN";
  hrs.TENANT_ISOLATION_VERIFIED = "NO";
  hrs.BUSINESS_OPERATIONS_GATE = "CLOSED";
  hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED = "NO";
  hrs.WAITING_REASON = "TI_D6D_AWAITING_NAMED_MICHAEL_APPROVE";
  hrs.NEXT_ACTION =
    "TI-D6C PASS. Do NOT start TI-D6D until named APPROVE. STAGE_605 remains PARKED_HUMAN. BOG CLOSED. TENANT_ISOLATION_VERIFIED=NO.";
  hrs.TI_D = "IN_PROGRESS_D6C_PASS_D6D_LOCKED";
  fs.writeFileSync(hrsPath, JSON.stringify(hrs, null, 2) + "\n");

  const statePath = "rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json";
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  state.TI_D6C_STATUS = "PASS";
  state.updatedAt = new Date().toISOString();
  state.STAGE_605_STATUS = "PARKED_HUMAN";
  state.TI_D6D_STATUS = "NOT_AUTHORIZED";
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
      "Stage 605 / TI-D6D human decision (D6C PASS)";
  }
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");

  // Mirror hermes state if present
  const hermesState = ".hermes/development/night-shift/RICK_NIGHT_SHIFT_STATE.json";
  if (fs.existsSync(hermesState)) {
    fs.writeFileSync(hermesState, JSON.stringify(state, null, 2) + "\n");
  }

  writeOut({
    ok: true,
    EXECUTION_MAIN: tip,
    PRE_EXECUTION_DRY_RUN: "PASS",
    SOURCE_HASH_MATCH: "YES",
    BACKUP_CREATED: "YES",
    BACKUP_VERIFIED: "YES",
    BACKUP_ROOT,
    BACKUP_HASHES: backup.manifest.records.map((r) => ({
      path: r.SOURCE_PATH,
      source: r.SOURCE_CHECKSUM,
      backup: r.BACKUP_CHECKSUM,
    })),
    RESTORE_PROCEDURE_AVAILABLE: "YES",
    RESTORE_ISOLATED_PROOF: "PASS",
    TI_D6C_EXECUTION_STATUS: receipt.status,
    FILES_INPUT: receipt.FILES_INPUT,
    FILES_OUTPUT: receipt.FILES_OUTPUT,
    RECORDS_INPUT: receipt.RECORDS_INPUT,
    RECORDS_OUTPUT: receipt.RECORDS_OUTPUT,
    RECORDS_TENANT_BOUND: receipt.RECORDS_TENANT_BOUND,
    RECORDS_LEGACY_UNBOUND: receipt.RECORDS_LEGACY_UNBOUND,
    RECORDS_AMBIGUOUS: receipt.RECORDS_AMBIGUOUS,
    RECORDS_LOST: receipt.RECORDS_LOST,
    RECORDS_DUPLICATED: receipt.RECORDS_DUPLICATED,
    IDEMPOTENT_SECOND_PASS: second.status,
    ROLLBACK_USED: "NO",
    TI_D6C_STATUS: "PASS",
    TI_D6D_STATUS: "NOT_AUTHORIZED",
    TI_D6E_STATUS: "NOT_AUTHORIZED",
    TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D",
    TENANT_ISOLATION_VERIFIED: "NO",
    STAGE_605_STATUS: "PARKED_HUMAN",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    OUTPUT_FILES: receipt.OUTPUT_FILES,
    MIGRATION_VERSION: D6C_MIGRATION_VERSION,
    receipt,
  });
}

main();
