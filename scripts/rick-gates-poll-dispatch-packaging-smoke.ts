#!/usr/bin/env npx tsx
/**
 * Smoke: scheduled RickGatesRefPoll packaging + PENDING undispatched retry + logs.
 *
 * 1) sync-hermes packages poll deps into HermesHome\scripts
 * 2) poll.ps1 InstallSchedule copies pack + redirects rolling logs
 * 3) poll.ps1 looks up auto-dispatch on Desktop as well as Hermes
 * 4) listPendingUndispatchedPrGates / dispatchNeeded retries PENDING w/o message id
 *
 * HOURLY_UNATTENDED_POLLING=OFF. No live Discord.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  listPendingUndispatchedPrGates,
  pollRickGatesRefs,
} from "../src/lib/rick-discord-human-gate/gate-ref-transport";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

function main(): void {
  const pollPs1 = fs.readFileSync("scripts/rick-gates-ref-poll.ps1", "utf8");
  const cc = fs.readFileSync(
    "control-center/lib/rick-gates-ref-poll.ps1",
    "utf8",
  );
  assert.equal(pollPs1, cc, "poll.ps1 twins must match");
  pass("poll.ps1 twins identical");

  assert.match(pollPs1, /Install-RickGatesPollHermesScripts/);
  assert.match(pollPs1, /rick-discord-auto-dispatch-gates\.ps1/);
  assert.match(pollPs1, /rick-discord-human-gate-live-dispatch\.ps1/);
  assert.match(pollPs1, /rick-discord-live-activate\.ps1/);
  assert.match(pollPs1, /rick-discord-version-verify\.ps1/);
  assert.match(pollPs1, /HERMES_SCRIPTS_STARTUP_CHECK=FAIL/);
  assert.match(pollPs1, /HERMES_SCRIPTS_MISSING/);
  assert.doesNotMatch(pollPs1, /SKIP_TOOL_MISSING/);
  assert.match(pollPs1, /rick-discord-auto-dispatch-planner-wsl\.sh/);
  assert.match(pollPs1, /HERMES_SCRIPTS_PACKAGING=COMPLETE/);
  assert.match(pollPs1, /rick-gates-ref-poll-logs/);
  assert.match(pollPs1, /LATEST\.log/);
  assert.match(pollPs1, /SCHTASKS_LOG_REDIRECT=YES/);
  assert.match(pollPs1, /poll-%STAMP%\.log/);
  assert.match(pollPs1, /WindowsRuntime/);
  // Desktop runtime in auto-dispatch lookup (after Hermes)
  const hermesIdx = pollPs1.indexOf(
    'Join-Path $HermesHome "scripts\\rick-discord-auto-dispatch-gates.ps1"',
  );
  const deskIdx = pollPs1.indexOf(
    'Join-Path $desktopScripts "rick-discord-auto-dispatch-gates.ps1"',
  );
  assert.ok(hermesIdx > 0 && deskIdx > hermesIdx, "Hermes then Desktop lookup");
  pass("InstallSchedule packs Hermes scripts + rolling log redirect");

  const sync = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
  assert.match(sync, /HERMES_GATES_REF_POLL_SCRIPTS_PACKAGED/);
  assert.match(sync, /rick-vault-journal\.ps1/);
  assert.match(sync, /HERMES_POLL_PACK_REFRESH_FROM_SOURCE=YES/);
  assert.match(pollPs1, /rick-vault-journal\.ps1/);
  const canon = fs.readFileSync("scripts/rick-canonical-sync.ps1", "utf8");
  assert.match(canon, /scripts\/rick-vault-journal\.ps1/);
  assert.match(sync, /RICK_GATES_REF_POLL_LOGS_DIR/);
  assert.match(sync, /HERMES_GATES_REF_POLL_LAUNCHER_REFRESHED/);
  assert.match(sync, /RICK_GATES_REF_POLL_SCHEDULE_REFRESHED/);
  assert.match(sync, /\/SC MINUTE \/MO 1/);
  assert.match(sync, /rick-gates-ref-poll-launch\.cmd/);
  assert.match(sync, /hermes\\scripts/);
  assert.match(sync, /rick-discord-auto-dispatch-gates\.ps1/);
  assert.match(sync, /rick-discord-human-gate-live-dispatch\.ps1/);
  assert.match(sync, /rick-discord-live-activate\.ps1/);
  assert.match(sync, /HERMES_POLL_SCRIPTS_MISSING/);
  assert.match(sync, /INSTRUCTION_SCRIPT_NOT_INSTALLED/);
  assert.match(sync, /INSTRUCTION_SCRIPTS_INSTALLED=YES/);
  const instructionList = fs.readFileSync("scripts/RICK_INSTRUCTION_SCRIPTS.txt", "utf8");
  for (const name of instructionList.split(/\r?\n/)) {
    const trimmed = name.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    assert.match(sync, new RegExp(trimmed.replace(".", "\\.")));
    assert.match(canon, new RegExp("scripts/" + trimmed.replace(".", "\\.")));
    assert.equal(fs.existsSync(path.join("scripts", trimmed)), true, trimmed);
  }
  pass("instruction scripts are in the sync pack and the canonical archive");
  const activate = fs.readFileSync("scripts/rick-discord-live-activate.ps1", "utf8");
  const activateTwin = fs.readFileSync("control-center/lib/rick-discord-live-activate.ps1", "utf8");
  assert.match(activate, /IDENTITY_SUPERSEDED/);
  assert.match(activateTwin, /IDENTITY_SUPERSEDED/);
  pass("live activate refuses to promote a commit that sync already replaced");
  assert.match(sync, /HERMES_SCRIPTS_STARTUP_CHECK=PASS/);
  pass("sync-hermes installs poll pack into HermesHome\\scripts + refreshes launcher");

  const ad = fs.readFileSync(
    "scripts/rick-discord-auto-dispatch-gates.ps1",
    "utf8",
  );
  assert.match(ad, /LIVE_DISPATCH_TOOL=/);
  assert.match(
    ad,
    /Join-Path \$desktopRoot "scripts\\rick-discord-human-gate-live-dispatch\.ps1"/,
  );
  pass("auto-dispatch looks up live-dispatch on Desktop + Hermes");

  const pollTs = fs.readFileSync("scripts/rick-gates-ref-poll.ts", "utf8");
  assert.match(pollTs, /pendingUndispatched/);
  assert.match(pollTs, /dispatchNeeded/);
  assert.match(pollTs, /PENDING_UNDISPATCHED=/);
  pass("poll CLI emits PENDING_UNDISPATCHED + dispatchNeeded");

  // Runtime: PENDING without discord_message_id → dispatchNeeded
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-poll-pack-"));
  const hermes = path.join(tmp, "hermes");
  const gateDir = path.join(hermes, "rick-discord-human-gates");
  fs.mkdirSync(gateDir, { recursive: true });
  const pendingId = "dhg_pending_undispatched_smoke";
  fs.writeFileSync(
    path.join(gateDir, `${pendingId}.json`),
    JSON.stringify(
      {
        schemaVersion: 1,
        gate_id: pendingId,
        status: "PENDING",
        gate_type: "PR_MERGE",
        pr_number: 456,
        discord_message_id: null,
        bound_head: "a".repeat(40),
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  // Posted gate must NOT be listed
  fs.writeFileSync(
    path.join(gateDir, "dhg_already_posted.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        gate_id: "dhg_already_posted",
        status: "PENDING",
        gate_type: "PR_MERGE",
        pr_number: 1,
        discord_message_id: "1234567890",
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  const listed = listPendingUndispatchedPrGates(hermes);
  assert.deepEqual(listed, [pendingId]);
  pass("listPendingUndispatchedPrGates finds PENDING w/o message id");

  // pollRickGatesRefs with empty remote list still surfaces pendingUndispatched
  // via hermes scan — but listRemote may fail without repo. Use a bare repo.
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(repo, { recursive: true });
  execFileSync("git", ["init"], { cwd: repo });
  execFileSync("git", ["config", "user.email", "t@t"], { cwd: repo });
  execFileSync("git", ["config", "user.name", "t"], { cwd: repo });
  // empty ls-remote origin fails — poll without origin returns ok:false.
  // Direct unit: pendingUndispatched helper already proven; also assert
  // poll result shape includes new fields when list fails.
  const failPoll = pollRickGatesRefs({
    repoDir: repo,
    hermesHome: hermes,
  });
  assert.ok(Array.isArray(failPoll.pendingUndispatched));
  assert.ok(Array.isArray(failPoll.dispatchNeeded));
  pass("pollRickGatesRefs result includes pendingUndispatched + dispatchNeeded");

  console.log("RICK_GATES_POLL_DISPATCH_PACKAGING_SMOKE=PASS");
}

main();
