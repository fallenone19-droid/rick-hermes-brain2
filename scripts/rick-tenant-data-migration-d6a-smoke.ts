#!/usr/bin/env npx tsx
/**
 * TI-D6A smoke — backup / checksum / restore-to-copy / markers (≥28 required cases).
 * NO D6B schema DDL. NO D6C Hermes repartition. NO D6D ledger/recovery.
 * NO D6E historical bind. NO C2B. NO TENANT_ISOLATION_VERIFIED=YES.
 */
import fs from "node:fs";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "@/lib/rick-business-operations-gate";
import {
  D6A_BOUNDARY,
  D6A_MIGRATION_VERSION,
  D6A_SCHEMA_VERSION,
  D6A_MARKER_STATES,
  FORBIDDEN_D6A_MARKER_IMPLICATIONS,
  PARTIAL_STATE_BEHAVIOR,
  RECONCILE_BEHAVIOR,
  RESTORE_POLICY,
  DATA_PROTECTION_POLICY,
  listD6ASurfaces,
  createProtectedBackups,
  validateBackupCompleteness,
  restoreBackupToIsolatedCopy,
  isForbiddenLiveRestoreTarget,
  detectPartialBackup,
  mayAuthorizeDownstreamMutation,
  mayUploadBackupExternally,
  mayPublishBackup,
  mayBroadenBackupAccess,
  hashFileSha256,
  createD6AMarker,
  writeD6AMarker,
  readD6AMarker,
  validateMarkerPayload,
  partialStateTriggersReconcile,
  markerStateAllowsDownstream,
  createD6ASyntheticFixtures,
  destroyD6AFixtures,
  d6aFixtureContainsSecrets,
  fixtureSourceUnchanged,
  getD6ABackupMarkersStatusReadonly,
  executeD6BSchemaMigration,
  executeD6CHermesRepartition,
  executeD6DLedgerMigration,
  executeD6EHistoricalReconcile,
  applyControlCenterSchemaMigration,
  applyHermesLiveRepartition,
  migrateProcessedKeysLive,
  migrateRecoveryStateLive,
  applyHistoricalBindingsLive,
  bindLegacyHistoryToRickLive,
  rewriteAuditProvenanceInD6A,
  rewriteReceiptProvenanceInD6A,
  inferTenantRickInD6A,
  d6aPublicApiCanCallD6B,
  d6aPublicApiCanCallD6C,
  d6aPublicApiCanCallD6D,
  d6aPublicApiCanCallD6E,
  d6aAuthorizes,
  d6aAuthorizesD6B,
  d6aAuthorizesD6C,
  d6aAuthorizesD6D,
  d6aAuthorizesD6E,
  d6aReopensC2B,
  d6aLetterLockStamp,
  d6aSetsTenantIsolationVerified,
  d6aOpensBusinessOperationsGate,
  auditD6AScope,
  d6aInferTenantFromDefaultNamespace,
  type D6AFixtureBundle,
  type BackupManifest,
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
    assert(ok, name, ok ? "" : `got: ${msg}`);
  }
}

function main() {
  const bundle: D6AFixtureBundle = createD6ASyntheticFixtures();

  try {
    // 1 backup source remains unchanged
    const backup1 = createProtectedBackups({
      sourceRoot: bundle.root,
      backupRoot: bundle.backupRoot,
      preserveKnownGood: false,
    });
    assert(backup1.ok === true, "01 backup created");
    assert(
      fixtureSourceUnchanged(bundle),
      "01b backup source remains unchanged",
    );

    // 2 backup checksum matches source
    assert(
      backup1.ok &&
        backup1.manifest.records.every((r) => r.CHECKSUM_MATCH === true),
      "02 backup checksum matches source",
    );

    // 3 missing backup blocks continuation
    const incompleteRoot = path.join(bundle.root, "_incomplete_src");
    fs.mkdirSync(path.join(incompleteRoot, "control-center/data"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(incompleteRoot, "control-center/data/app.db"),
      "partial-only",
    );
    const missing = createProtectedBackups({
      sourceRoot: incompleteRoot,
      backupRoot: path.join(bundle.root, "_incomplete_bak"),
      preserveKnownGood: false,
    });
    assert(
      missing.ok === false && missing.status === "BLOCKED",
      "03 missing backup blocks continuation",
    );

    // 4 partial backup blocks continuation
    const partialDetect = detectPartialBackup({
      ...(backup1.ok ? backup1.manifest : ({} as BackupManifest)),
      complete: false,
      status: "PARTIAL",
    } as BackupManifest);
    assert(
      partialDetect.partial &&
        partialDetect.disposition === "RECONCILE_REQUIRED",
      "04 partial backup blocks continuation",
    );
    assert(
      PARTIAL_STATE_BEHAVIOR.incompleteBackup === "BLOCKED",
      "04b incompleteBackup=BLOCKED",
    );

    // 5 corrupt backup blocks continuation
    if (backup1.ok) {
      const victim = backup1.manifest.records[0].BACKUP_PATH;
      fs.writeFileSync(victim, "CORRUPTED");
      const corruptCheck = validateBackupCompleteness(backup1.manifest);
      assert(
        corruptCheck.ok === false && /corrupt/i.test(corruptCheck.reason),
        "05 corrupt backup blocks continuation",
      );
      // restore good backup for later tests
      fs.rmSync(bundle.backupRoot, { recursive: true, force: true });
    }
    const backup2 = createProtectedBackups({
      sourceRoot: bundle.root,
      backupRoot: bundle.backupRoot,
      preserveKnownGood: false,
    });
    assert(backup2.ok === true, "05b re-backup after corruption cleanup");

    // 6 restore-to-copy reproduces expected structure
    const restore = restoreBackupToIsolatedCopy({
      manifest: backup2.ok ? backup2.manifest : ({} as BackupManifest),
      restoreRoot: bundle.restoreRoot,
    });
    assert(
      restore.RESTORE_TEST_STATUS === "PASS",
      "06 restore-to-copy reproduces expected structure",
      restore.detail,
    );

    // 7 restore validation never targets live source
    assert(
      restore.RESTORE_TARGET_IS_LIVE === "NO",
      "07 restore validation never targets live source",
    );
    assert(
      isForbiddenLiveRestoreTarget(
        path.join(process.cwd(), "control-center/data/restore-bad"),
      ),
      "07b live control-center path forbidden as restore target",
    );
    const liveRestore = restoreBackupToIsolatedCopy({
      manifest: backup2.ok ? backup2.manifest : ({} as BackupManifest),
      restoreRoot: path.join(process.cwd(), "control-center/data"),
    });
    assert(
      liveRestore.RESTORE_TEST_STATUS === "BLOCKED" &&
        liveRestore.RESTORE_TARGET_IS_LIVE === "YES",
      "07c restore into live path blocked",
    );
    assert(
      RESTORE_POLICY.restoreOverLiveSources === "FORBIDDEN",
      "07d policy FORBIDDEN",
    );

    // 8 repeated D6A run is deterministic/idempotent
    const backup3 = createProtectedBackups({
      sourceRoot: bundle.root,
      backupRoot: bundle.backupRoot,
      preserveKnownGood: true,
    });
    assert(
      backup3.ok === true && backup3.status === "BACKUP_VERIFIED",
      "08 repeated D6A run deterministic/idempotent",
    );
    assert(fixtureSourceUnchanged(bundle), "08b source still unchanged");

    // 9 marker same-version write is safe/no-op
    const m1 = createD6AMarker({ state: "BACKUP_VERIFIED" });
    const w1 = writeD6AMarker(bundle.markerPath, m1);
    assert(w1.ok === true, "09 marker write BACKUP_VERIFIED");
    const w2 = writeD6AMarker(bundle.markerPath, m1);
    assert(w2.ok === true && w2.noop === true, "09b same-version write no-op");

    // 10 marker version mismatch fails closed
    fs.writeFileSync(
      path.join(bundle.root, "_bad_version.json"),
      JSON.stringify({
        schema: D6A_SCHEMA_VERSION,
        migrationVersion: "wrong-version",
        state: "BACKUP_VERIFIED",
        impliesSchemaMigrated: false,
        impliesHermesRepartitioned: false,
        impliesLedgerMigrated: false,
        impliesHistoricalReconciled: false,
        impliesTenantIsolationVerified: false,
      }),
    );
    const mismatch = validateMarkerPayload(
      JSON.parse(
        fs.readFileSync(path.join(bundle.root, "_bad_version.json"), "utf8"),
      ),
    );
    assert(
      mismatch.ok === false && /version mismatch/i.test(mismatch.reason),
      "10 marker version mismatch fails closed",
    );
    assert(
      RECONCILE_BEHAVIOR.onVersionMismatch === "FAIL_CLOSED",
      "10b FAIL_CLOSED policy",
    );

    // 11 unknown marker state fails closed
    const unknownState = validateMarkerPayload({
      schema: D6A_SCHEMA_VERSION,
      migrationVersion: D6A_MIGRATION_VERSION,
      state: "SCHEMA_MIGRATED",
      impliesSchemaMigrated: false,
      impliesHermesRepartitioned: false,
      impliesLedgerMigrated: false,
      impliesHistoricalReconciled: false,
      impliesTenantIsolationVerified: false,
    });
    assert(
      unknownState.ok === false,
      "11 unknown/forbidden marker state fails closed",
    );

    // 12 partial-state marker triggers reconcile
    assert(
      partialStateTriggersReconcile("PARTIAL"),
      "12 partial-state marker triggers reconcile",
    );
    assert(
      partialStateTriggersReconcile("RECONCILE_REQUIRED"),
      "12b RECONCILE_REQUIRED triggers reconcile",
    );
    const partialMarker = createD6AMarker({ state: "PARTIAL" });
    const pw = writeD6AMarker(
      path.join(bundle.root, "_migration/partial.json"),
      partialMarker,
    );
    assert(pw.ok === true, "12c PARTIAL marker writable");

    // 13–16 D6A cannot authorize D6B–E; D6B copy executor is separate from D6A
    const d6bLiveRefuse = executeD6BSchemaMigration("control-center/data");
    assert(
      d6bLiveRefuse.ok === false && d6bLiveRefuse.mode === "REFUSED_LIVE",
      "13 D6B live path refused (post-merge gate)",
    );
    throws(
      () => executeD6CHermesRepartition("x"),
      "14 D6A cannot call D6C executor",
      "BLOCKED_BY_TI_D6C",
    );
    throws(
      () => executeD6DLedgerMigration("x"),
      "15 D6A cannot call D6D executor",
      "BLOCKED_BY_TI_D6D",
    );
    throws(
      () => executeD6EHistoricalReconcile("x"),
      "16 D6A cannot call D6E executor",
      "BLOCKED_BY_TI_D6E",
    );
    assert(d6aPublicApiCanCallD6B() === false, "13b canCallD6B=false");
    assert(d6aPublicApiCanCallD6C() === false, "14b canCallD6C=false");
    assert(d6aPublicApiCanCallD6D() === false, "15b canCallD6D=false");
    assert(d6aPublicApiCanCallD6E() === false, "16b canCallD6E=false");

    // 17 live app.db schema DDL still refused via apply helper
    throws(
      () => applyControlCenterSchemaMigration(path.resolve("control-center/data/app.db")),
      "17 live app.db schema DDL refused",
      "D6B_LIVE_PATH_REFUSED",
    );
    assert(
      D6A_BOUNDARY.REAL_APP_DB_SCHEMA_MUTATION === "NO",
      "17b REAL_APP_DB_SCHEMA_MUTATION=NO",
    );

    // 18 no live Hermes repartition
    throws(
      () => applyHermesLiveRepartition("x"),
      "18 no live Hermes repartition",
      "BLOCKED_BY_TI_D6C",
    );
    assert(
      D6A_BOUNDARY.REAL_HERMES_REPARTITION === "NO",
      "18b REAL_HERMES_REPARTITION=NO",
    );

    // 19 no ledger rewrite
    throws(
      () => migrateProcessedKeysLive("x"),
      "19 no ledger rewrite",
      "BLOCKED_BY_TI_D6D",
    );
    assert(
      D6A_BOUNDARY.REAL_LEDGER_MIGRATION === "NO",
      "19b REAL_LEDGER_MIGRATION=NO",
    );

    // 20 no recovery migration
    throws(
      () => migrateRecoveryStateLive("x"),
      "20 no recovery migration",
      "BLOCKED_BY_TI_D6D",
    );
    assert(
      D6A_BOUNDARY.REAL_RECOVERY_MIGRATION === "NO",
      "20b REAL_RECOVERY_MIGRATION=NO",
    );

    // 21 no historical binding
    throws(
      () => applyHistoricalBindingsLive("x"),
      "21 no historical binding",
      "BLOCKED_BY_TI_D6E",
    );
    throws(
      () => bindLegacyHistoryToRickLive({}),
      "21b no bind legacy to rick",
      "BLOCKED_BY_TI_D6E",
    );
    assert(
      D6A_BOUNDARY.REAL_HISTORICAL_BACKFILL === "NO",
      "21c REAL_HISTORICAL_BACKFILL=NO",
    );

    // 22 no tenantId="rick" inference
    assert(
      d6aInferTenantFromDefaultNamespace("rick").allowed === false,
      '22 no tenantId="rick" inference',
    );
    throws(
      () => inferTenantRickInD6A({}),
      "22b inferTenantRick denied",
      "BLOCKED_BY_TI_D6",
    );

    // 23 no audit/receipt provenance rewrite
    throws(
      () => rewriteAuditProvenanceInD6A("x"),
      "23 no audit provenance rewrite",
      "BLOCKED_BY_TI_D6",
    );
    throws(
      () => rewriteReceiptProvenanceInD6A("x"),
      "23b no receipt provenance rewrite",
      "BLOCKED_BY_TI_D6",
    );

    // 24 TENANT_ISOLATION_VERIFIED remains NO
    assert(
      TENANT_ISOLATION_VERIFIED === false ||
        String(TENANT_ISOLATION_VERIFIED) === "NO" ||
        d6aLetterLockStamp().TENANT_ISOLATION_VERIFIED === "NO",
      "24 TENANT_ISOLATION_VERIFIED remains NO",
    );
    assert(
      d6aSetsTenantIsolationVerified() === false,
      "24b cannot set TI verified",
    );
    assert(
      D6A_BOUNDARY.TENANT_ISOLATION_VERIFIED_FROM_D6A === "NO",
      "24c boundary NO",
    );

    // 25 BOG remains CLOSED
    assert(
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
        BUSINESS_OPERATIONS_GATE === true,
      "25 BOG remains CLOSED",
    );
    assert(
      d6aOpensBusinessOperationsGate() === false,
      "25b cannot open BOG",
    );
    assert(
      d6aLetterLockStamp().BUSINESS_OPERATIONS_GATE === "CLOSED",
      "25c lock CLOSED",
    );

    // 26 TI-C2B remains blocked
    assert(
      d6aLetterLockStamp().TI_C2B_DURABLE_PROPAGATION ===
        "DEFERRED_BLOCKED_BY_TI_D",
      "26 TI-C2B remains blocked",
    );
    assert(d6aReopensC2B() === false, "26b d6aReopensC2B=false");

    // 27 access permissions are not widened
    assert(mayBroadenBackupAccess() === false, "27 access not widened");
    assert(
      DATA_PROTECTION_POLICY.broadenAccess === "FORBIDDEN",
      "27b broadenAccess FORBIDDEN",
    );
    assert(
      DATA_PROTECTION_POLICY.permissionsNoBroaderThanSource === true,
      "27c permissionsNoBroaderThanSource",
    );

    // 28 no external backup upload
    assert(mayUploadBackupExternally() === false, "28 no external upload");
    assert(mayPublishBackup() === false, "28b no publish");
    assert(
      DATA_PROTECTION_POLICY.uploadExternally === "FORBIDDEN",
      "28c upload FORBIDDEN",
    );

    // Extra walls / model checks
    assert(
      restore.SOURCE_MUTATED_BY_RESTORE_TEST === "NO",
      "29 SOURCE_MUTATED_BY_RESTORE_TEST=NO",
    );
    assert(
      mayAuthorizeDownstreamMutation(
        backup2.ok ? backup2.manifest : null,
      ) === false,
      "30 downstream mutation not authorized by D6A",
    );
    assert(
      markerStateAllowsDownstream("READY_FOR_NEXT_SEGMENT") === false,
      "30b READY_FOR_NEXT_SEGMENT does not authorize D6B–E",
    );
    assert(
      d6aAuthorizesD6B() === false &&
        d6aAuthorizesD6C() === false &&
        d6aAuthorizesD6D() === false &&
        d6aAuthorizesD6E() === false,
      "31 D6A does not authorize D6B–E",
    );
    assert(d6aAuthorizes("TI-D6A") === true, "32 d6aAuthorizes TI-D6A");
    assert(
      !["TI-D6B", "TI-D6C", "TI-D6D", "TI-D6E"].some((p) =>
        d6aAuthorizes(p),
      ),
      "32b D6B–E phase strings not authorized",
    );

    const locks = d6aLetterLockStamp();
    assert(locks.TI_D6A_BACKUP_MARKERS === "APPROVED", "33 TI_D6A APPROVED");
    assert(
      locks.TI_D6_MIGRATION_EXECUTION === "NOT_AUTHORIZED",
      "33b full D6 execution NOT_AUTHORIZED",
    );
    assert(locks.TI_D6B_CC_SCHEMA === "APPROVED", "33c D6B APPROVED schema-only");
    assert(
      locks.TI_D6C_HERMES_REPARTITION === "NOT_AUTHORIZED" ||
        locks.TI_D6C_HERMES_REPARTITION === "APPROVED",
      "33d D6C locked or APPROVED (post live)",
    );
    assert(
      locks.TI_D6D_LEDGER_RECOVERY === "NOT_AUTHORIZED" ||
        locks.TI_D6D_LEDGER_RECOVERY === "APPROVED",
      "33e D6D locked or APPROVED (post live)",
    );
    assert(
      locks.TI_D6E_HISTORICAL_RECONCILE === "NOT_AUTHORIZED" ||
        locks.TI_D6E_HISTORICAL_RECONCILE === "APPROVED",
      "33f D6E locked or APPROVED (post live)",
    );
    assert(locks.TI_D1_IMPLEMENTATION_RESULT === "PASS", "34 D1 PASS preserved");
    assert(
      locks.TI_D5_HISTORICAL_RECONCILIATION === "APPROVED",
      "34b D5 APPROVED preserved",
    );

    assert(
      D6A_MARKER_STATES.includes("BACKUP_VERIFIED"),
      "35 marker model includes BACKUP_VERIFIED",
    );
    assert(
      FORBIDDEN_D6A_MARKER_IMPLICATIONS.includes("SCHEMA_MIGRATED"),
      "35b SCHEMA_MIGRATED forbidden",
    );
    assert(
      D6A_MIGRATION_VERSION === "d6a-backup-markers-v1",
      "36 MARKER_VERSION d6a-backup-markers-v1",
    );
    assert(listD6ASurfaces().length >= 7, "37 backup surfaces inventoried");
    assert(d6aFixtureContainsSecrets(bundle) === false, "38 no secrets in fixtures");

    const status = getD6ABackupMarkersStatusReadonly();
    assert(status.phase === "TI-D6A", "39 readonly facade phase TI-D6A");
    assert(
      status.tenantIsolationVerified === "NO",
      "39b facade TI verified NO",
    );

    const scope = auditD6AScope();
    assert(scope.ok, "40 auditD6AScope ok", scope.failures.join(";"));
    assert(scope.D6A_ONLY_BOUNDARY === "PASS", "40b D6A_ONLY_BOUNDARY");
    assert(scope.D6B_BOUNDARY === "PASS", "40c D6B_BOUNDARY");
    assert(scope.C2B_BOUNDARY === "PASS", "40d C2B_BOUNDARY");

    // Source unchanged after restore test
    assert(
      fixtureSourceUnchanged(bundle),
      "41 source unchanged after full D6A flow",
    );

    // READY_FOR_NEXT_SEGMENT marker may be written without implying completion of B–E
    const ready = createD6AMarker({ state: "READY_FOR_NEXT_SEGMENT" });
    assert(
      ready.impliesSchemaMigrated === false &&
        ready.impliesHermesRepartitioned === false &&
        ready.impliesLedgerMigrated === false &&
        ready.impliesHistoricalReconciled === false &&
        ready.impliesTenantIsolationVerified === false,
      "42 READY_FOR_NEXT_SEGMENT does not imply later segments",
    );
    const readBack = readD6AMarker(bundle.markerPath);
    assert(readBack.ok === true, "43 read marker ok");

    // Record field presence on backup records
    if (backup2.ok) {
      const r = backup2.manifest.records[0];
      assert(
        typeof r.SOURCE_PATH === "string" &&
          typeof r.BACKUP_PATH === "string" &&
          typeof r.SOURCE_SIZE === "number" &&
          typeof r.BACKUP_SIZE === "number" &&
          typeof r.SOURCE_CHECKSUM === "string" &&
          typeof r.BACKUP_CHECKSUM === "string" &&
          typeof r.CHECKSUM_MATCH === "boolean" &&
          typeof r.BACKUP_TIMESTAMP === "string" &&
          typeof r.BACKUP_VERSION === "string" &&
          typeof r.ACCESS_CLASS === "string",
        "44 backup record fields complete",
      );
      assert(
        r.SOURCE_CHECKSUM === hashFileSha256(r.SOURCE_PATH),
        "44b live source checksum still matches record",
      );
    }

    assert(
      D6A_BOUNDARY.CLAIMS_OVERALL_TI_D6_PASS === false,
      "45 does not claim overall TI-D6 PASS",
    );
    assert(D6A_BOUNDARY.AUTO_MERGE === false, "46 AUTO_MERGE=false");
  } finally {
    destroyD6AFixtures(bundle);
  }

  console.log(`\nSMOKE_SUMMARY passed=${passed} failed=${failed}`);
  if (failed > 0) {
    console.log('"SMOKE": "FAIL"');
    process.exit(1);
  }
  console.log('"SMOKE": "PASS"');
  console.log("SMOKE: PASS");
}

main();
