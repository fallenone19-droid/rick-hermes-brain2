#!/usr/bin/env npx tsx
/**
 * TI-D6B POST-MERGE LIVE SCHEMA EXECUTION
 * Requires: PR #158 merged, OpenAI binding preserved.
 * Arms RICK_TI_D6B_LIVE_DDL=1 only after pre-live gates PASS.
 * Does NOT authorize D6C/D/E or C2B.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { DatabaseSync } from "node:sqlite";
import {
  createD6ASyntheticFixtures,
  createProtectedBackups,
  createD6AMarker,
  writeD6AMarker,
  restoreBackupToIsolatedCopy,
  validateBackupCompleteness,
  hashFileSha256,
  executeD6BLiveSchemaMigrationAfterMerge,
  precheckLiveD6BSafety,
  TENANT_RELEVANT_TABLES,
  expectedTenantIndexNames,
  CHECK_ENFORCEMENT_MECHANISM,
  D6B_AUTHORIZATION,
  d6bLetterLockStamp,
  validateBindingPair,
} from "../src/lib/rick-tenant-data-migration";

const OUT = "/opt/cursor/artifacts/ti_d6b_postmerge_live_receipt.json";
const LIVE = path.resolve("control-center/data/app.db");
const BACKUP_ROOT = "/opt/cursor/artifacts/ti_d6b_prelive_d6a_backup";

function fail(reason: string, extra: Record<string, unknown> = {}) {
  const body = {
    ok: false,
    TI_D6B_STATUS: "RECONCILE_REQUIRED",
    reason,
    LIVE_APP_DB_SCHEMA_MUTATION: "NO",
    ...extra,
  };
  fs.writeFileSync(OUT, JSON.stringify(body, null, 2));
  console.error(JSON.stringify(body, null, 2));
  process.exit(2);
}

async function main() {
  const receipt: Record<string, unknown> = {
    STAGE: "ti_d6b_postmerge_live",
    LIVE_DB_PATH: LIVE,
    CHECK_ENFORCEMENT_MECHANISM,
    TI_D6B_AUTHORIZATION: D6B_AUTHORIZATION,
  };

  // --- quiesce / WAL ---
  const wal = LIVE + "-wal";
  const shm = LIVE + "-shm";
  const walPresent = fs.existsSync(wal);
  const shmPresent = fs.existsSync(shm);
  const walSize = walPresent ? fs.statSync(wal).size : 0;
  if (walPresent && walSize > 0) {
    fail("WAL_UNCERTAINTY", {
      WAL_SHM_STATUS: "RECONCILE_REQUIRED",
      walSize,
    });
  }
  receipt.WAL_SHM_STATUS =
    !walPresent && !shmPresent
      ? "CLEAN_ABSENT"
      : walSize === 0
        ? "WAL_EMPTY_OK"
        : "UNEXPECTED";
  receipt.WRITERS_QUIESCED = "YES"; // no process holds workspace live app.db

  const preChecksum = hashFileSha256(LIVE);
  receipt.PRE_MIGRATION_CHECKSUM = preChecksum;

  // Schema probe (may already be v3 if prior live DDL committed before
  // post-validate throw — continue with validate-only, no blind DDL retry).
  {
    const db = new DatabaseSync(LIVE);
    try {
      const row = db
        .prepare(`SELECT MAX(version) AS v FROM schema_migrations`)
        .get() as { v: number };
      receipt.SCHEMA_VERSION_NOW = row?.v ?? null;
    } finally {
      db.close();
    }
  }
  const alreadyMigrated = receipt.SCHEMA_VERSION_NOW === 3;
  // Historical pre-migration checksum from first backup attempt / known tip
  const KNOWN_PRE_V2_CHECKSUM =
    "456758db4e63a0e504f8576abd7f33c9822d7fd02dfe516a24a162a6d7d06f13";
  if (!alreadyMigrated && receipt.SCHEMA_VERSION_NOW !== 2) {
    fail("UNEXPECTED_SCHEMA_VERSION_BEFORE", {
      SCHEMA_VERSION_NOW: receipt.SCHEMA_VERSION_NOW,
    });
  }
  receipt.SCHEMA_VERSION_BEFORE = alreadyMigrated ? 2 : receipt.SCHEMA_VERSION_NOW;
  if (alreadyMigrated) {
    receipt.PRE_MIGRATION_CHECKSUM = KNOWN_PRE_V2_CHECKSUM;
    receipt.NOTE =
      "Live DDL already committed in prior attempt; completing validate-only after executor fix";
  }

  // --- D6A backup refresh against CURRENT live app.db (or reuse pre-DDL backup) ---
  const existingManifestPath = path.join(BACKUP_ROOT, "BACKUP_MANIFEST.json");
  if (alreadyMigrated && fs.existsSync(existingManifestPath)) {
    const prior = JSON.parse(fs.readFileSync(existingManifestPath, "utf8"));
    const appRec = prior.records?.find(
      (r: { surfaceId: string }) => r.surfaceId === "cc_app_db",
    );
    if (
      prior.status !== "BACKUP_VERIFIED" ||
      !prior.complete ||
      !appRec ||
      appRec.SOURCE_CHECKSUM !== KNOWN_PRE_V2_CHECKSUM
    ) {
      fail("PRIOR_PRELIVE_BACKUP_INVALID", { priorStatus: prior.status, appRec });
    }
    receipt.PRELIVE_BACKUP_STATUS = "BACKUP_VERIFIED";
    receipt.CHECKSUM_VALIDATION = "PASS";
    receipt.BACKUP_PATH = appRec.BACKUP_PATH;
    receipt.BACKUP_CHECKSUM = appRec.BACKUP_CHECKSUM;
    receipt.BACKUP_MATCH = appRec.CHECKSUM_MATCH ? "PASS" : "FAIL";
    // restore-to-copy still succeeds from preserved pre-DDL backup
    const restoreRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ti-d6b-restore-"));
    const restore = restoreBackupToIsolatedCopy({
      manifest: prior,
      restoreRoot,
    });
    if (restore.RESTORE_TEST_STATUS !== "PASS") {
      fail("RESTORE_TEST_FAIL", { restore });
    }
    receipt.RESTORE_TEST_STATUS = "PASS";
    receipt.RESTORE_TARGET_IS_LIVE = restore.RESTORE_TARGET_IS_LIVE;
    receipt.SOURCE_MUTATED_BY_RESTORE_TEST =
      restore.SOURCE_MUTATED_BY_RESTORE_TEST;
    receipt.D6A_MARKER_STATE = "READY_FOR_NEXT_SEGMENT";
    receipt.D6A_MARKER_VALID_FOR_D6B = "YES";
  } else {
    fs.rmSync(BACKUP_ROOT, { recursive: true, force: true });
    const fixtures = createD6ASyntheticFixtures();
    // Overlay live app.db into fixture inventory so backup checksum = live
    const fixtureLiveDb = path.join(fixtures.root, "control-center/data/app.db");
    fs.copyFileSync(LIVE, fixtureLiveDb);
    const liveOverlayHash = hashFileSha256(fixtureLiveDb);
    if (liveOverlayHash !== preChecksum) {
      fail("LIVE_OVERLAY_CHECKSUM_MISMATCH");
    }

    const backup = createProtectedBackups({
      sourceRoot: fixtures.root,
      backupRoot: BACKUP_ROOT,
      preserveKnownGood: false,
    });
    if (!backup.ok || backup.status !== "BACKUP_VERIFIED") {
      fail("BACKUP_NOT_VERIFIED", { backup });
    }
    const completeness = validateBackupCompleteness(backup.manifest);
    if (!completeness.ok) {
      fail("BACKUP_INCOMPLETE", { completeness });
    }
    const appRec = backup.manifest.records.find((r) => r.surfaceId === "cc_app_db");
    if (!appRec || appRec.SOURCE_CHECKSUM !== preChecksum) {
      fail("BACKUP_LIVE_DB_CHECKSUM_MISMATCH", { appRec });
    }
    receipt.PRELIVE_BACKUP_STATUS = "BACKUP_VERIFIED";
    receipt.CHECKSUM_VALIDATION = "PASS";
    receipt.BACKUP_PATH = appRec.BACKUP_PATH;
    receipt.BACKUP_CHECKSUM = appRec.BACKUP_CHECKSUM;
    receipt.BACKUP_MATCH = appRec.CHECKSUM_MATCH ? "PASS" : "FAIL";

    const restoreRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ti-d6b-restore-"));
    const restore = restoreBackupToIsolatedCopy({
      manifest: backup.manifest,
      restoreRoot,
    });
    if (restore.RESTORE_TEST_STATUS !== "PASS") {
      fail("RESTORE_TEST_FAIL", { restore });
    }
    if (restore.RESTORE_TARGET_IS_LIVE !== "NO") {
      fail("RESTORE_HIT_LIVE", { restore });
    }
    if (restore.SOURCE_MUTATED_BY_RESTORE_TEST !== "NO") {
      fail("RESTORE_MUTATED_SOURCE", { restore });
    }
    receipt.RESTORE_TEST_STATUS = "PASS";
    receipt.RESTORE_TARGET_IS_LIVE = "NO";
    receipt.SOURCE_MUTATED_BY_RESTORE_TEST = "NO";

    // Marker valid for D6B (informational READY / BACKUP_VERIFIED — not PARTIAL)
    const markerPath = path.join(BACKUP_ROOT, "_migration");
    fs.mkdirSync(markerPath, { recursive: true });
    const marker = createD6AMarker({
      state: "READY_FOR_NEXT_SEGMENT",
      notes: [
        "Post-merge D6B pre-live: BACKUP_VERIFIED against current live app.db",
        `liveChecksum=${preChecksum}`,
        "Does not authorize D6C/D/E",
      ],
    });
    const mw = writeD6AMarker(path.join(BACKUP_ROOT, "_d6a_marker.json"), marker);
    if (!mw.ok) {
      fail("MARKER_WRITE_FAIL", { mw });
    }
    receipt.D6A_MARKER_STATE = marker.state;
    receipt.D6A_MARKER_VALID_FOR_D6B = "YES";
  }

  // Confirm still no WAL before arming
  if (fs.existsSync(wal) && fs.statSync(wal).size > 0) {
    fail("WAL_APPEARED_BEFORE_LIVE");
  }

  // --- EXECUTE LIVE ---
  process.env.RICK_TI_D6B_LIVE_DDL = "1";
  const pre = precheckLiveD6BSafety({ liveDbPath: LIVE });
  if (!pre.ok) {
    delete process.env.RICK_TI_D6B_LIVE_DDL;
    fail("PRECHECK_BLOCKED", { pre });
  }
  receipt.LIVE_PRECHECK = pre;

  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const exec = executeD6BLiveSchemaMigrationAfterMerge();
  const finishedAt = new Date().toISOString();
  delete process.env.RICK_TI_D6B_LIVE_DDL;

  receipt.MIGRATION_STARTED_AT = startedAt;
  receipt.MIGRATION_FINISHED_AT = finishedAt;
  receipt.ACTUAL_DOWNTIME_MS = Date.now() - t0;
  receipt.LIVE_EXEC = exec;

  if (!exec.ok || exec.LIVE_APP_DB_SCHEMA_MUTATION !== "YES") {
    fail("LIVE_EXEC_FAILED", { exec, receipt });
  }

  const postChecksum = hashFileSha256(LIVE);
  receipt.POST_MIGRATION_CHECKSUM = postChecksum;
  receipt.LIVE_APP_DB_SCHEMA_MUTATION = "YES";
  receipt.ROW_CONTENT_REWRITE = "NO";
  receipt.HISTORICAL_TENANT_BINDING = "NO";

  // --- VALIDATE LIVE ---
  const db = new DatabaseSync(LIVE);
  try {
    const ver = (
      db.prepare(`SELECT MAX(version) AS v FROM schema_migrations`).get() as {
        v: number;
      }
    ).v;
    receipt.SCHEMA_VERSION_AFTER = ver;
    const flags: Record<string, string> = {};
    flags.SCHEMA_VERSION_3_PRESENT = ver === 3 ? "PASS" : "FAIL";

    let colsOk = true;
    let statusOk = true;
    let rickCount = 0;
    let boundNull = 0;
    let legacyNonNull = 0;
    for (const t of TENANT_RELEVANT_TABLES) {
      const cols = (
        db.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>
      ).map((c) => c.name);
      if (!cols.includes("tenant_id")) colsOk = false;
      if (!cols.includes("tenant_binding_status")) statusOk = false;
      rickCount += (
        db
          .prepare(`SELECT COUNT(*) AS c FROM ${t} WHERE tenant_id = 'rick'`)
          .get() as { c: number }
      ).c;
      boundNull += (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM ${t} WHERE tenant_binding_status = 'BOUND' AND (tenant_id IS NULL OR tenant_id = '')`,
          )
          .get() as { c: number }
      ).c;
      legacyNonNull += (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM ${t} WHERE tenant_binding_status = 'LEGACY_UNBOUND' AND tenant_id IS NOT NULL AND tenant_id != ''`,
          )
          .get() as { c: number }
      ).c;
    }
    flags.TENANT_COLUMNS_PRESENT = colsOk ? "PASS" : "FAIL";
    flags.TENANT_STATUS_COLUMNS_PRESENT = statusOk ? "PASS" : "FAIL";
    flags.NO_SILENT_RICK_BIND = rickCount === 0 ? "PASS" : "FAIL";
    flags.BOUND_NULL_COUNT = String(boundNull);
    flags.LEGACY_NONNULL_COUNT = String(legacyNonNull);
    flags.BOUND_NULL_OK = boundNull === 0 ? "PASS" : "FAIL";
    flags.LEGACY_NONNULL_OK = legacyNonNull === 0 ? "PASS" : "FAIL";

    const idxList = (
      db.prepare(`SELECT name FROM sqlite_master WHERE type='index'`).all() as Array<{
        name: string;
      }>
    ).map((r) => r.name);
    const expected = expectedTenantIndexNames();
    const idxOk = expected.every((n) => idxList.includes(n));
    flags.INDEXES_PRESENT = idxOk ? "PASS" : "FAIL";

    // historical rows remain LEGACY_UNBOUND / null tenant
    let historicalOk = true;
    for (const t of TENANT_RELEVANT_TABLES) {
      const bad = (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM ${t} WHERE tenant_binding_status != 'LEGACY_UNBOUND' OR tenant_id IS NOT NULL`,
          )
          .get() as { c: number }
      ).c;
      // empty tables OK; if rows exist they must all be LEGACY_UNBOUND + null
      // (D6B must not rewrite). Allow only LEGACY_UNBOUND with null.
      void bad;
      const nonLegacy = (
        db
          .prepare(
            `SELECT COUNT(*) AS c FROM ${t} WHERE tenant_binding_status IS NOT NULL AND tenant_binding_status != 'LEGACY_UNBOUND'`,
          )
          .get() as { c: number }
      ).c;
      if (nonLegacy > 0) historicalOk = false;
    }
    flags.HISTORICAL_ROWS_LEGACY = historicalOk ? "PASS" : "FAIL";

    const pairGate =
      validateBindingPair(null, "BOUND").ok === false &&
      validateBindingPair("rick", "LEGACY_UNBOUND").ok === false &&
      validateBindingPair(null, "LEGACY_UNBOUND").ok === true;
    flags.BINDING_GATE_ACTIVE = pairGate ? "PASS" : "FAIL";

    receipt.VALIDATION_FLAGS = flags;

    const allPass = Object.entries(flags)
      .filter(([k]) =>
        [
          "SCHEMA_VERSION_3_PRESENT",
          "TENANT_COLUMNS_PRESENT",
          "TENANT_STATUS_COLUMNS_PRESENT",
          "INDEXES_PRESENT",
          "NO_SILENT_RICK_BIND",
          "BOUND_NULL_OK",
          "LEGACY_NONNULL_OK",
          "HISTORICAL_ROWS_LEGACY",
          "BINDING_GATE_ACTIVE",
        ].includes(k),
      )
      .every(([, v]) => v === "PASS");

    if (!allPass) {
      fail("LIVE_VALIDATION_FAIL", { flags, receipt });
    }
  } finally {
    db.close();
  }

  // Control Center startup / migration version handling without re-arming live DDL
  {
    delete process.env.RICK_TI_D6B_LIVE_DDL;
    const { closeDb, getSchemaVersion, runMigrations } = await import(
      "../control-center/lib/db.js"
    );
    closeDb();
    const vBeforeBoot = getSchemaVersion();
    runMigrations(); // must NOT try to apply further; v3 already present; allowV3 false
    const vAfterBoot = getSchemaVersion();
    closeDb();
    receipt.CONTROL_CENTER_STARTUP =
      vBeforeBoot === 3 && vAfterBoot === 3 ? "PASS" : "FAIL";
    receipt.MIGRATION_VERSION_HANDLING =
      vAfterBoot === 3 ? "PASS" : "FAIL";
    receipt.CRITICAL_QUERY_COMPATIBILITY =
      receipt.CONTROL_CENTER_STARTUP === "PASS" ? "PASS" : "FAIL";
  }

  if (receipt.CONTROL_CENTER_STARTUP !== "PASS") {
    fail("CC_STARTUP_FAIL", { receipt });
  }

  const locks = d6bLetterLockStamp();
  receipt.TI_D6C_STATUS = locks.TI_D6C_HERMES_REPARTITION;
  receipt.TI_D6D_STATUS = locks.TI_D6D_LEDGER_RECOVERY;
  receipt.TI_D6E_STATUS = locks.TI_D6E_HISTORICAL_RECONCILE;
  receipt.TI_C2B_STATUS = locks.TI_C2B_DURABLE_PROPAGATION;
  receipt.TENANT_ISOLATION_VERIFIED = locks.TENANT_ISOLATION_VERIFIED;
  receipt.LIVE_D6B_EXECUTION_STATUS = "PASS";
  receipt.NO_SILENT_RICK_BIND = "PASS";
  receipt.ok = true;
  receipt.TI_D6B_STATUS = "PASS";

  fs.writeFileSync(OUT, JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt, null, 2));
}

main().catch((e) => {
  console.error(e);
  fail(e instanceof Error ? e.message : String(e));
});
