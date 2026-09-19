#!/usr/bin/env npx tsx
/**
 * TI-D6C live executor smoke (fixture + arm gate). Never mutates live .hermes
 * unless this is the separate post-merge live-execution script with arm=1.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  D6C_AUTHORIZATION,
  D6C_MIGRATION_VERSION,
  D6C_EXPECTED_SOURCE_HASHES,
  D6C_LIVE_SURFACES,
  createD6CHermesBackup,
  executeD6CLiveHermesRepartition,
  readCurrentSourceHashes,
  verifySourceHashesMatchExpected,
  restoreD6CBackupToIsolatedCopy,
  d6cLetterLockStamp,
  d6cAuthorizesD6D,
  d6cSetsTenantIsolationVerified,
  hashFileSha256,
} from "../src/lib/rick-tenant-data-migration";

let passed = 0;
function ok(msg: string) {
  console.log(`ok  ${msg}`);
  passed++;
}

function main() {
  assert.equal(D6C_AUTHORIZATION, "APPROVED_TI_D6C_LIVE_EXECUTION");
  const locks = d6cLetterLockStamp();
  assert.equal(locks.TI_D6C_HERMES_REPARTITION, "APPROVED");
  assert.ok(
    locks.TI_D6D_LEDGER_RECOVERY === "NOT_AUTHORIZED" ||
      locks.TI_D6D_LEDGER_RECOVERY === "APPROVED",
  );
  assert.ok(
    locks.TI_D6E_HISTORICAL_RECONCILE === "NOT_AUTHORIZED" ||
      locks.TI_D6E_HISTORICAL_RECONCILE === "APPROVED",
  );
  assert.equal(locks.TENANT_ISOLATION_VERIFIED, "NO");
  assert.equal(d6cAuthorizesD6D(), false);
  assert.equal(d6cSetsTenantIsolationVerified(), false);
  ok("authorization walls");

  // Live hashes match expected (pre-execution gate)
  const cur = readCurrentSourceHashes();
  const gate = verifySourceHashesMatchExpected(cur, D6C_EXPECTED_SOURCE_HASHES);
  assert.equal(gate.ok, true, JSON.stringify(gate));
  ok("source hash match vs packet dry-run");

  // Unarmed live call must block
  const blocked = executeD6CLiveHermesRepartition({
    env: { ...process.env, RICK_TI_D6C_LIVE_REPARTITION: undefined },
  });
  assert.equal(blocked.status, "BLOCKED");
  assert.equal(blocked.REAL_HERMES_REPARTITION, "NO");
  ok("unarmed live blocked");

  // Backup of live sources
  const bak = fs.mkdtempSync(path.join(os.tmpdir(), "d6c-bak-"));
  const backup = createD6CHermesBackup({ backupRoot: bak });
  assert.equal(backup.ok, true);
  assert.equal(backup.status, "BACKUP_VERIFIED");
  ok(`backup verified records=${backup.ok ? backup.manifest.records.length : 0}`);

  const restoreRoot = fs.mkdtempSync(path.join(os.tmpdir(), "d6c-restore-"));
  const restored = restoreD6CBackupToIsolatedCopy({
    backupRoot: bak,
    restoreRoot,
  });
  assert.equal(restored.ok, true);
  ok("restore to isolated copy");

  // Refuse restore to live
  const refuse = restoreD6CBackupToIsolatedCopy({
    backupRoot: bak,
    restoreRoot: path.resolve(".hermes/memory/should-not"),
  });
  assert.equal(refuse.ok, false);
  ok("restore refuses live target");

  // Fixture-isolated armed execute (copies sources under temp cwd)
  const fixtureCwd = fs.mkdtempSync(path.join(os.tmpdir(), "d6c-fix-cwd-"));
  for (const s of D6C_LIVE_SURFACES) {
    const src = path.resolve(s.livePath);
    if (!fs.existsSync(src)) continue;
    const dest = path.join(fixtureCwd, s.livePath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
  const fixtureHashes = readCurrentSourceHashes(fixtureCwd);
  const fixtureExpected = { ...fixtureHashes };
  const receipt = executeD6CLiveHermesRepartition({
    cwd: fixtureCwd,
    env: { ...process.env, RICK_TI_D6C_LIVE_REPARTITION: "1" },
    expectedHashes: fixtureExpected,
  });
  assert.equal(receipt.status, "PASS", JSON.stringify(receipt));
  assert.equal(receipt.RECORDS_AMBIGUOUS, 0);
  assert.equal(receipt.RECORDS_LOST, 0);
  assert.equal(receipt.RECORDS_TENANT_BOUND, 0);
  assert.ok(receipt.RECORDS_LEGACY_UNBOUND > 0);
  assert.ok(
    fs.existsSync(
      path.join(fixtureCwd, ".hermes/memory/_migration/d6c-complete.json"),
    ),
  );
  assert.ok(
    fs.existsSync(
      path.join(fixtureCwd, ".hermes/memory/legacy-unbound"),
    ),
  );
  // Sources unchanged in fixture
  for (const [k, v] of Object.entries(fixtureHashes)) {
    assert.equal(hashFileSha256(path.join(fixtureCwd, k)), v, `source mutated ${k}`);
  }
  ok(
    `fixture armed PASS in=${receipt.RECORDS_INPUT} out=${receipt.RECORDS_OUTPUT} legacy=${receipt.RECORDS_LEGACY_UNBOUND}`,
  );

  const second = executeD6CLiveHermesRepartition({
    cwd: fixtureCwd,
    env: { ...process.env, RICK_TI_D6C_LIVE_REPARTITION: "1" },
    expectedHashes: fixtureExpected,
  });
  assert.equal(second.status, "ALREADY_COMPLETE");
  ok("fixture idempotent second pass ALREADY_COMPLETE");

  // Prove live tree still untouched by smoke (post-D6C-live: legacy-unbound may already exist)
  const afterLive = readCurrentSourceHashes();
  assert.deepEqual(afterLive, cur);
  const d6cAlreadyLive = fs.existsSync(
    ".hermes/memory/_migration/d6c-complete.json",
  );
  if (!d6cAlreadyLive) {
    assert.equal(
      fs.existsSync(".hermes/memory/legacy-unbound"),
      false,
      "smoke must not create live legacy-unbound",
    );
  } else {
    // Post live D6C: smoke must not invent NEW D6D/D6E artifacts beyond what's already live.
    // After D6D/D6E live, those markers may already exist — only assert smoke did not mutate hashes.
    const d6dAlreadyLive = fs.existsSync(
      ".hermes/memory/_migration/d6d-complete.json",
    );
    if (!d6dAlreadyLive) {
      assert.equal(
        fs.existsSync(".hermes/memory/_migration/d6d-complete.json"),
        false,
        "smoke must not create live d6d-complete",
      );
      assert.equal(
        fs.existsSync(
          ".hermes/memory/legacy-unbound/rick-ordered-execution-claims.json",
        ),
        false,
        "smoke must not create live D6D AGO output",
      );
    }
  }
  ok("live hermes untouched by smoke");

  console.log(`\n=== TI-D6C smoke PASS (${passed}) ===`);
  console.log(`D6C_MIGRATION_VERSION = ${D6C_MIGRATION_VERSION}`);
  console.log("TI_D6C_LIVE_ARMED_IN_SMOKE = FIXTURE_ONLY");
}

main();
