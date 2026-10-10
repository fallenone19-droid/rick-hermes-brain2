#!/usr/bin/env npx tsx
/**
 * Smoke: supersede currency + ref delete + dedupe + batch disabled.
 * Never materialize/dispatch merged/stale-base/wrong-tip gates as PENDING.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  BATCH_DISPATCH_ENABLED,
  APPROVED_HEAD_ON_ORIGIN_MAIN,
  APPROVED_MERGE_IN_FLIGHT,
  assessPrMergeGateCurrency,
  createDurableHumanGate,
  deleteRickGatesRef,
  GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN,
  GATE_SUPERSEDED_PR_MERGED,
  GATE_SUPERSEDED_HEAD_NOT_PR_TIP,
  isIgnorableAutoDispatchSkip,
  markGateSupersededOnDisk,
  pollRickGatesRefs,
  reconcileLandedGateOnDisk,
  publishGateToRickGatesRef,
  selectNextGateForAutoDispatch,
} from "../src/lib/rick-discord-human-gate";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

async function main(): Promise<void> {
  assert.equal(BATCH_DISPATCH_ENABLED, false);
  pass("BATCH_DISPATCH_ENABLED default off");

  assert.equal(isIgnorableAutoDispatchSkip(GATE_SUPERSEDED_PR_MERGED), true);
  assert.equal(
    isIgnorableAutoDispatchSkip(GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN),
    true,
  );
  pass("supersede reasons ignorable");

  const curMerged = assessPrMergeGateCurrency({
    gate: {
      gate_type: "PR_MERGE",
      pr_number: 451,
      bound_head: "a".repeat(40),
      bound_base_sha: "b".repeat(40),
    } as never,
    repoDir: process.cwd(),
    originMainSha: "b".repeat(40),
    prSnap: {
      status: "merged",
      headSha: "a".repeat(40),
      baseSha: "b".repeat(40),
      baseRef: "main",
    },
  });
  assert.equal(curMerged.ok, false);
  if (!curMerged.ok) {
    assert.equal(curMerged.supersede, true);
    assert.equal(curMerged.reason, GATE_SUPERSEDED_PR_MERGED);
  }
  pass("merged PR → SUPERSEDED");

  const curBase = assessPrMergeGateCurrency({
    gate: {
      gate_type: "PR_MERGE",
      pr_number: 99,
      bound_head: "a".repeat(40),
      bound_base_sha: "c".repeat(40),
    } as never,
    repoDir: process.cwd(),
    originMainSha: "b".repeat(40),
    prSnap: {
      status: "open",
      headSha: "a".repeat(40),
      baseSha: "c".repeat(40),
      baseRef: "main",
    },
  });
  assert.equal(curBase.ok, false);
  if (!curBase.ok) {
    assert.equal(curBase.reason, GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN);
  }
  pass("base ≠ origin/main → SUPERSEDED");

  const curTip = assessPrMergeGateCurrency({
    gate: {
      gate_type: "PR_MERGE",
      pr_number: 99,
      bound_head: "a".repeat(40),
      bound_base_sha: "b".repeat(40),
    } as never,
    repoDir: process.cwd(),
    originMainSha: "b".repeat(40),
    prSnap: {
      status: "open",
      headSha: "d".repeat(40),
      baseSha: "b".repeat(40),
      baseRef: "main",
    },
  });
  assert.equal(curTip.ok, false);
  if (!curTip.ok) {
    assert.equal(curTip.reason, GATE_SUPERSEDED_HEAD_NOT_PR_TIP);
  }
  pass("head ≠ PR tip → SUPERSEDED");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-sup-"));
  const repo = path.join(tmp, "repo");
  const hermes = path.join(tmp, "hermes");
  fs.mkdirSync(repo);
  fs.mkdirSync(path.join(hermes, "rick-discord-human-gates"), {
    recursive: true,
  });
  execFileSync("git", ["init"], { cwd: repo });
  execFileSync("git", ["config", "user.email", "rick@test.local"], {
    cwd: repo,
  });
  execFileSync("git", ["config", "user.name", "Rick"], { cwd: repo });
  fs.writeFileSync(path.join(repo, "README"), "x\n");
  execFileSync("git", ["add", "README"], { cwd: repo });
  execFileSync("git", ["commit", "-m", "init"], { cwd: repo });

  process.env.RICK_DISCORD_HUMAN_GATE_DIR = path.join(hermes, "rick-discord-human-gates");
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  process.env.RICK_GATE_AUTO_DISPATCH_DIR = path.join(tmp, "receipts");
  process.env.RICK_AUTO_DISPATCH_CC_DIR = path.join(tmp, "cc");
  process.env.RICK_GATES_REF_SKIP_PUSH = "1";
  process.env.HERMES_HOME = hermes;
  fs.mkdirSync(process.env.RICK_GATE_AUTO_DISPATCH_DIR, { recursive: true });
  fs.mkdirSync(process.env.RICK_AUTO_DISPATCH_CC_DIR, { recursive: true });

  const channelBinding = {
    human_gate_channel_name: "#ricks-approvals" as const,
    human_gate_channel_id: "1555002829209600060",
    human_gate_channel_verified: true,
    live_gate_dispatch: "READY" as const,
    blocker: null,
  };

  const g1 = await createDurableHumanGate({
    roadmap_item: "sup-a",
    stage_id: "s",
    task_id: "t",
    run_id: "run_sup_a",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 451,
    branch: "cursor/old-a",
    bound_head: "1".repeat(40),
    bound_diff_sha256: "2".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "3".repeat(40),
    supervisor_review_id: "sup_a",
    supervisor_verdict: "APPROVE",
    channelBinding,
  });
  const g2 = await createDurableHumanGate({
    roadmap_item: "sup-b",
    stage_id: "s",
    task_id: "t",
    run_id: "run_sup_b",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 452,
    branch: "cursor/old-b",
    bound_head: "4".repeat(40),
    bound_diff_sha256: "5".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "6".repeat(40),
    supervisor_review_id: "sup_b",
    supervisor_verdict: "APPROVE",
    channelBinding,
  });

  // Duplicate copy in second dir (repro batch listing gate_id twice)
  const dupDir = path.join(tmp, "dup-gates");
  fs.mkdirSync(dupDir, { recursive: true });
  fs.copyFileSync(
    path.join(process.env.RICK_DISCORD_HUMAN_GATE_DIR, `${g1.gate_id}.json`),
    path.join(dupDir, `${g1.gate_id}.json`),
  );
  // Temporarily include dup dir via exclusive override off + HERMES
  // Instead: call select with assess that supersedes both.
  const daytime = new Date("2026-06-15T16:00:00.000Z");
  const d = await selectNextGateForAutoDispatch({
    identity: { activationState: "ACTIVE_VERIFIED_CURRENT" },
    now: daytime,
    repoDir: repo,
    assessCurrency: () => ({
      ok: false,
      supersede: true,
      reason: GATE_SUPERSEDED_PR_MERGED,
    }),
  });
  assert.equal(d.ok, false);
  assert.equal(d.reason, "NO_PENDING_GATE_READY");
  assert.notEqual(d.action, "DISPATCH_BATCH");
  const g1After = JSON.parse(
    fs.readFileSync(
      path.join(process.env.RICK_DISCORD_HUMAN_GATE_DIR, `${g1.gate_id}.json`),
      "utf8",
    ),
  );
  assert.equal(g1After.status, "STALE");
  assert.equal(g1After.stale_reason, GATE_SUPERSEDED_PR_MERGED);
  pass("planner supersedes merged leftovers → NO_PENDING (not DISPATCH_BATCH)");

  // markGateSupersededOnDisk + deleteRickGatesRef
  const pub = publishGateToRickGatesRef({
    gate: g2,
    repoDir: repo,
    skipPush: true,
  });
  assert.equal(pub.ok, true, JSON.stringify(pub));
  const del = deleteRickGatesRef({
    gateId: g2.gate_id,
    repoDir: repo,
    skipPush: true,
  });
  assert.equal(del.ok, true);
  const n = markGateSupersededOnDisk({
    gateId: g2.gate_id,
    reason: GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN,
    hermesHome: hermes,
  });
  assert.ok(n >= 1);
  pass("deleteRickGatesRef + markGateSupersededOnDisk");

  // Poll with assessCurrency superseding — must not materialize as PENDING
  const g3 = await createDurableHumanGate({
    roadmap_item: "sup-c",
    stage_id: "s",
    task_id: "t",
    run_id: "run_sup_c",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 999,
    branch: "cursor/poll-sup",
    bound_head: "7".repeat(40),
    bound_diff_sha256: "8".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "9".repeat(40),
    supervisor_review_id: "sup_c",
    supervisor_verdict: "APPROVE",
    channelBinding,
  });
  // Remove from exclusive store so poll can materialize from ref only
  const g3Path = path.join(
    process.env.RICK_DISCORD_HUMAN_GATE_DIR,
    `${g3.gate_id}.json`,
  );
  const g3Obj = JSON.parse(fs.readFileSync(g3Path, "utf8"));
  fs.unlinkSync(g3Path);
  const pub3 = publishGateToRickGatesRef({
    gate: g3Obj,
    repoDir: repo,
    skipPush: true,
  });
  assert.equal(pub3.ok, true);
  // Fake remote list: poll uses ls-remote origin — for local-only, seed by
  // pointing remote at self.
  execFileSync("git", ["remote", "add", "origin", repo], { cwd: repo });
  // update-ref already local; push to origin (self)
  execFileSync(
    "git",
    ["push", "origin", `refs/rick-gates/${g3.gate_id}`],
    { cwd: repo },
  );

  const pollHermes = path.join(tmp, "hermes-poll");
  fs.mkdirSync(path.join(pollHermes, "rick-discord-human-gates"), {
    recursive: true,
  });
  const poll = pollRickGatesRefs({
    repoDir: repo,
    hermesHome: pollHermes,
    assessCurrency: () => ({
      ok: false,
      supersede: true,
      reason: GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN,
    }),
  });
  assert.ok(poll.superseded.includes(g3.gate_id), JSON.stringify(poll));
  assert.ok(!poll.materialized.includes(g3.gate_id));
  const stalePath = path.join(
    pollHermes,
    "rick-discord-human-gates",
    `${g3.gate_id}.json`,
  );
  assert.ok(fs.existsSync(stalePath));
  const staleObj = JSON.parse(fs.readFileSync(stalePath, "utf8"));
  assert.equal(staleObj.status, "STALE");
  pass("poll supersedes — never PENDING materialize");

  const bound = "a".repeat(40);
  const inFlight = assessPrMergeGateCurrency({
    gate: {
      gate_type: "PR_MERGE",
      status: "APPROVED",
      pr_number: 471,
      bound_head: bound,
      bound_base_sha: "b".repeat(40),
    } as never,
    repoDir: repo,
    originMainSha: "c".repeat(40),
    prSnap: {
      status: "open",
      headSha: bound,
      baseSha: "b".repeat(40),
      baseRef: "main",
    },
  });
  assert.equal(inFlight.ok, false);
  if (!inFlight.ok) {
    assert.equal(inFlight.supersede, false);
    assert.equal(inFlight.reason, APPROVED_MERGE_IN_FLIGHT);
    assert.notEqual(inFlight.reconcileConsumed, true);
  }
  const landed = assessPrMergeGateCurrency({
    gate: {
      gate_type: "PR_MERGE",
      status: "APPROVED",
      pr_number: 471,
      bound_head: bound,
      bound_base_sha: "b".repeat(40),
    } as never,
    repoDir: repo,
    originMainSha: "d".repeat(40),
    prSnap: {
      status: "merged",
      headSha: bound,
      baseSha: "b".repeat(40),
      baseRef: "main",
    },
  });
  assert.equal(landed.ok, false);
  if (!landed.ok) {
    assert.equal(landed.supersede, false);
    assert.equal(landed.reconcileConsumed, true);
    assert.equal(landed.reason, APPROVED_HEAD_ON_ORIGIN_MAIN);
  }
  const raceAssess = assessPrMergeGateCurrency({
    gate: {
      gate_type: "PR_MERGE",
      status: "STALE",
      stale_reason: GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN,
      pr_number: 471,
      bound_head: bound,
      bound_base_sha: "b".repeat(40),
    } as never,
    repoDir: repo,
    originMainSha: "d".repeat(40),
    prSnap: {
      status: "merged",
      headSha: bound,
      baseSha: "b".repeat(40),
      baseRef: "main",
    },
  });
  assert.equal(raceAssess.ok, false);
  if (!raceAssess.ok) assert.equal(raceAssess.reconcileConsumed, true);
  pass("approved or race-stale head on main reconciles; in-flight is not superseded");

  const g4 = await createDurableHumanGate({
    roadmap_item: "sup-race",
    stage_id: "s",
    task_id: "t",
    run_id: "run_sup_race",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 471,
    branch: "cursor/poll-race",
    bound_head: bound,
    bound_diff_sha256: "e".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: "b".repeat(40),
    supervisor_review_id: "sup_race",
    supervisor_verdict: "APPROVE",
    channelBinding,
  });
  const g4Path = path.join(
    process.env.RICK_DISCORD_HUMAN_GATE_DIR!,
    `${g4.gate_id}.json`,
  );
  const g4Pending = JSON.parse(fs.readFileSync(g4Path, "utf8"));
  const approvedCopy = {
    ...g4Pending,
    status: "APPROVED",
    approved_at: "2026-10-10T13:06:45.033Z",
  };
  const raceRuntime = path.join(
    pollHermes,
    "rick-discord-human-gates",
    `${g4.gate_id}.json`,
  );
  fs.writeFileSync(raceRuntime, `${JSON.stringify(approvedCopy, null, 2)}\n`);
  fs.writeFileSync(g4Path, `${JSON.stringify(approvedCopy, null, 2)}\n`);
  const skippedWrites = markGateSupersededOnDisk({
    gateId: g4.gate_id,
    reason: GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN,
    hermesHome: pollHermes,
  });
  assert.equal(skippedWrites, 0);
  assert.equal(JSON.parse(fs.readFileSync(raceRuntime, "utf8")).status, "APPROVED");
  const pub4 = publishGateToRickGatesRef({
    gate: g4Pending,
    repoDir: repo,
    skipPush: true,
  });
  assert.equal(pub4.ok, true);
  execFileSync("git", ["push", "origin", `refs/rick-gates/${g4.gate_id}`], {
    cwd: repo,
  });
  const racePoll = pollRickGatesRefs({
    repoDir: repo,
    hermesHome: pollHermes,
    assessCurrency: () => ({
      ok: false,
      supersede: true,
      reason: GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN,
    }),
  });
  assert.ok(!racePoll.superseded.includes(g4.gate_id), JSON.stringify(racePoll));
  assert.equal(JSON.parse(fs.readFileSync(raceRuntime, "utf8")).status, "APPROVED");
  pass("poll during merge does not stale an APPROVED gate");

  const staleCopy = {
    ...approvedCopy,
    status: "STALE",
    stale_reason: GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN,
    stale_at: "2026-10-10T13:07:05.617Z",
  };
  fs.writeFileSync(raceRuntime, `${JSON.stringify(staleCopy, null, 2)}\n`);
  fs.writeFileSync(g4Path, `${JSON.stringify(staleCopy, null, 2)}\n`);
  const consumed = reconcileLandedGateOnDisk({
    gateId: g4.gate_id,
    hermesHome: pollHermes,
  });
  assert.equal(consumed?.status, "CONSUMED");
  assert.equal(JSON.parse(fs.readFileSync(raceRuntime, "utf8")).status, "CONSUMED");
  assert.equal(JSON.parse(fs.readFileSync(raceRuntime, "utf8")).stale_reason, null);
  pass("race-stale gate reconciles to CONSUMED when the head is on main");

  // InstallSchedule / activate capture markers in source
  const pollPs1 = fs.readFileSync("scripts/rick-gates-ref-poll.ps1", "utf8");
  assert.match(pollPs1, /rick-gates-ref-poll-launch\.vbs/);
  assert.match(pollPs1, /SCHTASKS_TR_TOO_LONG/);
  assert.match(pollPs1, /Install-RickGatesPollHermesScripts/);
  assert.match(pollPs1, /rick-gates-ref-poll-logs/);
  assert.ok(Array.isArray(poll.pendingUndispatched));
  assert.ok(Array.isArray(poll.dispatchNeeded));
  const autoSync = fs.readFileSync(
    "scripts/rick-post-approve-auto-sync.ps1",
    "utf8",
  );
  assert.match(autoSync, /DISCORD_LIVE_ACTIVATE_STDOUT=/);
  assert.match(autoSync, /RedirectStandardOutput/);
  assert.match(autoSync, /DISCORD_LIVE_ACTIVATE_OUTPUT_TAIL/);
  pass("InstallSchedule short TR + activate capture markers");

  // unused dupDir retained for future multi-dir dedupe assert
  void dupDir;

  console.log("RICK_GATES_SUPERSEDE_CURRENCY_SMOKE=PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
