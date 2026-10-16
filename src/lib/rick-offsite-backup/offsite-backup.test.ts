import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseArchive, decryptCiphertext } from "./crypto";
import { isOneDriveSyncPath } from "./paths";
import { runOffsiteBackup } from "./run";
import { NIGHTLY_BACKUP_KIND } from "../rick-nightly-backup/types";

test("isOneDriveSyncPath flags Desktop sync folders", () => {
  assert.equal(
    isOneDriveSyncPath("C:\\Users\\x\\OneDrive\\Desktop\\RickBackups"),
    true,
  );
  assert.equal(
    isOneDriveSyncPath("/mnt/c/Users/x/AppData/Local/Rick/backups"),
    false,
  );
});

test("runOffsiteBackup encrypts nightly stamp and passes restore drill", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-offsite-"));
  const hermes = path.join(tmp, "hermes");
  const primary = path.join(tmp, "primary");
  const offsite = path.join(tmp, "offsite");
  const stamp = "2026-10-10T20-00-00Z";
  const stampDir = path.join(primary, stamp);
  fs.mkdirSync(path.join(stampDir, "hermes"), { recursive: true });
  fs.writeFileSync(
    path.join(stampDir, "MANIFEST.json"),
    JSON.stringify({
      schemaVersion: 1,
      kind: NIGHTLY_BACKUP_KIND,
      stamp,
      envHandling: "EXCLUDED_KEY_NAMES_ONLY",
      excludedSecretCount: 1,
    }) + "\n",
  );
  fs.writeFileSync(path.join(stampDir, "hermes", "SOUL.md"), "# Rick\n");
  fs.mkdirSync(hermes, { recursive: true });

  const status = await runOffsiteBackup({
    hermesHome: hermes,
    nightlyPrimaryRoot: primary,
    offsiteRoot: offsite,
    passphrase: "test-passphrase-12",
    nightlyStamp: stamp,
    sandboxRoot: path.join(tmp, "sandbox"),
    forceRun: true,
    now: new Date("2026-10-10T21:00:00.000Z"),
  });

  assert.equal(status.ok, true);
  assert.match(status.archivePath, /\.rickoffsite$/);
  assert.ok(fs.existsSync(status.archivePath));
  const archive = fs.readFileSync(status.archivePath);
  const parsed = parseArchive(archive);
  const plain = decryptCiphertext(
    parsed.envelope,
    parsed.ciphertext,
    "test-passphrase-12",
  );
  assert.ok(plain.length > 100);
  assert.equal(status.restoreDrill.secretsExcluded, true);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("runOffsiteBackup refuses OneDrive destination by default", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-offsite-od-"));
  const status = await runOffsiteBackup({
    hermesHome: path.join(tmp, "hermes"),
    nightlyPrimaryRoot: path.join(tmp, "primary"),
    offsiteRoot: path.join(tmp, "OneDrive", "offsite"),
    passphrase: "test-passphrase-12",
    forceRun: true,
  });
  assert.equal(status.ok, false);
  assert.equal(status.errorCode, "DESTINATION_FORBIDDEN");
  fs.rmSync(tmp, { recursive: true, force: true });
});
