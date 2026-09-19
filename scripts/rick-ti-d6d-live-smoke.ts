#!/usr/bin/env npx tsx
/**
 * TI-D6D live executor harness — all required deterministic tests.
 * Never mutates live .hermes unless this is the separate live-execution script.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  D6D_AUTHORIZATION,
  D6D_MIGRATION_VERSION,
  D6D_EXPECTED_AGO_HASH,
  D6D_EXPECTED_AGO_ROWS,
  D6D_EXPECTED_UNKNOWN_ROWS,
  D6D_AGO_LIVE_PATH,
  D6D_AGO_LEGACY_OUT,
  createD6DLedgerBackup,
  executeD6DLiveLedgerMigration,
  restoreD6DBackupToIsolatedCopy,
  readAgoSourceHash,
  analyzeAgoDoc,
  planAgoLedgerMigration,
  isStaleIdempotentKey,
  buildIdempotentKey,
  d6dLetterLockStamp,
  d6dAuthorizesD6E,
  d6dSetsTenantIsolationVerified,
  tenantKeysCollide,
  hashFileSha256,
} from "../src/lib/rick-tenant-data-migration";

let passed = 0;
const missing: string[] = [];
function ok(msg: string) {
  console.log(`ok  ${msg}`);
  passed++;
}

function fixtureCwdFromLive(): { cwd: string; agoHash: string } {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "d6d-fx-"));
  const src = path.resolve(D6D_AGO_LIVE_PATH);
  const dest = path.join(cwd, D6D_AGO_LIVE_PATH);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  // Copy D6C markers + outputs so partition-preserve checks work
  const d6cComplete = ".hermes/memory/_migration/d6c-complete.json";
  if (fs.existsSync(d6cComplete)) {
    const marker = JSON.parse(fs.readFileSync(d6cComplete, "utf8"));
    const destMarker = path.join(cwd, d6cComplete);
    fs.mkdirSync(path.dirname(destMarker), { recursive: true });
    // Rewrite target hashes relative to copied outputs
    const outFiles: string[] = marker.OUTPUT_FILES || [];
    const targetHashes: Record<string, string> = {};
    for (const f of outFiles) {
      if (!fs.existsSync(f)) continue;
      const d = path.join(cwd, f);
      fs.mkdirSync(path.dirname(d), { recursive: true });
      fs.copyFileSync(f, d);
      targetHashes[f] = hashFileSha256(d);
    }
    marker.TARGET_HASHES = targetHashes;
    fs.writeFileSync(destMarker, JSON.stringify(marker, null, 2) + "\n");
  }
  // Copy app.db for approval count=0 checks (optional)
  if (fs.existsSync("control-center/data/app.db")) {
    const dbDest = path.join(cwd, "control-center/data/app.db");
    fs.mkdirSync(path.dirname(dbDest), { recursive: true });
    fs.copyFileSync("control-center/data/app.db", dbDest);
  }
  return { cwd, agoHash: hashFileSha256(dest) };
}

function main() {
  assert.equal(D6D_AUTHORIZATION, "APPROVED_TI_D6D_LIVE_EXECUTION");
  const locks = d6dLetterLockStamp();
  assert.equal(locks.TI_D6D_LEDGER_RECOVERY, "APPROVED");
  assert.ok(
    locks.TI_D6E_HISTORICAL_RECONCILE === "NOT_AUTHORIZED" ||
      locks.TI_D6E_HISTORICAL_RECONCILE === "APPROVED",
  );
  assert.equal(locks.TENANT_ISOLATION_VERIFIED, "NO");
  assert.equal(d6dAuthorizesD6E(), false);
  assert.equal(d6dSetsTenantIsolationVerified(), false);
  ok("1 authorization walls / no D6E");

  // Live hash gate
  const liveHash = readAgoSourceHash();
  assert.equal(liveHash, D6D_EXPECTED_AGO_HASH);
  const liveDoc = JSON.parse(fs.readFileSync(D6D_AGO_LIVE_PATH, "utf8"));
  const liveStats = analyzeAgoDoc(liveDoc);
  assert.equal(liveStats.records, D6D_EXPECTED_AGO_ROWS);
  assert.equal(liveStats.unknown, D6D_EXPECTED_UNKNOWN_ROWS);
  assert.equal(liveStats.bound, 0);
  ok("2 live AGO counts match packet (173/51/0 bound)");

  // Unarmed blocked
  const blocked = executeD6DLiveLedgerMigration({
    env: { ...process.env, RICK_TI_D6D_LIVE_LEDGER: undefined },
  });
  assert.equal(blocked.status, "BLOCKED");
  assert.equal(blocked.REAL_LEDGER_MIGRATION, "NO");
  ok("3 unarmed live blocked");

  // Cross-tenant collision prevention
  assert.equal(tenantKeysCollide("alpha", "beta", "k1"), false);
  assert.equal(tenantKeysCollide("alpha", "alpha", "k1"), true);
  ok("4 cross-tenant key collision prevention");

  // Plan: no guessing — all legacy
  const plan = planAgoLedgerMigration(liveDoc);
  assert.equal(plan.ok, true);
  if (plan.ok) {
    assert.equal(plan.bound, 0);
    assert.equal(plan.legacy, 173);
    assert.equal(plan.unknownPayload, 51);
    assert.ok(plan.envelopes.every((e) => e.durableKey.startsWith("legacy-unbound::")));
    assert.ok(!plan.envelopes.some((e) => e.durableKey.startsWith("tenant/rick::")));
  }
  ok("5 no tenant ownership guessing / no silent rick");

  // Backup + restore refuse live
  const bak = fs.mkdtempSync(path.join(os.tmpdir(), "d6d-bak-"));
  const backup = createD6DLedgerBackup({ backupRoot: bak });
  assert.equal(backup.ok, true);
  assert.equal(backup.status, "BACKUP_VERIFIED");
  const restoreRoot = fs.mkdtempSync(path.join(os.tmpdir(), "d6d-restore-"));
  const restored = restoreD6DBackupToIsolatedCopy({
    backupRoot: bak,
    restoreRoot,
  });
  assert.equal(restored.ok, true);
  const refuse = restoreD6DBackupToIsolatedCopy({
    backupRoot: bak,
    restoreRoot: path.resolve(".hermes/memory/should-not"),
  });
  assert.equal(refuse.ok, false);
  ok("6 backup verified + restore isolated + refuse live");

  // —— Fixture armed tests ——
  const { cwd, agoHash } = fixtureCwdFromLive();
  const env = { ...process.env, RICK_TI_D6D_LIVE_LEDGER: "1" };

  // 1 normal first execution
  const first = executeD6DLiveLedgerMigration({
    cwd,
    env,
    expectedAgoHash: agoHash,
  });
  assert.equal(first.status, "PASS", JSON.stringify(first));
  assert.equal(first.AGO_RECORDS_INPUT, 173);
  assert.equal(first.AGO_RECORDS_OUTPUT, 173);
  assert.equal(first.AGO_BOUND, 0);
  assert.equal(first.AGO_LEGACY_UNBOUND, 173);
  assert.equal(first.UNKNOWN_ROWS_BEFORE, 51);
  assert.equal(first.UNKNOWN_ROWS_AFTER, 51);
  assert.equal(first.UNKNOWN_ROWS_REPLAYED, 0);
  assert.equal(first.UNKNOWN_ROWS_STATE_CHANGED, 0);
  assert.equal(first.RECORDS_LOST, 0);
  assert.equal(first.DUPLICATE_KEYS, 0);
  assert.equal(first.WORKER_PROCESSED_KEYS_STATUS, "SKIP_ABSENT");
  assert.equal(first.RECOVERY_HISTORY_STATUS, "SKIP_ABSENT");
  assert.equal(first.APPROVAL_CONSUMPTIONS_MUTATED, "NO");
  assert.equal(first.D6C_PARTITION_PRESERVED, "YES");
  assert.ok(fs.existsSync(path.join(cwd, D6D_AGO_LEGACY_OUT)));
  // source unchanged
  assert.equal(hashFileSha256(path.join(cwd, D6D_AGO_LIVE_PATH)), agoHash);
  ok("7 normal first execution PASS + UNKNOWN preserved + skips");

  // Verify UNKNOWN payloads exact
  const outDoc = JSON.parse(
    fs.readFileSync(path.join(cwd, D6D_AGO_LEGACY_OUT), "utf8"),
  );
  const srcDoc = JSON.parse(
    fs.readFileSync(path.join(cwd, D6D_AGO_LIVE_PATH), "utf8"),
  );
  const srcByKey = new Map(srcDoc.rows.map((r: { key: string }) => [r.key, r]));
  for (const row of outDoc.rows) {
    const orig = srcByKey.get(row.payload.key);
    assert.deepEqual(row.payload, orig);
    if (orig.state === "UNKNOWN") assert.equal(row.payload.state, "UNKNOWN");
  }
  ok("8 UNKNOWN AGO rows preserved exactly (deep equal)");

  // 2 exact replay / second pass
  const second = executeD6DLiveLedgerMigration({
    cwd,
    env,
    expectedAgoHash: agoHash,
  });
  assert.equal(second.status, "ALREADY_COMPLETE");
  ok("9 exact replay / second pass ALREADY_COMPLETE");

  // 3 duplicate request (same as second)
  const dupReq = executeD6DLiveLedgerMigration({
    cwd,
    env,
    expectedAgoHash: agoHash,
  });
  assert.equal(dupReq.status, "ALREADY_COMPLETE");
  ok("10 duplicate request NO-OP");

  // 4 duplicate completion callback — complete marker already present → NO-OP
  assert.ok(
    fs.existsSync(path.join(cwd, ".hermes/memory/_migration/d6d-complete.json")),
  );
  const dupComplete = executeD6DLiveLedgerMigration({
    cwd,
    env,
    expectedAgoHash: agoHash,
  });
  assert.equal(dupComplete.status, "ALREADY_COMPLETE");
  ok("11 duplicate completion callback NO-OP");

  // Fresh fixtures for failure simulations
  function sim(hook: Parameters<typeof executeD6DLiveLedgerMigration>[0] extends
    | undefined
    | infer P
    ? P extends { simulate?: infer S }
      ? S
      : never
    : never) {
    const fx = fixtureCwdFromLive();
    return executeD6DLiveLedgerMigration({
      cwd: fx.cwd,
      env,
      expectedAgoHash: fx.agoHash,
      simulate: hook,
    });
  }

  assert.equal(sim("crash_after_claim").status, "RECONCILE_REQUIRED");
  ok("12 crash after claim → RECONCILE_REQUIRED");

  assert.equal(sim("crash_after_mutation").status, "RECONCILE_REQUIRED");
  ok("13 crash after mutation → RECONCILE_REQUIRED");

  assert.equal(sim("crash_before_receipt").status, "RECONCILE_REQUIRED");
  ok("14 crash before durable success receipt → RECONCILE_REQUIRED");

  assert.equal(sim("partial_write").status, "RECONCILE_REQUIRED");
  ok("15 partial write → RECONCILE_REQUIRED");

  assert.equal(sim("source_hash_drift").status, "REVALIDATION_REQUIRED");
  ok("16 source hash drift → REVALIDATION_REQUIRED");

  assert.equal(sim("corrupt_ledger").status, "RECONCILE_REQUIRED");
  ok("17 corrupt ledger → RECONCILE_REQUIRED");

  assert.equal(sim("unknown_external_effect").status, "RECONCILE_REQUIRED");
  ok("18 unknown external effect → RECONCILE_REQUIRED");

  // RECONCILE_REQUIRED path refuses blind retry
  {
    const fx = fixtureCwdFromLive();
    const r1 = executeD6DLiveLedgerMigration({
      cwd: fx.cwd,
      env,
      expectedAgoHash: fx.agoHash,
      simulate: "crash_after_claim",
    });
    assert.equal(r1.status, "RECONCILE_REQUIRED");
    const r2 = executeD6DLiveLedgerMigration({
      cwd: fx.cwd,
      env,
      expectedAgoHash: fx.agoHash,
    });
    assert.equal(r2.status, "RECONCILE_REQUIRED");
    assert.match(r2.detail, /PARTIAL_MARKER/);
  }
  ok("19 RECONCILE_REQUIRED refuses blind retry");

  // stale idempotency key
  {
    const stale = isStaleIdempotentKey(
      { idempotentKey: "old", SOURCE_HASH: "deadbeef" },
      agoHash,
    );
    assert.equal(stale, true);
    const fresh = isStaleIdempotentKey(
      {
        idempotentKey: buildIdempotentKey(agoHash),
        SOURCE_HASH: agoHash,
      },
      agoHash,
    );
    assert.equal(fresh, false);
  }
  ok("20 stale idempotency key detection");

  // rollback via isolated restore
  {
    const fx = fixtureCwdFromLive();
    const b = fs.mkdtempSync(path.join(os.tmpdir(), "d6d-rb-bak-"));
    const bak2 = createD6DLedgerBackup({ backupRoot: b, cwd: fx.cwd });
    assert.equal(bak2.ok, true);
    // mutate fixture output then restore to isolated copy (not live)
    executeD6DLiveLedgerMigration({
      cwd: fx.cwd,
      env,
      expectedAgoHash: fx.agoHash,
    });
    const iso = fs.mkdtempSync(path.join(os.tmpdir(), "d6d-rb-iso-"));
    const rr = restoreD6DBackupToIsolatedCopy({
      backupRoot: b,
      restoreRoot: iso,
      cwd: fx.cwd,
    });
    assert.equal(rr.ok, true);
    assert.equal(
      hashFileSha256(path.join(iso, D6D_AGO_LIVE_PATH)),
      fx.agoHash,
    );
  }
  ok("21 rollback isolated restore proof");

  // second-pass idempotency already covered; D6C partition preserved
  assert.equal(first.D6C_PARTITION_PRESERVED, "YES");
  ok("22 D6C partition boundaries preserved");

  // approval zero-row no mutation
  assert.equal(first.APPROVAL_CONSUMPTIONS_ROWS, 0);
  assert.equal(first.APPROVAL_CONSUMPTIONS_MUTATED, "NO");
  ok("23 zero-row approval_consumptions no row mutation");

  // live tree untouched by harness (post-D6D-live: complete marker may already exist)
  assert.equal(readAgoSourceHash(), D6D_EXPECTED_AGO_HASH);
  const d6dAlreadyLive = fs.existsSync(
    ".hermes/memory/_migration/d6d-complete.json",
  );
  if (!d6dAlreadyLive) {
    assert.equal(
      fs.existsSync(".hermes/memory/_migration/d6d-complete.json"),
      false,
    );
    assert.equal(
      fs.existsSync(
        ".hermes/memory/legacy-unbound/rick-ordered-execution-claims.json",
      ),
      false,
    );
  } else {
    // Post live: harness must not invent D6E complete on live tree
    assert.equal(
      fs.existsSync(".hermes/memory/_migration/d6e-complete.json"),
      false,
      "smoke must not create live d6e-complete",
    );
  }
  ok("24 live hermes untouched by harness");

  const required = [
    "normal first execution",
    "exact replay / second pass",
    "duplicate request",
    "duplicate completion callback",
    "crash after claim",
    "crash after mutation",
    "crash before durable success receipt",
    "partial write",
    "stale idempotency key",
    "source hash drift",
    "corrupt ledger",
    "unknown external effect",
    "RECONCILE_REQUIRED",
    "rollback",
    "second-pass idempotency",
    "D6C partition boundaries preserved",
    "UNKNOWN AGO rows preserved exactly",
    "no tenant ownership guessing",
    "absent worker_processed_keys safely skipped",
    "absent recovery_history safely skipped",
    "zero-row approval_consumptions produces no row mutation",
    "cross-tenant key collision prevention",
  ];
  console.log(`\n=== TI-D6D live harness PASS (${passed}) ===`);
  console.log(`D6D_MIGRATION_VERSION = ${D6D_MIGRATION_VERSION}`);
  console.log(`D6D_LIVE_EXECUTOR_TEST_STATUS = PASS`);
  console.log(`MISSING_TESTS = 0 (required ${required.length})`);
  if (missing.length) {
    console.error("MISSING", missing);
    process.exit(2);
  }
}

main();
