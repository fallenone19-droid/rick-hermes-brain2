#!/usr/bin/env npx tsx
/**
 * Nightly backup CLI — Hermes (no secrets), CC app.db, training dataset.
 * Second copy + 14-day retention + one restore verify.
 * Never prints secret values.
 *
 * Usage:
 *   npx tsx scripts/rick-nightly-backup.ts
 *   npx tsx scripts/rick-nightly-backup.ts --primary /tmp/p --secondary /tmp/s
 */
import {
  defaultControlCenterDataDir,
  defaultHermesHome,
  defaultPrimaryBackupRoot,
  defaultSecondaryBackupRoot,
  defaultTrainingDatasetPath,
  runNightlyBackup,
} from "../src/lib/rick-nightly-backup";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

async function main(): Promise<void> {
  const hermesHome = arg("--hermes") || defaultHermesHome();
  const ccData =
    arg("--cc-data") || defaultControlCenterDataDir(process.env);
  const training =
    arg("--training") ||
    defaultTrainingDatasetPath(process.env, hermesHome);
  const primary = arg("--primary") || defaultPrimaryBackupRoot();
  const secondaryArg = arg("--secondary");
  const secondary =
    secondaryArg === "none"
      ? null
      : secondaryArg || defaultSecondaryBackupRoot();
  const retention = Number(arg("--retention") || "14");

  const status = await runNightlyBackup({
    hermesHome,
    controlCenterDataDir: ccData,
    trainingDatasetPath: training,
    primaryRoot: primary,
    secondaryRoot: secondary,
    retentionDays: Number.isFinite(retention) ? retention : 14,
  });

  // Safe summary only
  console.log(`OK=${status.ok ? "YES" : "NO"}`);
  console.log(`STAMP=${status.stamp}`);
  console.log(`PRIMARY=${status.primaryRoot}`);
  console.log(`SECONDARY=${status.secondaryRoot || "NONE"}`);
  console.log(`SECONDARY_COPIED=${status.secondaryCopied ? "YES" : "NO"}`);
  console.log(`RESTORE=${status.restoreDrill.ok ? "PASS" : "FAIL"}`);
  console.log(`ENV_KEY_COUNT=${status.envKeyNames.length}`);
  if (!status.ok) process.exit(2);
}

main().catch((e) => {
  const msg = String((e as Error)?.message || e)
    .replace(/(?:sk-|ghp_|xox[baprs]-|Bearer\s+)\S+/gi, "[REDACTED]")
    .slice(0, 300);
  console.error(`NIGHTLY_BACKUP=FAIL detail=${msg}`);
  process.exit(1);
});
