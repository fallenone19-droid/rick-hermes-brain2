#!/usr/bin/env npx tsx
/**
 * Smoke: nightly backup excludes secrets, dual-copies, retains 14 days,
 * verifies restore once, writes Health status. Never prints secret values.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  listEnvKeyNames,
  runNightlyBackup,
} from "../src/lib/rick-nightly-backup";
import { readNightlyBackupStatus } from "../control-center/lib/nightly-backup-status.js";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

async function main(): Promise<void> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-nightly-backup-"));
  const hermes = path.join(tmp, "hermes");
  const ccData = path.join(tmp, "cc-data");
  const primary = path.join(tmp, "primary");
  const secondary = path.join(tmp, "secondary");
  fs.mkdirSync(path.join(hermes, "rick-discord-human-gates"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(hermes, "logs"), { recursive: true });
  fs.mkdirSync(ccData, { recursive: true });
  fs.writeFileSync(
    path.join(hermes, "rick-discord-human-gates", "dhg_test.json"),
    JSON.stringify({ gate_id: "dhg_test", status: "PENDING" }) + "\n",
  );
  fs.writeFileSync(path.join(hermes, "SOUL.md"), "# Rick\n");
  fs.writeFileSync(path.join(hermes, "logs", "wake.log"), "ok\n");
  // Decoy secret — must never be backed up as plaintext value
  fs.writeFileSync(
    path.join(hermes, ".env"),
    "OLLAMA_API_KEY=sk-secret-MUST-NOT-APPEAR\nDISCORD_BOT_TOKEN=xoxb-secret\n",
  );
  fs.writeFileSync(path.join(ccData, "app.db"), "SQLITE_FAKE_BYTES");
  fs.writeFileSync(path.join(ccData, "app.db-wal"), "WAL");
  const training = path.join(tmp, "training.json");
  fs.writeFileSync(
    training,
    JSON.stringify({ schemaVersion: 1, drills: [] }) + "\n",
  );

  const keys = listEnvKeyNames(
    fs.readFileSync(path.join(hermes, ".env"), "utf8"),
  );
  assert.deepEqual(keys, ["DISCORD_BOT_TOKEN", "OLLAMA_API_KEY"]);
  pass("env key names only");

  const status = await runNightlyBackup({
    hermesHome: hermes,
    controlCenterDataDir: ccData,
    trainingDatasetPath: training,
    primaryRoot: primary,
    secondaryRoot: secondary,
    retentionDays: 14,
    now: new Date("2026-10-10T20:00:00.000Z"),
  });

  assert.equal(status.ok, true);
  assert.equal(status.restoreDrill.ok, true);
  assert.equal(status.restoreDrill.secretsExcluded, true);
  assert.equal(status.secondaryCopied, true);
  assert.equal(status.envHandling, "EXCLUDED_KEY_NAMES_ONLY");
  assert.deepEqual(status.envKeyNames, ["DISCORD_BOT_TOKEN", "OLLAMA_API_KEY"]);
  pass("backup + restore verify");

  const stampDir = path.join(primary, status.stamp);
  assert.ok(fs.existsSync(path.join(stampDir, "hermes", "SOUL.md")));
  assert.ok(
    fs.existsSync(path.join(stampDir, "control-center-data", "app.db")),
  );
  assert.ok(
    fs.existsSync(
      path.join(stampDir, "training", "rick-learning-system.json"),
    ),
  );
  assert.ok(
    fs.existsSync(path.join(stampDir, "hermes", "ENV_KEY_NAMES.txt")),
  );
  assert.equal(fs.existsSync(path.join(stampDir, "hermes", ".env")), false);
  const namesTxt = fs.readFileSync(
    path.join(stampDir, "hermes", "ENV_KEY_NAMES.txt"),
    "utf8",
  );
  assert.match(namesTxt, /OLLAMA_API_KEY/);
  assert.doesNotMatch(namesTxt, /sk-secret/);
  assert.doesNotMatch(namesTxt, /xoxb-secret/);
  pass("secrets excluded from backup tree");

  const secStamp = path.join(secondary, status.stamp);
  assert.ok(fs.existsSync(path.join(secStamp, "MANIFEST.json")));
  pass("secondary copy");

  // Retention: create an old stamp and prune
  const oldStamp = path.join(primary, "2026-01-01T00-00-00Z");
  fs.mkdirSync(oldStamp, { recursive: true });
  fs.writeFileSync(path.join(oldStamp, "old.txt"), "x");
  // backdate mtime
  const oldTime = new Date("2026-01-01T00:00:00.000Z");
  fs.utimesSync(oldStamp, oldTime, oldTime);
  const status2 = await runNightlyBackup({
    hermesHome: hermes,
    controlCenterDataDir: ccData,
    trainingDatasetPath: training,
    primaryRoot: primary,
    secondaryRoot: secondary,
    retentionDays: 14,
    now: new Date("2026-10-10T21:00:00.000Z"),
  });
  assert.ok(status2.prunedPrimary.includes("2026-01-01T00-00-00Z"));
  assert.equal(fs.existsSync(oldStamp), false);
  pass("14-day retention prune");

  // Health status reader — whitelist only
  process.env.HERMES_HOME = hermes;
  const health = readNightlyBackupStatus();
  assert.equal(health.present, true);
  assert.equal(health.ok, true);
  assert.match(health.label, /PASS/);
  assert.doesNotMatch(health.label, /sk-secret|xoxb/);
  pass("Health status label");

  // Prove walk never embeds secret values in status JSON
  const statusRaw = fs.readFileSync(
    path.join(hermes, "rick-nightly-backup", "LAST_STATUS.json"),
    "utf8",
  );
  assert.doesNotMatch(statusRaw, /sk-secret-MUST-NOT-APPEAR/);
  assert.doesNotMatch(statusRaw, /xoxb-secret/);
  pass("status JSON has no secret values");

  const ps1 = fs.readFileSync(path.join(process.cwd(), "scripts", "rick-nightly-backup.ps1"), "utf8");
  const libPs1 = fs.readFileSync(path.join(process.cwd(), "control-center", "lib", "rick-nightly-backup.ps1"), "utf8");
  assert.equal(ps1, libPs1);
  const keep = ps1.indexOf("$nightlyState = Test-RickNightlyTaskCurrent -Name $taskName -CmdPath $cmdPath");
  const skipped = ps1.indexOf("SCHTASKS_CREATE_SKIPPED=TASK_ALREADY_CURRENT");
  const del = ps1.indexOf("& schtasks.exe /Delete /TN $taskName");
  const create = ps1.indexOf("& schtasks.exe /Create /TN $taskName");
  assert.ok(keep > 0 && keep < skipped && skipped < del && del < create);
  pass("install keeps a current daily task (no admin-only delete/create); copies match");
  // A task still on the old wscript wrapper is kept too (a non-admin sync cannot re-create it); the .vbs it runs is still written.
  assert.match(ps1, /Test-RickLegacyWscriptExec -Command \(\[string\]\$exec\.Command\) -Arguments \(\[string\]\$exec\.Arguments\) -CmdPath \$CmdPath\) \{ return "LEGACY" \}/);
  assert.match(ps1, /Join-Path \$HermesHome "rick-nightly-backup-launch\.vbs"/);
  assert.match(ps1, /if \(\$nightlyState -eq "LEGACY"\) \{ Write-Output "NOTE=RUN_Install-RickHiddenTasks" \}/);
  pass("a legacy wscript task counts as current, with a note to run the installer");

  console.log("NIGHTLY_BACKUP_SMOKE=PASS");
}

main().catch((e) => {
  console.error(String((e as Error)?.message || e).slice(0, 400));
  process.exit(1);
});
