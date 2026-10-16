#!/usr/bin/env npx tsx
/**
 * Smoke: encrypted off-site backup + restore drill (temp dirs only).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runOffsiteBackup } from "../src/lib/rick-offsite-backup";
import { offsiteBackupStatusPath } from "../src/lib/rick-offsite-backup/paths";
import { NIGHTLY_BACKUP_KIND } from "../src/lib/rick-nightly-backup/types";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

async function main(): Promise<void> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-offsite-smoke-"));
  const hermes = path.join(tmp, "hermes");
  const primary = path.join(tmp, "primary");
  const offsite = path.join(tmp, "offsite");
  const stamp = "2026-10-16T00-00-00Z";
  const stampDir = path.join(primary, stamp);
  fs.mkdirSync(path.join(stampDir, "hermes"), { recursive: true });
  fs.writeFileSync(path.join(stampDir, "hermes", "SOUL.md"), "# Rick\n");
  fs.writeFileSync(
    path.join(stampDir, "MANIFEST.json"),
    JSON.stringify({
      schemaVersion: 1,
      kind: NIGHTLY_BACKUP_KIND,
      stamp,
      envHandling: "EXCLUDED_KEY_NAMES_ONLY",
      excludedSecretCount: 0,
    }) + "\n",
  );
  fs.mkdirSync(hermes, { recursive: true });

  const status = await runOffsiteBackup({
    hermesHome: hermes,
    nightlyPrimaryRoot: primary,
    offsiteRoot: offsite,
    passphrase: "smoke-passphrase-ok",
    nightlyStamp: stamp,
    sandboxRoot: path.join(tmp, "sandbox"),
    forceRun: true,
  });

  assert.equal(status.ok, true);
  pass("encrypt + restore drill");

  const statusPath = offsiteBackupStatusPath(hermes);
  assert.ok(fs.existsSync(statusPath));
  const saved = JSON.parse(fs.readFileSync(statusPath, "utf8"));
  assert.equal(saved.kind, "rick.offsite_backup.v1");
  pass("LAST_STATUS.json");

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("SMOKE_OFFSITE_BACKUP=PASS");
}

main().catch((e) => {
  console.error(`SMOKE_OFFSITE_BACKUP=FAIL ${String((e as Error).message).slice(0, 200)}`);
  process.exit(1);
});
