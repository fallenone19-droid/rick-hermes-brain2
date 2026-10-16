#!/usr/bin/env npx tsx
/**
 * Encrypted off-site backup from the latest nightly stamp.
 * Ships switched OFF unless RICK_OFFSITE_BACKUP_ENABLED=1.
 * Never prints passphrase or secret values.
 */
import {
  defaultNightlyPrimaryRoot,
  defaultOffsiteBackupRoot,
  loadPassphrase,
  runOffsiteBackup,
} from "../src/lib/rick-offsite-backup";
import { defaultHermesHome } from "../src/lib/rick-nightly-backup";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

async function main(): Promise<void> {
  const hermesHome = arg("--hermes") || defaultHermesHome();
  const primary = arg("--primary") || defaultNightlyPrimaryRoot();
  const offsite = arg("--offsite") || defaultOffsiteBackupRoot();
  const stamp = arg("--stamp");
  const retention = Number(arg("--retention") || "90");
  const passphrase = (await loadPassphrase()) || "";

  const status = await runOffsiteBackup({
    hermesHome,
    nightlyPrimaryRoot: primary,
    offsiteRoot: offsite,
    passphrase,
    nightlyStamp: stamp || undefined,
    retentionDays: Number.isFinite(retention) ? retention : 90,
  });

  console.log(`OK=${status.ok ? "YES" : "NO"}`);
  console.log(`ENABLED=${status.enabled ? "YES" : "NO"}`);
  console.log(`STAMP=${status.nightlyStamp || "NONE"}`);
  console.log(`ARCHIVE=${status.archivePath || "NONE"}`);
  console.log(`RESTORE=${status.restoreDrill.ok ? "PASS" : "FAIL"}`);
  if (!status.ok && status.errorCode) {
    console.log(`CODE=${status.errorCode}`);
  }
  if (!status.ok && status.errorCode !== "DISABLED") process.exit(2);
}

main().catch((e) => {
  const msg = String((e as Error)?.message || e)
    .replace(/(?:sk-|ghp_|xox[baprs]-|Bearer\s+)\S+/gi, "[REDACTED]")
    .slice(0, 300);
  console.error(`OFFSITE_BACKUP=FAIL detail=${msg}`);
  process.exit(1);
});
