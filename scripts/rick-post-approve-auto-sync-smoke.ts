#!/usr/bin/env npx tsx
/**
 * Smoke: post-approve auto-sync queue + packaging markers.
 * No live Discord. No merge. No Windows sync.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { spawnSync } from "node:child_process";
import path from "node:path";
import {
  enqueuePostApproveAutoSync,
  POST_APPROVE_AUTO_SYNC_SCHEMA,
} from "../src/lib/rick-discord-human-gate/post-approve-auto-sync";

async function main(): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "paas-"));
  process.env.RICK_POST_APPROVE_AUTO_SYNC_DIR = dir;

  const req = await enqueuePostApproveAutoSync({
    gate_id: "dhg_test_auto_sync",
    pr_number: 432,
    merge_commit: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    bound_head: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    execution_receipt_id: "exr_test_auto_sync",
  });
  assert.equal(req.kind, POST_APPROVE_AUTO_SYNC_SCHEMA);
  assert.equal(req.status, "QUEUED");
  assert.equal(req.walls.michaelPostLandBlockRequired, "NO");
  assert.ok(fs.existsSync(path.join(dir, `${req.request_id}.json`)));
  assert.ok(fs.existsSync(path.join(dir, "LATEST_QUEUED.json")));
  console.log("PASS enqueuePostApproveAutoSync writes QUEUED receipt + LATEST pointer");

  const wake = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-controller-wake-once.ps1"),
    "utf8",
  );
  assert.match(wake, /post-approve-auto-sync/);
  assert.match(wake, /Drain-RickPostApproveAutoSyncQueue/);
  assert.match(wake, /MICHAEL_POST_LAND_BLOCK_REQUIRED=NO/);
  assert.match(wake, /POST_APPROVE_AUTO_SYNC_AFTER_WAKE/);
  assert.match(wake, /POST_APPROVE_AUTO_SYNC_DEFERRED_UNTIL_LOCK_RELEASE/);
  assert.match(wake, /RICK_LIVE_WAKE_VERIFY_NESTED/);
  assert.match(wake, /GATE_AUTO_DISPATCH_AFTER_WAKE/);
  assert.match(wake, /BOUND_HEAD_NOT_ACTIVATION_COMMIT/);
  assert.doesNotMatch(
    wake,
    /elseif \(\$req\.bound_head\) \{ \$expected = \[string\]\$req\.bound_head \}/,
  );
  console.log(
    "PASS wake-once defers auto-sync drain until lock release + auto-dispatch after wake",
  );

  const verifyPs1 = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-live-wake-startup-verify.ps1"),
    "utf8",
  );
  assert.match(verifyPs1, /PARENT_WAKE_LOCK_HELD_PASS/);
  assert.match(verifyPs1, /NestedUnderParentWake/);
  assert.match(verifyPs1, /WAKE_LOCK_HELD_BY_OTHER_NOT_NESTED/);
  console.log("PASS live-wake-startup-verify treats nested parent lock as PASS");

  const tool = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-post-approve-auto-sync.ps1"),
    "utf8",
  );
  assert.match(tool, /RICK_POST_APPROVE_AUTO_SYNC_V1/);
  assert.match(tool, /MICHAEL_POST_LAND_BLOCK_REQUIRED=NO/);
  assert.match(tool, /rick-discord-live-activate\.ps1/);
  assert.match(tool, /NO_HOST_OVERLAY=YES/);
  assert.match(tool, /DISCORD_LIVE_ACTIVATE_AFTER_SYNC=OPTIONAL/);
  assert.match(tool, /-ExpectedCommit \$ExpectedCommit/);
  assert.match(tool, /ACTIVATION_COMMIT_SOURCE=RICK_INSTALLED_COMMIT_AFTER_SYNC/);
  assert.match(tool, /EXPECTED_COMMIT_IGNORED_NOT_INSTALLED/);
  assert.match(tool, /RICK_INSTALLED_COMMIT\.txt/);
  assert.match(tool, /RICK LANDED/);
  assert.match(tool, /RICK FAILED/);
  assert.match(
    tool,
    /RICK_POST_APPROVE_AUTO_SYNC_SKIP_LIVE_ACTIVATE/,
  );
  assert.match(tool, /NestedUnderParentWake/);
  assert.match(tool, /LIVE_WAKE_VERIFY_NESTED_UNDER_PARENT/);
  assert.match(tool, /rick-discord-auto-dispatch-gates\.ps1/);
  assert.match(tool, /Invoke-RickVaultLandAfterSync/);
  assert.match(tool, /POST_LAND_STALE_CANCELLED/);
  assert.match(tool, /POST_LAND_ACTIVATE_RECOVERED=YES/);
  assert.match(tool, /reason=INSTALLED_MOVED/);
  assert.match(tool, /PR \$PrNumber landed on \$sha/);
  assert.match(tool, /POST_LAND_STALE_CANCELLED/);
  assert.match(tool, /taskkill\.exe \/PID \$prevPid \/T \/F/);
  assert.match(tool, /POST_APPROVE_AUTO_SYNC=CANCELLED_STALE/);
  assert.match(tool, /Invoke-RickVaultLandAfterSync/);
  assert.match(tool, /-Kind land -Summary \$summary/);
  assert.match(tool, /VAULT_LAND_AFTER_SYNC=YES/);
  const syncPass = tool.indexOf("CANONICAL_SYNC=PASS");
  const journalCall = tool.indexOf("Invoke-RickVaultLandAfterSync", syncPass);
  assert.ok(syncPass > 0 && journalCall > syncPass);
  console.log(
    "PASS post-approve auto-sync re-activates Discord + nested verify + STEP5 auto-dispatch",
  );
  console.log(
    "PASS stale post-land job is cancelled and the land journal runs after sync",
  );

  const sync = fs.readFileSync(
    path.join(process.cwd(), "scripts", "sync-hermes.ps1"),
    "utf8",
  );
  assert.match(sync, /WINDOWS_POST_APPROVE_AUTO_SYNC_INSTALLED/);
  assert.match(sync, /rick-post-approve-auto-sync\.ps1/);
  console.log("PASS sync-hermes packages post-approve auto-sync");

  const resume = fs.readFileSync(
    path.join(
      process.cwd(),
      "src",
      "lib",
      "rick-discord-human-gate",
      "approved-resume-merge.ts",
    ),
    "utf8",
  );
  assert.match(resume, /enqueuePostApproveAutoSync/);
  assert.match(resume, /POST_APPROVE_AUTO_SYNC_QUEUED/);
  assert.match(resume, /path=SUPERSEDED_WITHOUT_EXECUTION/);
  console.log(
    "PASS approved-resume-merge queues auto-sync after MERGED_AND_CONSUMED and SUPERSEDED",
  );

  // The activation must be waited on by itself, with a timeout, never Start-Process -Wait.
  const code = tool.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  assert.doesNotMatch(code, /Start-Process[^\n]*\n(?:[^\n]*\n){0,6}?[^\n]*-Wait\b/);
  assert.match(tool, /\$p\.WaitForExit\(\$timeoutSec \* 1000\)/);
  assert.match(tool, /DISCORD_LIVE_ACTIVATE_TIMEOUT/);
  console.log("PASS activation wait is bounded (WaitForExit, no Start-Process -Wait)");

  // Live check where Windows PowerShell exists: a fake activation that exits but leaves a child running.
  const winPs = spawnSync("powershell.exe", ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.Major"], { encoding: "utf8" });
  if (winPs.status === 0) {
    const toWin = (p: string) => spawnSync("wslpath", ["-w", p], { encoding: "utf8" }).stdout.trim();
    const fakeDir = fs.mkdtempSync(path.join(process.env.RICK_SMOKE_WIN_TMP || os.tmpdir(), "paas-act-"));
    const runSelfTest = (fakeBody: string, timeoutSec: number) => {
      const fake = path.join(fakeDir, "fake-activate.ps1");
      fs.writeFileSync(fake, fakeBody);
      const r = spawnSync(
        "powershell.exe",
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", toWin(path.join(process.cwd(), "scripts", "rick-post-approve-auto-sync.ps1")), "-ActivateSelfTest"],
        {
          encoding: "utf8",
          timeout: 60_000,
          env: {
            ...process.env,
            RICK_POST_LAND_ACTIVATE_SELFTEST_SCRIPT: toWin(fake),
            RICK_POST_LAND_ACTIVATE_TIMEOUT_SEC: String(timeoutSec),
            WSLENV: "RICK_POST_LAND_ACTIVATE_SELFTEST_SCRIPT:RICK_POST_LAND_ACTIVATE_TIMEOUT_SEC",
          },
        },
      );
      const m = /ACTIVATE_SELFTEST exit=(\d+) timed_out=(\w+) ms=(\d+)/.exec(r.stdout || "");
      assert.ok(m, `no self-test line: ${r.stdout} ${r.stderr}`);
      return { exit: Number(m[1]), timedOut: m[2] === "True", ms: Number(m[3]) };
    };
    // Child outlives the activation (like the gateway). Must return when the activation exits.
    const leaves = runSelfTest(
      'Start-Process -FilePath powershell.exe -ArgumentList "-NoProfile","-Command","Start-Sleep -Seconds 40" -WindowStyle Hidden | Out-Null\nexit 0\n',
      30,
    );
    assert.equal(leaves.timedOut, false);
    assert.equal(leaves.exit, 0);
    assert.ok(leaves.ms < 20_000, `waited ${leaves.ms}ms for a leftover child`);
    // The activation itself hangs. Must stop at the timeout and carry on.
    const hangs = runSelfTest("Start-Sleep -Seconds 40\n", 5);
    assert.equal(hangs.timedOut, true);
    assert.equal(hangs.exit, 124);
    assert.ok(hangs.ms >= 5_000 && hangs.ms < 15_000, `timeout took ${hangs.ms}ms`);
    console.log(`PASS fake activation with a leftover child returned in ${leaves.ms}ms; a hung one stopped at the timeout (${hangs.ms}ms)`);
  } else {
    console.log("SKIP live activation wait check (no powershell.exe)");
  }

  const ps1Full = tool;
  assert.match(ps1Full, /Post-RickAutoSyncDiscordReport/);
  console.log("PASS auto-sync.ps1 Discord PASS/FAIL report helper present");

  console.log("\nALL POST_APPROVE_AUTO_SYNC SMOKES PASS");
  console.log("MICHAEL_POST_LAND_BLOCK_REQUIRED=NO");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
