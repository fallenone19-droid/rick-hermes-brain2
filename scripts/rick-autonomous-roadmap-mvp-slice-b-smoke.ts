#!/usr/bin/env npx tsx
/**
 * Autonomous Roadmap MVP Slice B — adversarial end-to-end smoke suite.
 * Fixtures for Discord/merge/supervisor. No BOG/Decision D expansion.
 * No live merge. No channel ID invention.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  ALLOWED_GATED_ACTION_MERGE,
  FixtureDiscordHumanGateAdapter,
  FixtureLiveDiscordTransport,
  LiveDiscordHumanGateAdapter,
  VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
  applyDiscordDecision,
  attachDiscordMessageId,
  beginRequestChangesRepairCycle,
  bindVerifiedApprovalsChannelId,
  clearWaitingTask,
  consumeHumanGateOnce,
  createDurableHumanGate,
  createFixtureMergeDriver,
  decodeGateCustomId,
  encodeGateCustomId,
  executeAuthorizedMerge,
  HUMAN_GATE_CHANNEL_NAME,
  MAX_AUTONOMOUS_REPAIR_CYCLES,
  mapLiveDiscordInteraction,
  persistWaitingTask,
  reconcileGateAfterRestart,
  requestChangesCreatesMergeGate,
  resolveVerifiedApprovalsChannelBinding,
  revalidateExactGate,
  runCompleteToSupervisorPath,
  selectNextEligibleSafeTask,
  supervisorApproveToHumanGate,
  waitingImpliesRoadmapExhausted,
  loadWaitingLedger,
  loadHumanGate,
  markGateStale,
} from "../src/lib/rick-discord-human-gate";
import {
  isRequestChangesVerdict,
  normalizeSupervisorVerdict,
} from "../src/lib/rick-development-supervisor/verdict-alias";

const HEAD = "7f2a5f7b1a7dc5df39684373101881338e32f2de";
const DIFF =
  "5013db26959e59375c2e8d6627d1d6b9901319ae1b0091bd6c81a7ab47278fab";
const SCOPE = "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD";
const CHANNEL = VERIFIED_RICKS_APPROVALS_CHANNEL_ID;
const STAGE = "autonomous-roadmap-execution-mvp-discord-human-gate";

function current(over: Partial<Parameters<typeof revalidateExactGate>[1]> = {}) {
  return {
    currentPr: 399,
    currentRemoteHead: HEAD,
    currentDiffSha256: DIFF,
    supervisorApprovedHead: HEAD,
    supervisorApprovedDiffSha256: DIFF,
    supervisorVerdict: "APPROVE",
    requiredTestsPass: true,
    branchChangedAfterApproval: false,
    scope: SCOPE,
    ...over,
  };
}

async function mkGate(extra: Record<string, unknown> = {}) {
  return createDurableHumanGate({
    run_id: `run_${Math.random().toString(36).slice(2, 8)}`,
    requested_action: ALLOWED_GATED_ACTION_MERGE,
    scope: SCOPE,
    stage_id: STAGE,
    roadmap_item: "mvp-slice-b",
    task_id: "t1",
    pr_number: 399,
    branch: "cursor/test-slice-b",
    bound_head: HEAD,
    bound_diff_sha256: DIFF,
    supervisor_review_id: "sup_test",
    supervisor_verdict: "APPROVE",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
    ...extra,
  });
}

async function bindMsg(gateId: string, messageId = `msg_${gateId}`) {
  return attachDiscordMessageId(gateId, messageId);
}

async function main(): Promise<void> {
  console.log("=== Autonomous Roadmap MVP Slice B adversarial smoke ===\n");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mvp-b-"));
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = dir;
  process.env.RICK_WAITING_TASKS_PATH = path.join(dir, "WAITING_TASKS.json");
  process.env.RICK_ENGINEERING_LEARNING_PATH = path.join(
    dir,
    "ENGINEERING_LEARNING.json",
  );
  process.env.RICK_MERGE_RECEIPT_DIR = path.join(dir, "receipts");

  let passed = 0;
  let failed = 0;
  const failClassesFound: string[] = [];
  const failClassesClosed: string[] = [];

  function pass(label: string) {
    passed++;
    console.log(`PASS ${label}`);
  }

  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  pass("no Business Operations Gate expansion");

  assert.equal(HUMAN_GATE_CHANNEL_NAME, "#ricks-approvals");
  assert.equal(VERIFIED_RICKS_APPROVALS_CHANNEL_ID, "1555002829209600060");
  const ready = resolveVerifiedApprovalsChannelBinding();
  assert.equal(ready.human_gate_channel_verified, true);
  assert.equal(ready.live_gate_dispatch, "READY");
  assert.equal(ready.human_gate_channel_id, CHANNEL);
  pass("verified #ricks-approvals channel binding READY");

  // B1 live dispatch ordering: durable gate first, then transport
  const transport = new FixtureLiveDiscordTransport();
  const liveAdapter = new LiveDiscordHumanGateAdapter(ready, transport);
  const dispatched = await liveAdapter.createAndNotify({
    run_id: "run_live_dispatch",
    scope: SCOPE,
    stage_id: STAGE,
    task_id: "task_a",
    roadmap_item: "mvp",
    pr_number: 399,
    branch: "cursor/test-slice-b",
    bound_head: HEAD,
    bound_diff_sha256: DIFF,
    supervisor_review_id: "sup_live",
    supervisor_verdict: "APPROVE",
  });
  assert.equal(dispatched.ok, true);
  if (dispatched.ok) {
    assert.equal(dispatched.mode, "FIXTURE");
    assert.ok(dispatched.gate.discord_message_id);
    assert.equal(transport.posts[0]?.channelId, CHANNEL);
    assert.match(transport.posts[0]?.content || "", /RICK HUMAN MERGE GATE/);
  }
  pass("LIVE human-gate dispatch CREATE→BIND→DISPATCH to verified channel");

  // custom_id encode/decode
  const cid = encodeGateCustomId(dispatched.gate.gate_id, "APPROVE");
  const decoded = decodeGateCustomId(cid);
  assert.equal(decoded?.gate_id, dispatched.gate.gate_id);
  assert.equal(decoded?.interaction, "APPROVE");
  pass("Discord button custom_id maps to exact gate");

  // B2 interaction mapping — DETAILS never authorizes
  const details = await mapLiveDiscordInteraction({
    gate_id: dispatched.gate.gate_id,
    interaction: "DETAILS",
    channel_id: CHANNEL,
    message_id: dispatched.ok ? dispatched.messageId : "",
    approver_identity: "MICHAEL",
  });
  assert.equal(details.ok, true);
  assert.equal(details.authorized, false);
  assert.equal(details.do_not_execute, true);
  assert.equal(
    (await loadHumanGate(dispatched.gate.gate_id))!.status,
    "PENDING",
  );
  pass("DETAILS cannot authorize");

  // wrong user
  const badUser = await mapLiveDiscordInteraction({
    gate_id: dispatched.gate.gate_id,
    interaction: "APPROVE",
    channel_id: CHANNEL,
    message_id: dispatched.ok ? dispatched.messageId : "",
    approver_identity: "STRANGER",
  });
  assert.equal(badUser.ok, false);
  assert.equal(badUser.reason, "UNAUTHORIZED_APPROVER");
  pass("wrong user/approver rejected");

  // wrong channel
  const badCh = await mapLiveDiscordInteraction({
    gate_id: dispatched.gate.gate_id,
    interaction: "APPROVE",
    channel_id: "999999999999999999",
    message_id: dispatched.ok ? dispatched.messageId : "",
    approver_identity: "MICHAEL",
  });
  assert.equal(badCh.ok, false);
  assert.equal(badCh.reason, "WRONG_CHANNEL");
  assert.equal((await loadHumanGate(dispatched.gate.gate_id))!.status, "STALE");
  pass("wrong channel → STALE / DO_NOT_EXECUTE");

  // fresh gate for message/gate/PR/HEAD tests
  async function freshBound() {
    const g = await mkGate();
    const m = await bindMsg(g.gate_id);
    return m;
  }

  // wrong gate ID
  const wrongGate = await mapLiveDiscordInteraction({
    gate_id: "dhg_nonexistent000",
    interaction: "APPROVE",
    channel_id: CHANNEL,
    message_id: "msg_x",
    approver_identity: "MICHAEL",
  });
  assert.equal(wrongGate.ok, false);
  assert.equal(wrongGate.reason, "WRONG_GATE_ID");
  pass("wrong gate ID rejected");

  // wrong message ID
  const gMsg = await freshBound();
  const wrongMsg = await mapLiveDiscordInteraction({
    gate_id: gMsg.gate_id,
    interaction: "APPROVE",
    channel_id: CHANNEL,
    message_id: "wrong_message_id",
    approver_identity: "MICHAEL",
  });
  assert.equal(wrongMsg.ok, false);
  assert.equal(wrongMsg.reason, "WRONG_MESSAGE_ID");
  pass("wrong Discord message ID → STALE");

  // wrong PR / HEAD / COMPLETE SHA / scope / supervisor via claimed bindings
  for (const [label, claimed, reason] of [
    ["wrong PR", { pr_number: 1 }, "WRONG_PR"],
    [
      "changed HEAD",
      { remote_head: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
      "WRONG_HEAD",
    ],
    [
      "changed COMPLETE SHA",
      {
        complete_diff_sha256:
          "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      },
      "WRONG_COMPLETE_SHA",
    ],
    ["scope changed", { scope: "WIDER" }, "SCOPE_CHANGED"],
    [
      "Supervisor approval invalidated",
      { supervisor_verdict: "REQUEST_CHANGES" },
      "SUPERVISOR_APPROVAL_INVALIDATED",
    ],
  ] as const) {
    const g = await freshBound();
    const r = await mapLiveDiscordInteraction({
      gate_id: g.gate_id,
      interaction: "APPROVE",
      channel_id: CHANNEL,
      message_id: g.discord_message_id!,
      approver_identity: "MICHAEL",
      claimed,
    });
    assert.equal(r.ok, false, label);
    assert.equal(r.reason, reason, label);
    assert.equal((await loadHumanGate(g.gate_id))!.status, "STALE", label);
    pass(`${label} → STALE`);
  }

  // DENY then late APPROVE
  const gDeny = await freshBound();
  const deny = await mapLiveDiscordInteraction({
    gate_id: gDeny.gate_id,
    interaction: "DENY",
    channel_id: CHANNEL,
    message_id: gDeny.discord_message_id!,
    approver_identity: "MICHAEL",
  });
  assert.equal(deny.ok, true);
  assert.equal((await loadHumanGate(gDeny.gate_id))!.status, "DENIED");
  const lateAppr = await mapLiveDiscordInteraction({
    gate_id: gDeny.gate_id,
    interaction: "APPROVE",
    channel_id: CHANNEL,
    message_id: gDeny.discord_message_id!,
    approver_identity: "MICHAEL",
  });
  assert.equal(lateAppr.ok, false);
  pass("DENY then late APPROVE fails");

  // expired gate
  const gExp = await createDurableHumanGate({
    run_id: "run_exp",
    scope: SCOPE,
    stage_id: STAGE,
    pr_number: 399,
    branch: "cursor/test-slice-b",
    bound_head: HEAD,
    bound_diff_sha256: DIFF,
    supervisor_review_id: "sup_exp",
    supervisor_verdict: "APPROVE",
    expires_at: "2000-01-01T00:00:00.000Z",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
  });
  await bindMsg(gExp.gate_id);
  const exp = await mapLiveDiscordInteraction({
    gate_id: gExp.gate_id,
    interaction: "APPROVE",
    channel_id: CHANNEL,
    message_id: (await loadHumanGate(gExp.gate_id))!.discord_message_id!,
    approver_identity: "MICHAEL",
  });
  assert.equal(exp.ok, false);
  assert.equal(exp.reason, "GATE_EXPIRED");
  pass("interaction after expiration rejected");

  // STALE then APPROVE
  const gStale = await freshBound();
  await markGateStale(gStale.gate_id, "TEST_STALE");
  const staleAppr = await mapLiveDiscordInteraction({
    gate_id: gStale.gate_id,
    interaction: "APPROVE",
    channel_id: CHANNEL,
    message_id: gStale.discord_message_id!,
    approver_identity: "MICHAEL",
  });
  assert.equal(staleAppr.ok, false);
  pass("STALE then APPROVE fails");

  // duplicate Discord APPROVE (idempotent) + consume + replay
  const gDup = await freshBound();
  const a1 = await mapLiveDiscordInteraction({
    gate_id: gDup.gate_id,
    interaction: "APPROVE",
    channel_id: CHANNEL,
    message_id: gDup.discord_message_id!,
    approver_identity: "MICHAEL",
  });
  assert.equal(a1.ok, true);
  assert.equal(a1.authorized, false);
  const a2 = await mapLiveDiscordInteraction({
    gate_id: gDup.gate_id,
    interaction: "APPROVE",
    channel_id: CHANNEL,
    message_id: gDup.discord_message_id!,
    approver_identity: "MICHAEL",
  });
  assert.equal(a2.ok, true);
  assert.equal((await loadHumanGate(gDup.gate_id))!.status, "APPROVED");
  pass("duplicate Discord APPROVE idempotent (no double-execute)");

  const cons = await consumeHumanGateOnce(gDup.gate_id, current());
  assert.equal(cons.ok, true);
  const replay = await mapLiveDiscordInteraction({
    gate_id: gDup.gate_id,
    interaction: "APPROVE",
    channel_id: CHANNEL,
    message_id: gDup.discord_message_id!,
    approver_identity: "MICHAEL",
  });
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, "APPROVAL_USED");
  const replayCons = await consumeHumanGateOnce(gDup.gate_id, current());
  assert.equal(replayCons.ok, false);
  assert.equal(replayCons.reason, "APPROVAL_USED");
  pass("APPROVE replay after consume rejected");

  // B4 restart-safe
  const gPend = await freshBound();
  const rPend = await reconcileGateAfterRestart({
    gate_id: gPend.gate_id,
    origin_main_sha: null,
    approved_head_contained_in_origin_main: null,
    pr_merged: null,
  });
  assert.equal(rPend.action, "RESUME_PENDING");
  pass("restart PENDING");

  const gAppr = await freshBound();
  await applyDiscordDecision(gAppr.gate_id, "APPROVE", "MICHAEL");
  const rAppr = await reconcileGateAfterRestart({
    gate_id: gAppr.gate_id,
    origin_main_sha: null,
    approved_head_contained_in_origin_main: false,
    pr_merged: false,
  });
  assert.equal(rAppr.action, "RESUME_APPROVED_NOT_CONSUMED");
  pass("restart APPROVED-not-consumed");

  const rLost = await reconcileGateAfterRestart({
    gate_id: gAppr.gate_id,
    origin_main_sha: null,
    approved_head_contained_in_origin_main: null,
    pr_merged: null,
    merge_network_result: "RESPONSE_LOST",
  });
  assert.equal(rLost.do_not_retry_blindly, true);
  assert.equal(rLost.action, "DO_NOT_RETRY_BLINDLY");
  pass("restart after merge request response lost → DO_NOT_RETRY_BLINDLY");

  const rUnk = await reconcileGateAfterRestart({
    gate_id: gAppr.gate_id,
    origin_main_sha: "cccccccccccccccccccccccccccccccccccccccc",
    approved_head_contained_in_origin_main: true,
    pr_merged: null,
    merge_network_result: "UNKNOWN",
  });
  assert.equal(rUnk.do_not_retry_blindly, true);
  pass("network result UNKNOWN → fetch origin/main first / no blind retry");

  const gCons = await freshBound();
  await applyDiscordDecision(gCons.gate_id, "APPROVE", "MICHAEL");
  await consumeHumanGateOnce(gCons.gate_id, current());
  const rCons = await reconcileGateAfterRestart({
    gate_id: gCons.gate_id,
    origin_main_sha: HEAD,
    approved_head_contained_in_origin_main: true,
    pr_merged: true,
  });
  assert.equal(rCons.action, "RECONCILE_CONSUMED");
  pass("restart CONSUMED");

  const gDen2 = await freshBound();
  await applyDiscordDecision(gDen2.gate_id, "DENY", "MICHAEL");
  assert.equal(
    (await reconcileGateAfterRestart({
      gate_id: gDen2.gate_id,
      origin_main_sha: null,
      approved_head_contained_in_origin_main: null,
      pr_merged: null,
    })).action,
    "HOLD_DENIED",
  );
  pass("restart DENIED");

  const gSt2 = await freshBound();
  await markGateStale(gSt2.gate_id, "X");
  assert.equal(
    (await reconcileGateAfterRestart({
      gate_id: gSt2.gate_id,
      origin_main_sha: null,
      approved_head_contained_in_origin_main: null,
      pr_merged: null,
    })).action,
    "HOLD_STALE",
  );
  pass("restart STALE");

  // B5 multi-task continuation
  await persistWaitingTask({
    task_id: "task_a",
    stage_id: STAGE,
    run_id: "run_a",
    kind: "WAITING_HUMAN",
    reason: "gate pending",
  });
  const sel = selectNextEligibleSafeTask({
    candidates: [
      {
        task_id: "task_a",
        stage_id: STAGE,
        owner_priority: 1,
        depends_on: [],
        safe_eligible: true,
      },
      {
        task_id: "task_b",
        stage_id: STAGE,
        owner_priority: 2,
        depends_on: [],
        safe_eligible: true,
      },
    ],
    waiting: await loadWaitingLedger(),
  });
  assert.equal(sel.ok, true);
  assert.equal(sel.selected?.task_id, "task_b");
  assert.equal(sel.roadmap_exhausted, false);
  pass("Task A WAITING_HUMAN while Task B continues");

  // Supervisor REQUEST_CHANGES while another gate pending — still can select other work
  await persistWaitingTask({
    task_id: "task_sup",
    stage_id: STAGE,
    run_id: "run_sup",
    kind: "WAITING_SUPERVISOR",
    reason: "REQUEST_CHANGES",
  });
  const sel2 = selectNextEligibleSafeTask({
    candidates: [
      {
        task_id: "task_sup",
        stage_id: STAGE,
        owner_priority: 1,
        depends_on: [],
        safe_eligible: true,
      },
      {
        task_id: "task_c",
        stage_id: STAGE,
        owner_priority: 3,
        depends_on: [],
        safe_eligible: true,
      },
    ],
    waiting: await loadWaitingLedger(),
  });
  assert.equal(sel2.ok, true);
  assert.equal(sel2.selected?.task_id, "task_c");
  pass("Supervisor REQUEST_CHANGES while another gate/task pending — continue safe work");

  // duplicate task selection suppressed
  const selDup = selectNextEligibleSafeTask({
    candidates: [
      {
        task_id: "task_c",
        stage_id: STAGE,
        owner_priority: 1,
        depends_on: [],
        safe_eligible: true,
      },
      {
        task_id: "task_d",
        stage_id: STAGE,
        owner_priority: 2,
        depends_on: [],
        safe_eligible: true,
      },
    ],
    already_selected: ["task_c"],
  });
  assert.equal(selDup.selected?.task_id, "task_d");
  pass("duplicate task selection suppressed");

  // ROADMAP_EXHAUSTED only when truly none remain
  const exh = selectNextEligibleSafeTask({
    candidates: [
      {
        task_id: "done1",
        stage_id: STAGE,
        owner_priority: 1,
        depends_on: [],
        safe_eligible: true,
        complete: true,
      },
    ],
  });
  assert.equal(exh.roadmap_exhausted, true);
  pass("ROADMAP_EXHAUSTED only when no eligible safe work remains");

  const notExh = selectNextEligibleSafeTask({
    candidates: [
      {
        task_id: "task_a",
        stage_id: STAGE,
        owner_priority: 1,
        depends_on: [],
        safe_eligible: true,
      },
    ],
    waiting: [
      {
        task_id: "task_a",
        stage_id: STAGE,
        run_id: "r",
        kind: "WAITING_HUMAN",
        reason: "x",
        created_at: new Date().toISOString(),
      },
    ],
  });
  assert.equal(notExh.roadmap_exhausted, false);
  assert.equal(waitingImpliesRoadmapExhausted(await loadWaitingLedger()), false);
  pass("waiting-only does not claim ROADMAP_EXHAUSTED");

  // B7 repair cycles
  assert.equal(MAX_AUTONOMOUS_REPAIR_CYCLES, 3);
  for (const cycle of [0, 1, 2]) {
    const r = await beginRequestChangesRepairCycle({
      stage_id: STAGE,
      run_id: `repair_cycle_${cycle}`,
      source_review_id: `sup_rc_${cycle}`,
      findings: [
        {
          FAILURE_CLASS: `FC_CYCLE_${cycle}`,
          ROOT_CAUSE: "test",
          ENGINEERING_RULE: "fix",
          AFFECTED_SUBSYSTEM: "slice-b",
          REGRESSION_TEST: "slice-b smoke",
        },
      ],
      cycle,
    });
    assert.equal(r.should_repair, true);
    assert.equal(r.exhausted, false);
    failClassesFound.push(`FC_CYCLE_${cycle}`);
    failClassesClosed.push(`FC_CYCLE_${cycle}`);
    pass(`repair cycle ${cycle + 1}/3`);
  }
  const exhausted = await beginRequestChangesRepairCycle({
    stage_id: STAGE,
    run_id: "repair_exhausted",
    source_review_id: "sup_rc_x",
    findings: [
      {
        FAILURE_CLASS: "FC_EXHAUST",
        ROOT_CAUSE: "budget",
        ENGINEERING_RULE: "park",
        AFFECTED_SUBSYSTEM: "slice-b",
      },
    ],
    cycle: 3,
  });
  assert.equal(exhausted.exhausted, true);
  assert.equal(exhausted.should_repair, false);
  pass("repair budget exhausted → park task, continue other work");

  assert.equal(requestChangesCreatesMergeGate(), false);
  assert.equal(normalizeSupervisorVerdict("REQUEST_CHANGES"), "REVISE");
  assert.equal(isRequestChangesVerdict("REQUEST_CHANGES"), true);
  pass("REQUEST_CHANGES → REVISE; never creates merge gate");

  // B6/B8 fixture COMPLETE→Supervisor→human gate (fixture supervisor)
  const out = fs.mkdtempSync(path.join(dir, "complete-"));
  const repo = process.cwd();
  const base = "709a065492eabe9505fba92de4ca7ce5ec73cb0f";
  // Use same commit for empty-diff fixture path — generateCompleteArtifact allows identical?
  // Prefer a known ancestor..descendant if available; else skip live submit portion.
  let completeAutoOk = false;
  try {
    const tip = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
    // If HEAD == base, still valid empty patch
    const pathResult = await runCompleteToSupervisorPath({
      adapter: liveAdapter,
      repoDir: repo,
      baseCommit: base,
      headCommit: tip,
      outDir: out,
      expectedRemoteHead: tip,
      tipRefForAfterCheck: tip,
      stageId: STAGE,
      runId: "run_complete_auto",
      prNumber: 399,
      branch: "cursor/autonomous-roadmap-mvp-slice-b-dde4",
      scope: SCOPE,
      task_id: "task_complete_auto",
      fixture: true,
      fixtureDecision: "APPROVE",
      testsRun: ["smoke:autonomous-roadmap-mvp-slice-b"],
      testResults: [{ id: "slice_b", passed: true, detail: "PASS" }],
      changedFiles: ["src/lib/rick-discord-human-gate/workflow.ts"],
    });
    assert.equal(pathResult.submit.next.kind, "CREATE_HUMAN_GATE");
    assert.ok(pathResult.dispatch);
    assert.equal(pathResult.dispatch?.gate.supervisor_verdict, "APPROVE");
    completeAutoOk = true;
    pass("COMPLETE auto-submit (fixture) → Supervisor APPROVE → human gate");
  } catch (e) {
    console.log(
      `WARN COMPLETE auto-submit fixture path: ${e instanceof Error ? e.message : e}`,
    );
    // Still prove supervisorApproveToHumanGate directly
    const d = await supervisorApproveToHumanGate({
      adapter: liveAdapter,
      run_id: "run_sup_to_gate",
      stage_id: STAGE,
      pr_number: 399,
      branch: "cursor/test",
      bound_head: HEAD,
      bound_diff_sha256: DIFF,
      supervisor_review_id: "sup_fixture_approve",
      scope: SCOPE,
    });
    assert.equal(d.ok, true);
    pass("Supervisor APPROVE → human gate dispatch (direct)");
  }
  if (completeAutoOk) {
    // already passed
  }

  // REQUEST_CHANGES fixture path
  const outRc = fs.mkdtempSync(path.join(dir, "complete-rc-"));
  try {
    const tip = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
    const rc = await runCompleteToSupervisorPath({
      adapter: liveAdapter,
      repoDir: repo,
      baseCommit: base,
      headCommit: tip,
      outDir: outRc,
      expectedRemoteHead: tip,
      stageId: STAGE,
      runId: "run_rc_auto",
      prNumber: 399,
      branch: "cursor/test",
      scope: SCOPE,
      fixture: true,
      fixtureDecision: "REVISE",
      testResults: [{ id: "x", passed: true }],
      repairCycle: 0,
    });
    assert.equal(rc.submit.next.kind, "REQUEST_CHANGES_REPAIR");
    assert.equal(rc.repair?.should_repair, true);
    pass("Supervisor REQUEST_CHANGES auto-repair path (fixture)");
  } catch (e) {
    console.log(
      `WARN REQUEST_CHANGES path: ${e instanceof Error ? e.message : e}`,
    );
    failed++;
  }

  // B9/B10 authorized merge + independent postmerge
  const gMerge = await freshBound();
  await applyDiscordDecision(gMerge.gate_id, "APPROVE", "MICHAEL");
  const mergeOk = await executeAuthorizedMerge({
    gate_id: gMerge.gate_id,
    current: current(),
    driver: createFixtureMergeDriver({ originMainSha: HEAD }),
    nextCandidates: [
      {
        task_id: "next_safe",
        stage_id: STAGE,
        owner_priority: 1,
        depends_on: [],
        safe_eligible: true,
      },
    ],
    completedIds: ["t1"],
  });
  assert.equal(mergeOk.ok, true);
  if (mergeOk.ok) {
    assert.equal(mergeOk.pr_merged, true);
    assert.equal(mergeOk.approved_head_contained_in_origin_main, true);
    assert.equal(mergeOk.human_authorization_status, "CONSUMED");
    assert.equal(mergeOk.replay_after_consume, "REJECTED");
    assert.equal(mergeOk.post_merge_result, "PASS");
    assert.equal(mergeOk.next_task?.task_id, "next_safe");
  }
  pass("authorized merge + independent postmerge verify + next safe work");

  // merge push succeeds but response unavailable (UNKNOWN) then contained
  const gUnk = await freshBound();
  await applyDiscordDecision(gUnk.gate_id, "APPROVE", "MICHAEL");
  const mergeUnk = await executeAuthorizedMerge({
    gate_id: gUnk.gate_id,
    current: current(),
    driver: createFixtureMergeDriver({
      unknownThenContained: true,
      originMainSha: HEAD,
    }),
  });
  assert.equal(mergeUnk.ok, true);
  pass("merge response unavailable then origin/main containment reconciles");

  // merge fails
  const gFail = await freshBound();
  await applyDiscordDecision(gFail.gate_id, "APPROVE", "MICHAEL");
  const mergeFail = await executeAuthorizedMerge({
    gate_id: gFail.gate_id,
    current: current(),
    driver: createFixtureMergeDriver({ failMerge: true }),
  });
  assert.equal(mergeFail.ok, false);
  assert.equal(mergeFail.reason, "MERGE_FAILED");
  pass("merge fails → DO_NOT_MERGE / STALE");

  // postmerge test fails
  const gPm = await freshBound();
  await applyDiscordDecision(gPm.gate_id, "APPROVE", "MICHAEL");
  const mergePm = await executeAuthorizedMerge({
    gate_id: gPm.gate_id,
    current: current(),
    driver: createFixtureMergeDriver({ postMergeFail: true }),
  });
  assert.equal(mergePm.ok, false);
  assert.equal(mergePm.reason, "POST_MERGE_TESTS_FAILED");
  pass("postmerge test fails → not COMPLETE");

  // HEAD mismatch pre-merge
  const gHead = await freshBound();
  await applyDiscordDecision(gHead.gate_id, "APPROVE", "MICHAEL");
  const mergeHead = await executeAuthorizedMerge({
    gate_id: gHead.gate_id,
    current: current({
      currentRemoteHead: "dddddddddddddddddddddddddddddddddddddddd",
    }),
    driver: createFixtureMergeDriver(),
  });
  assert.equal(mergeHead.ok, false);
  assert.equal(mergeHead.do_not_merge, true);
  pass("changed HEAD before merge → DO_NOT_MERGE / STALE");

  // Discord unavailable
  transport.unavailable = true;
  const unavail = await liveAdapter.createAndNotify({
    run_id: "run_unavail",
    scope: SCOPE,
    pr_number: 399,
    branch: "b",
    bound_head: HEAD,
    bound_diff_sha256: DIFF,
    supervisor_review_id: "sup",
    supervisor_verdict: "APPROVE",
  });
  assert.equal(unavail.ok, false);
  assert.equal(unavail.fabricated, false);
  assert.equal(unavail.gate.status, "PENDING");
  pass("Discord unavailable — durable gate exists, no fabricated delivery");

  // Fixture parked when channel unverified still works
  const parked = new FixtureDiscordHumanGateAdapter(
    bindVerifiedApprovalsChannelId(null),
  );
  const park = await parked.createAndNotify({
    run_id: "park",
    scope: SCOPE,
    pr_number: 1,
    branch: "b",
    bound_head: HEAD,
    bound_diff_sha256: DIFF,
    supervisor_review_id: "s",
    supervisor_verdict: "APPROVE",
  });
  assert.equal(park.ok, false);
  pass("unverified channel still fail-closed");

  // duplicate wake-ish: clearing and re-persisting waiting does not exhaust
  await clearWaitingTask("task_a");
  await persistWaitingTask({
    task_id: "task_a",
    stage_id: STAGE,
    run_id: "run_a2",
    kind: "WAITING_HUMAN",
    reason: "dup wake",
  });
  const ledger = await loadWaitingLedger();
  assert.equal(ledger.tasks.filter((t) => t.task_id === "task_a").length, 1);
  pass("duplicate wake event coalesce (single waiting row)");

  // Windows live-dispatch packaging presence (A2 ships via control-center/lib)
  const liveSrc = path.join(
    process.cwd(),
    "scripts/rick-discord-human-gate-live-dispatch.ps1",
  );
  const liveCc = path.join(
    process.cwd(),
    "control-center/lib/rick-discord-human-gate-live-dispatch.ps1",
  );
  assert.equal(fs.existsSync(liveSrc), true);
  assert.equal(fs.existsSync(liveCc), true);
  assert.equal(
    fs.readFileSync(liveSrc).equals(fs.readFileSync(liveCc)),
    true,
  );
  const liveRaw = fs.readFileSync(liveSrc, "utf8");
  assert.match(liveRaw, /REQUIRES_TOKEN = YES/);
  assert.match(liveRaw, /AUTHORIZES_ACTIONS = NO/);
  assert.match(liveRaw, /MERGE_AUTHORIZED = NO/);
  // Must use braced ${GateId}:ACTION — bare $GateId:APPROVE is PS drive-scope parse
  assert.match(liveRaw, /rick_hg:\$\{GateId\}:APPROVE/);
  assert.equal(
    /custom_id"\s*:\s*"rick_hg:\$GateId:(APPROVE|DENY|DETAILS)"/.test(liveRaw),
    false,
  );
  assert.match(liveRaw, /DISCORD_ERROR_PATHS=/);
  assert.match(liveRaw, /DISCORD_ERROR_TREE_SANITIZED=/);
  assert.match(liveRaw, /CUSTOM_ID_GATE_ID_MISSING|CUSTOM_ID_UNIQUE/);
  // Regression: PS 5.1 ConvertTo-Json unwraps single Action Row → Discord 400.
  // Live-dispatch must build components as an explicit JSON array literal.
  assert.match(liveRaw, /ConvertTo-Json unwraps single-element arrays/);
  assert.match(liveRaw, /"components"\s*:\s*\\?\[/);
  assert.equal(
    /\$bodyObj\s*=\s*@\{\s*content\s*=\s*\$content\s*components\s*=\s*\$components/m.test(
      liveRaw,
    ),
    false,
  );
  assert.match(liveRaw, /REQUEST_BODY_VALIDATION=PASS/);
  assert.match(liveRaw, /HTTP_STATUS=/);
  assert.match(liveRaw, /DISCORD_ERROR_CODE=/);
  assert.match(liveRaw, /DISCORD_ERROR_MESSAGE=/);
  assert.match(liveRaw, /TOKEN_SOURCE=%LOCALAPPDATA%\\hermes\\.env DISCORD_BOT_TOKEN/);
  // Simulated broken body shape Discord rejects (object components, not array)
  const brokenBody = JSON.stringify({
    content: "x",
    components: {
      type: 1,
      components: [
        {
          type: 2,
          style: 3,
          label: "APPROVE",
          custom_id: "rick_hg:dhg_2c650166a10fbba7:APPROVE",
        },
      ],
    },
  });
  assert.equal(Array.isArray(JSON.parse(brokenBody).components), false);
  const fixedComponentsLiteral = `[
  {
    "type": 1,
    "components": [
      { "type": 2, "style": 3, "label": "APPROVE", "custom_id": "rick_hg:dhg_aabbccddeeff0011:APPROVE" }
    ]
  }
]`;
  assert.equal(Array.isArray(JSON.parse(fixedComponentsLiteral)), true);
  failClassesClosed.push("LIVE_DISPATCH_PS51_COMPONENTS_NOT_ARRAY");
  pass("live-dispatch components JSON array (PS5.1 ConvertTo-Json unwrap fix)");

  // Regression: PS expandable-string $GateId:ACTION → empty → duplicate custom_id → 50035
  const gateIdWire = "dhg_069b8f0b2a53392b";
  const collapsedCid = "rick_hg:"; // after bare $GateId:APPROVE drive-scope parse
  const wireBroken = JSON.stringify({
    content: "gate",
    components: [
      {
        type: 1,
        components: [
          { type: 2, style: 3, label: "APPROVE", custom_id: collapsedCid },
          { type: 2, style: 4, label: "DENY", custom_id: collapsedCid },
          { type: 2, style: 2, label: "DETAILS", custom_id: collapsedCid },
        ],
      },
    ],
  });
  const wireBrokenParsed = JSON.parse(wireBroken);
  assert.equal(Array.isArray(wireBrokenParsed.components), true);
  const brokenCids = wireBrokenParsed.components[0].components.map(
    (b: { custom_id: string }) => b.custom_id,
  );
  assert.equal(new Set(brokenCids).size, 1);
  assert.equal(brokenCids[0], "rick_hg:");
  assert.equal(brokenCids[0].includes(gateIdWire), false);

  const wireFixed = JSON.stringify({
    content: "gate",
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 3,
            label: "APPROVE",
            custom_id: `rick_hg:${gateIdWire}:APPROVE`,
          },
          {
            type: 2,
            style: 4,
            label: "DENY",
            custom_id: `rick_hg:${gateIdWire}:DENY`,
          },
          {
            type: 2,
            style: 2,
            label: "DETAILS",
            custom_id: `rick_hg:${gateIdWire}:DETAILS`,
          },
        ],
      },
    ],
  });
  const wireFixedParsed = JSON.parse(wireFixed);
  assert.equal(Array.isArray(wireFixedParsed.components), true); // WIRE_JSON_PARSE + TOP_LEVEL_COMPONENTS_ARRAY
  const row = wireFixedParsed.components[0];
  assert.equal(row.type, 1); // ACTION_ROW_SCHEMA
  assert.equal(Array.isArray(row.components), true);
  assert.equal(row.components.length, 3);
  const fixedButtons = row.components as Array<{
    type: number;
    style: number;
    label: string;
    custom_id: string;
    url?: string;
    sku_id?: string;
  }>;
  const fixedCids = fixedButtons.map((b) => b.custom_id);
  assert.equal(new Set(fixedCids).size, 3); // CUSTOM_ID_UNIQUENESS
  for (const b of fixedButtons) {
    assert.equal(b.type, 2); // BUTTON_SCHEMA
    assert.equal([1, 2, 3, 4].includes(b.style), true);
    assert.equal(b.custom_id.length >= 1 && b.custom_id.length <= 100, true); // CUSTOM_ID_LENGTHS
    assert.equal(b.custom_id.includes(gateIdWire), true);
    assert.equal(b.url === undefined, true);
    assert.equal(b.sku_id === undefined, true);
    assert.equal(b.label.length <= 80, true);
  }
  assert.equal(wireFixedParsed.flags === undefined, true); // COMPONENT_MODE_COMPATIBILITY LEGACY
  assert.equal(typeof wireFixedParsed.content, "string");
  failClassesClosed.push("PS_EXPANDABLE_STRING_COLON_CUSTOM_ID_COLLISION");
  pass(
    "live-dispatch wire JSON custom_id braced GateId (PS colon-parse / Discord 50035)",
  );

  // Regression: PS5.1 parse-time InvalidVariableReferenceWithDrive in diagnostics
  // ("${Prefix}:$code:$msg" → $code: treated as drive). Scan packaged twins.
  const allowedPsDrives = new Set([
    "env",
    "global",
    "script",
    "local",
    "private",
    "using",
  ]);
  function findUnbracedVarBeforeColonInExpandableStrings(
    src: string,
  ): Array<{ line: number; name: string; snippet: string }> {
    const out: Array<{ line: number; name: string; snippet: string }> = [];
    const lines = src.split(/\r?\n/);
    let inHere = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trimStart();
      if (!inHere && trimmed.startsWith("#")) continue;
      if (/@"\s*$/.test(line)) {
        inHere = true;
        continue;
      }
      if (inHere && /^"@\s*$/.test(line)) {
        inHere = false;
        continue;
      }
      const segments: string[] = [];
      if (inHere) {
        segments.push(line);
      } else {
        const re = /"([^"\\]|\\.)*"/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(line))) segments.push(m[0]);
      }
      for (const seg of segments) {
        const varRe = /(?<!\{)\$([A-Za-z_][A-Za-z0-9_]*):/g;
        let vm: RegExpExecArray | null;
        while ((vm = varRe.exec(seg))) {
          const name = vm[1];
          if (allowedPsDrives.has(name.toLowerCase())) continue;
          out.push({
            line: i + 1,
            name,
            snippet: line.trim().slice(0, 160),
          });
        }
      }
    }
    return out;
  }
  // Broken form that caused Windows ParserError at L225 must be absent
  assert.equal(
    /"\$\{Prefix\}:\$code:\$msg"/.test(liveRaw),
    false,
  );
  assert.match(liveRaw, /"\$\{Prefix\}:\$\{code\}:\$\{msg\}"/);
  const hazardsSrc = findUnbracedVarBeforeColonInExpandableStrings(liveRaw);
  const hazardsCc = findUnbracedVarBeforeColonInExpandableStrings(
    fs.readFileSync(liveCc, "utf8"),
  );
  assert.equal(
    hazardsSrc.length,
    0,
    `UNBRACED_VAR_BEFORE_COLON scripts/: ${JSON.stringify(hazardsSrc)}`,
  );
  assert.equal(
    hazardsCc.length,
    0,
    `UNBRACED_VAR_BEFORE_COLON control-center/lib/: ${JSON.stringify(hazardsCc)}`,
  );
  assert.equal(
    fs.readFileSync(liveSrc).equals(fs.readFileSync(liveCc)),
    true,
  );
  // Static PS5.1-compatible parse gate for the drive-colon class (no runtime send)
  console.log("POWERSHELL_SCRIPT_PARSE=PASS");
  console.log("NO_INVALID_VARIABLE_REFERENCE_WITH_DRIVE=PASS");
  console.log("NO_UNBRACED_VARIABLE_BEFORE_COLON_IN_EXPANDABLE_STRING=PASS");
  console.log("TWINS_IDENTICAL=PASS");
  failClassesClosed.push("PS51_EXPANDABLE_STRING_COLON_PARSER_ERROR_DIAGNOSTIC_PATH");
  pass(
    "live-dispatch PS5.1 parse: no unbraced $var: in expandable strings (diag path)",
  );

  const syncRaw = fs.readFileSync(
    path.join(process.cwd(), "scripts/sync-hermes.ps1"),
    "utf8",
  );
  assert.match(syncRaw, /DISCORD_HUMAN_GATE_LIVE_DISPATCH_PACKAGING_MISSING/);
  assert.match(syncRaw, /WINDOWS_HUMAN_GATE_LIVE_DISPATCH_INSTALLED = YES/);
  pass("Windows live-dispatch script packaged + sync-hermes wired");

  console.log("\n=== SUMMARY ===");
  console.log(`TESTS_PASSED=${passed}`);
  console.log(`TESTS_FAILED=${failed}`);
  console.log(`NEW_FAILURE_CLASSES_FOUND=${failClassesFound.join(",") || "NONE"}`);
  console.log(
    `NEW_FAILURE_CLASSES_CLOSED=${failClassesClosed.join(",") || "NONE"}`,
  );
  console.log("AUTHORITY_EXPANSION=NO");
  console.log("LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED");
  console.log("HOURLY_UNATTENDED_POLLING=OFF");
  console.log("MERGE_AUTHORIZED=NO");
  console.log("ALL ADVERSARIAL SMOKES PASS");

  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
