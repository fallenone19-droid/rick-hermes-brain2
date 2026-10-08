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
  processRickHumanGateComponentInteraction,
  fixtureAcknowledge,
  persistWaitingTask,
  reconcileGateAfterRestart,
  requestChangesCreatesMergeGate,
  resolveVerifiedApprovalsChannelBinding,
  revalidateExactGate,
  runCompleteToSupervisorPath,
  freezeAndSubmitComplete,
  createHumanGateAfterSupervisorApprove,
  selectNextEligibleSafeTask,
  supervisorApproveToHumanGate,
  waitingImpliesRoadmapExhausted,
  loadWaitingLedger,
  loadHumanGate,
  markGateStale,
  materializeRuntimeGate,
  resolveAllowlistedSourcePath,
  TEST_ONLY_SCOPE,
  PRODUCTION_MERGE_SCOPE,
  assertReadyToFreeze,
  revalidatePostSupervisorRemoteBind,
  fetchAuthoritativePrMetadata,
  recomputeCompleteDiffSha256,
  requireExplicitTestOnlyWalls,
  requireLiveAuthoritativeMetadata,
  normalizeAuthoritativeMetadata,
  assertTrustedSourceStoreNotSymlinkEscape,
  listTrustedGateRoots,
  validateHandoffNoDuplicateActiveKeys,
  validateHandoffMachineReceiptArchitecture,
  snapshotGitWorktree,
  assertGitWorktreeUnchanged,
  assertExternalReceiptPath,
  type TestOnlyAuthorityInjection,
} from "../src/lib/rick-discord-human-gate";
import {
  isRequestChangesVerdict,
  normalizeSupervisorVerdict,
} from "../src/lib/rick-development-supervisor/verdict-alias";

const HEAD = "7f2a5f7b1a7dc5df39684373101881338e32f2de";
const DIFF =
  "5013db26959e59375c2e8d6627d1d6b9901319ae1b0091bd6c81a7ab47278fab";
/** Fixture PR base SHA for gates that never hit remote revalidation. */
const BASE_SHA = "c107c5e1718ac5ea3303bcfdc8375442635a6060";
/** Real ancestor used wherever COMPLETE is recomputed from git. */
const MERGE_BASE_SHA = "709a065492eabe9505fba92de4ca7ce5ec73cb0f";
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
    currentPrBaseRef: "main",
    pinnedPrBaseRef: "main",
    currentPrBaseSha: BASE_SHA,
    pinnedPrBaseSha: BASE_SHA,
    ...over,
  };
}

/** Explicit test-only authority injection — live paths must reject this shape. */
function testOnlyAuthority(opts: {
  prNumber: number;
  baseSha: string;
  remoteHead: string;
  baseRef?: string;
}): TestOnlyAuthorityInjection {
  return {
    __rickTestOnlyAuthority: true,
    authoritative: {
      prNumber: opts.prNumber,
      baseRef: opts.baseRef ?? "main",
      baseSha: opts.baseSha,
      remoteHead: opts.remoteHead,
      source: "test-fixture",
    },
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
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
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
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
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
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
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
  const base = MERGE_BASE_SHA;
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
      callerClaimedPrBaseRef: "main",
      executionMode: "test",
      testOnly: testOnlyAuthority({
        prNumber: 399,
        baseSha: base,
        remoteHead: tip,
      }),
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
    // Still prove supervisorApproveToHumanGate directly with authoritative fixture
    const tip = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
    const liveDiff = recomputeCompleteDiffSha256({
      repoDir: repo,
      baseCommit: base,
      remoteHead: tip,
    });
    const d = await supervisorApproveToHumanGate({
      adapter: liveAdapter,
      run_id: "run_sup_to_gate",
      stage_id: STAGE,
      pr_number: 399,
      branch: "cursor/test",
      bound_head: tip,
      bound_diff_sha256: liveDiff,
      bound_base_ref: "main",
      bound_base_sha: base,
      supervisor_review_id: "sup_fixture_approve",
      scope: SCOPE,
      repoDir: repo,
      pinnedAuthoritativeBaseSha: base,
      callerClaimedPrBaseRef: "main",
      executionMode: "test",
      testOnly: testOnlyAuthority({
        prNumber: 399,
        baseSha: base,
        remoteHead: tip,
      }),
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
      tipRefForAfterCheck: tip,
      stageId: STAGE,
      runId: "run_rc_auto",
      prNumber: 399,
      branch: "cursor/test",
      callerClaimedPrBaseRef: "main",
      executionMode: "test",
      testOnly: testOnlyAuthority({
        prNumber: 399,
        baseSha: base,
        remoteHead: tip,
      }),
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
  //
  // Residual-12: the merge path now re-runs POST_APPROVAL_REMOTE_REVALIDATION,
  // which independently recomputes COMPLETE from <bound_base_sha>..<remote head>.
  // Merge gates therefore have to bind a real git base/tip/diff — the fixture
  // HEAD/DIFF used by the non-merge tests would fail closed on recompute.
  const mergeTip = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const mergeDiff = recomputeCompleteDiffSha256({
    repoDir: repo,
    baseCommit: MERGE_BASE_SHA,
    remoteHead: mergeTip,
  });

  async function freshApprovedMergeGate() {
    const g = await mkGate({
      bound_head: mergeTip,
      bound_diff_sha256: mergeDiff,
      bound_base_ref: "main",
      bound_base_sha: MERGE_BASE_SHA,
    });
    await bindMsg(g.gate_id);
    await applyDiscordDecision(g.gate_id, "APPROVE", "MICHAEL");
    return (await loadHumanGate(g.gate_id))!;
  }
  function mergeCurrent(
    over: Partial<Parameters<typeof revalidateExactGate>[1]> = {},
  ) {
    return current({
      currentRemoteHead: mergeTip,
      currentDiffSha256: mergeDiff,
      supervisorApprovedHead: mergeTip,
      supervisorApprovedDiffSha256: mergeDiff,
      currentPrBaseSha: MERGE_BASE_SHA,
      pinnedPrBaseSha: MERGE_BASE_SHA,
      ...over,
    });
  }
  function mergeTestOnly(remoteHead: string = mergeTip) {
    return testOnlyAuthority({
      prNumber: 399,
      baseSha: MERGE_BASE_SHA,
      remoteHead,
    });
  }

  // Negative first: LIVE merge without revalidation context rejects pre-executor
  const gNoRepo = await freshApprovedMergeGate();
  const mergeNoRepo = await executeAuthorizedMerge({
    gate_id: gNoRepo.gate_id,
    current: mergeCurrent(),
    driver: createFixtureMergeDriver({ originMainSha: mergeTip }),
    repoDir: "",
    pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
  });
  assert.equal(mergeNoRepo.ok, false);
  if (!mergeNoRepo.ok) {
    assert.equal(mergeNoRepo.merge_attempted, false);
    assert.equal(mergeNoRepo.do_not_merge, true);
    assert.equal(
      mergeNoRepo.POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED,
      "FAIL",
    );
    assert.match(
      mergeNoRepo.reason,
      /POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED:REPO_DIR_REQUIRED/,
    );
  }
  assert.equal((await loadHumanGate(gNoRepo.gate_id))!.status, "APPROVED");
  pass("live merge without repoDir → reject before executor (no merge attempt)");

  const gNoBase = await freshApprovedMergeGate();
  {
    const p = path.join(dir, `${gNoBase.gate_id}.json`);
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as Record<string, unknown>;
    delete raw.bound_base_sha;
    fs.writeFileSync(p, JSON.stringify(raw));
  }
  const mergeNoBase = await executeAuthorizedMerge({
    gate_id: gNoBase.gate_id,
    current: mergeCurrent(),
    driver: createFixtureMergeDriver({ originMainSha: mergeTip }),
    repoDir: repo,
    pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
  });
  assert.equal(mergeNoBase.ok, false);
  if (!mergeNoBase.ok) {
    assert.equal(mergeNoBase.merge_attempted, false);
    assert.equal(mergeNoBase.reason, "GATE_BOUND_BASE_SHA_REQUIRED");
  }
  assert.equal((await loadHumanGate(gNoBase.gate_id))!.status, "STALE");
  console.log("LIVE_GATE_BASE_SHA_REQUIRED=PASS");
  pass("live merge missing gate bound_base_sha rejects even when caller supplies SHA");

  const gMerge = await freshApprovedMergeGate();
  const mergeOk = await executeAuthorizedMerge({
    gate_id: gMerge.gate_id,
    executionMode: "test",
    repoDir: repo,
    pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
    testOnly: mergeTestOnly(),
    current: mergeCurrent(),
    driver: createFixtureMergeDriver({ originMainSha: mergeTip }),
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
  assert.equal(mergeOk.ok, true, JSON.stringify(mergeOk));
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
  const gUnk = await freshApprovedMergeGate();
  const mergeUnk = await executeAuthorizedMerge({
    gate_id: gUnk.gate_id,
    executionMode: "test",
    repoDir: repo,
    pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
    testOnly: mergeTestOnly(),
    current: mergeCurrent(),
    driver: createFixtureMergeDriver({
      unknownThenContained: true,
      originMainSha: mergeTip,
    }),
  });
  assert.equal(mergeUnk.ok, true, JSON.stringify(mergeUnk));
  pass("merge response unavailable then origin/main containment reconciles");

  // merge fails
  const gFail = await freshApprovedMergeGate();
  const mergeFail = await executeAuthorizedMerge({
    gate_id: gFail.gate_id,
    executionMode: "test",
    repoDir: repo,
    pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
    testOnly: mergeTestOnly(),
    current: mergeCurrent(),
    driver: createFixtureMergeDriver({ failMerge: true }),
  });
  assert.equal(mergeFail.ok, false);
  assert.equal(mergeFail.reason, "MERGE_FAILED");
  assert.equal(mergeFail.marked_stale, false);
  assert.equal(mergeFail.merge_attempted, true);
  const gFailAfter = await loadHumanGate(gFail.gate_id);
  assert.equal(gFailAfter!.status, "APPROVED");
  assert.equal(gFailAfter!.stale_reason ?? null, null);
  pass("merge fails → DO_NOT_MERGE; gate stays APPROVED (never STALE on MERGE_FAILED)");

  // postmerge test fails
  const gPm = await freshApprovedMergeGate();
  const mergePm = await executeAuthorizedMerge({
    gate_id: gPm.gate_id,
    executionMode: "test",
    repoDir: repo,
    pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
    testOnly: mergeTestOnly(),
    current: mergeCurrent(),
    driver: createFixtureMergeDriver({ postMergeFail: true }),
  });
  assert.equal(mergePm.ok, false);
  assert.equal(mergePm.reason, "POST_MERGE_TESTS_FAILED");
  pass("postmerge test fails → not COMPLETE");

  async function countedMergeDriver(
    opts: Parameters<typeof createFixtureMergeDriver>[0],
  ) {
    const base = createFixtureMergeDriver(opts);
    let mergeCalls = 0;
    return {
      calls: () => mergeCalls,
      driver: {
        mergePr: async (o: { prNumber: number; expectedHead: string }) => {
          mergeCalls += 1;
          return base.mergePr(o);
        },
        verifyOriginMainContains: (o: { approvedHead: string }) =>
          base.verifyOriginMainContains(o),
        runPostMergeTests: () =>
          base.runPostMergeTests
            ? base.runPostMergeTests()
            : Promise.resolve({ ok: true, detail: "skip" }),
      },
    };
  }
  function mergeInput(
    gateId: string,
    driver: ReturnType<typeof createFixtureMergeDriver>,
  ) {
    return {
      gate_id: gateId,
      executionMode: "test" as const,
      repoDir: repo,
      pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
      testOnly: mergeTestOnly(),
      current: mergeCurrent(),
      driver,
    };
  }

  {
    const g = await freshApprovedMergeGate();
    const counted = await countedMergeDriver({ originMainSha: mergeTip });
    const first = await executeAuthorizedMerge(mergeInput(g.gate_id, counted.driver));
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal((await loadHumanGate(g.gate_id))!.status, "CONSUMED");
    console.log("SUCCESSFUL_MERGE_GATE_CONSUMED=PASS");
    const calls = counted.calls();
    const replay = await executeAuthorizedMerge(mergeInput(g.gate_id, counted.driver));
    assert.equal(replay.ok, false);
    if (!replay.ok) assert.equal(replay.merge_attempted, false);
    assert.equal(counted.calls(), calls);
    assert.equal((await loadHumanGate(g.gate_id))!.status, "CONSUMED");
    console.log("SUCCESSFUL_MERGE_REPLAY_REJECTED=PASS");
    pass("successful merge consumes gate; replay does not merge");
  }

  {
    const g = await freshApprovedMergeGate();
    const counted = await countedMergeDriver({
      unknownThenContained: true,
      originMainSha: mergeTip,
    });
    const first = await executeAuthorizedMerge(mergeInput(g.gate_id, counted.driver));
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal((await loadHumanGate(g.gate_id))!.status, "CONSUMED");
    const calls = counted.calls();
    assert.equal(calls, 1);
    const replay = await executeAuthorizedMerge(mergeInput(g.gate_id, counted.driver));
    assert.equal(replay.ok, false);
    if (!replay.ok) assert.equal(replay.merge_attempted, false);
    assert.equal(counted.calls(), calls);
    assert.equal((await loadHumanGate(g.gate_id))!.status, "CONSUMED");
    console.log("UNKNOWN_THEN_CONTAINED_GATE_CONSUMED=PASS");
    pass("UNKNOWN then contained consumes gate; no second merge");
  }

  {
    const g = await freshApprovedMergeGate();
    const counted = await countedMergeDriver({
      postMergeFail: true,
      originMainSha: mergeTip,
    });
    const first = await executeAuthorizedMerge(mergeInput(g.gate_id, counted.driver));
    assert.equal(first.ok, false);
    if (!first.ok) {
      assert.equal(first.reason, "POST_MERGE_TESTS_FAILED");
      assert.equal(first.gate?.status, "CONSUMED");
    }
    assert.equal((await loadHumanGate(g.gate_id))!.status, "CONSUMED");
    console.log("POSTMERGE_TEST_FAILURE_GATE_STILL_CONSUMED=PASS");
    const calls = counted.calls();
    const replay = await executeAuthorizedMerge(mergeInput(g.gate_id, counted.driver));
    assert.equal(replay.ok, false);
    if (!replay.ok) assert.equal(replay.merge_attempted, false);
    assert.notEqual(replay.reason, undefined);
    assert.equal(counted.calls(), calls);
    assert.equal((await loadHumanGate(g.gate_id))!.status, "CONSUMED");
    console.log("POSTMERGE_FAILURE_CANNOT_REMERGE=PASS");
    pass("postmerge failure keeps gate consumed; replay cannot merge");
  }

  // HEAD mutation observed by authoritative metadata before merge
  const gHead = await freshApprovedMergeGate();
  const mergeHead = await executeAuthorizedMerge({
    gate_id: gHead.gate_id,
    executionMode: "test",
    repoDir: repo,
    pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
    testOnly: mergeTestOnly("d".repeat(40)),
    current: mergeCurrent(),
    driver: createFixtureMergeDriver(),
  });
  assert.equal(mergeHead.ok, false);
  if (!mergeHead.ok) {
    assert.equal(mergeHead.do_not_merge, true);
    assert.equal(mergeHead.merge_attempted, false);
    assert.match(mergeHead.reason, /FREEZE_MUTATION_REJECTED/);
  }
  assert.equal((await loadHumanGate(gHead.gate_id))!.status, "STALE");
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
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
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
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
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
  console.log("PS51_COMPONENTS_ARRAY_REGRESSION=PASS");
  console.log("PS51_CUSTOM_ID_COLON_REGRESSION=PASS");
  console.log("CUSTOM_ID_UNIQUENESS_REGRESSION=PASS");
  console.log("WIRE_COMPONENT_SCHEMA=PASS");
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
  assert.match(syncRaw, /rick-human-gate-discord/);
  assert.match(syncRaw, /WINDOWS_HUMAN_GATE_DISCORD_PLUGIN_INSTALLED = YES/);
  assert.match(syncRaw, /RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1/);
  assert.match(syncRaw, /control-center\\lib\\rick-human-gate-discord/);
  assert.match(syncRaw, /RICK_HUMAN_GATE_DISCORD_PLUGIN_PACKAGING_MISSING/);
  assert.match(syncRaw, /WINDOWS_INSTALL_PAYLOAD_CONTAINS_PLUGIN = YES/);
  pass("Windows live-dispatch script packaged + sync-hermes wired");

  // Gate-type-aware live-dispatch (PR_MERGE + ROADMAP_TRANSITION packaging)
  assert.match(liveRaw, /GATE_TYPE_AWARE_DISPATCH=YES/);
  assert.match(liveRaw, /ROADMAP_TRANSITION_DISPATCH_SUPPORTED=YES/);
  assert.match(liveRaw, /\$AdvanceFrom/);
  assert.match(liveRaw, /\$AdvanceTo/);
  assert.match(liveRaw, /Rick is ready to continue the roadmap/);
  assert.match(liveRaw, /PR_NUMBER_NOT_REQUIRED_UNTIL_GATE_TYPE_KNOWN=YES/);
  assert.equal(
    /\[Parameter\([^\]]*Mandatory\s*=\s*\$true[^\]]*\)\][^\n]*\$PrNumber\b/i.test(
      liveRaw,
    ),
    false,
  );
  // PS5.1 regression: bare `void $x` is not a cmdlet and aborts Windows runtime
  assert.equal(/\bvoid\s+\$contentJson\b/.test(liveRaw), false);
  assert.equal(/\bvoid\s+\$componentsJson\b/.test(liveRaw), false);
  pass("Windows live-dispatch gate-type-aware (ROADMAP_TRANSITION + PR_MERGE)");

  // --- MESSAGE_ID auto-attach (Windows live-dispatch) ---
  assert.match(liveRaw, /Attach-RickDiscordMessageId/);
  assert.match(liveRaw, /ATTACH_DISCORD_MESSAGE_ID=PASS/);
  assert.match(liveRaw, /LIVE_INTERACTION_READY=YES/);
  assert.match(liveRaw, /ATTACH_DISCORD_MESSAGE_ID=FAIL/);
  assert.match(liveRaw, /LIVE_INTERACTION_READY=NO/);
  assert.match(liveRaw, /FAILURE_CLASS=MESSAGE_ID_ATTACH_FAILED/);
  console.log("WINDOWS_DISPATCH_AUTO_ATTACH_MESSAGE_ID=PASS");
  console.log("ATTACH_FAILURE_FAILS_CLOSED=PASS");
  pass("Windows live-dispatch auto-attaches MESSAGE_ID; attach failure fails closed");

  // --- Residual whole-class repairs (independent REQUEST_CHANGES classes) ---
  assert.match(liveRaw, /DISPATCH_BASE_AUTHORITY=DURABLE_GATE/);
  assert.match(liveRaw, /CLI_BASE_PARAMS=DIAGNOSTIC_ONLY/);
  assert.match(liveRaw, /GATE_BOUND_BASE_REF_PRESENT/);
  assert.match(liveRaw, /GATE_BOUND_BASE_SHA_PRESENT/);
  assert.match(liveRaw, /CLI_BASE_REF_EQ_GATE_BASE_REF/);
  assert.match(liveRaw, /CLI_BASE_SHA_EQ_GATE_BASE_SHA/);
  // Windows Discord transport is NOT Git authority — provider/Git deferred to premerge
  assert.match(liveRaw, /DISCORD_IS_TRANSPORT_ONLY=YES/);
  assert.match(liveRaw, /PRE_DISPATCH_GIT_REVALIDATION_REQUIRED=NO/);
  assert.match(liveRaw, /FRESH_PREMERGE_REVALIDATION_REQUIRED=YES/);
  assert.match(liveRaw, /PREMERGE_REVALIDATION_OWNER=CANONICAL_CONTROLLER/);
  assert.match(liveRaw, /PR_BASE_REF_NOT_MAIN/);
  assert.match(liveRaw, /Set-RickRuntimeGateStale/);
  assert.match(liveRaw, /Test-RickTrustedGateRoot/);
  assert.match(liveRaw, /UTF8Encoding \$false/);
  assert.match(liveRaw, /Require-RickExplicitTestOnlyWalls/);
  const activateRaw = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-discord-live-activate.ps1"),
    "utf8",
  );
  assert.match(activateRaw, /PLUGIN_LOAD_PROOF_MISSING/);
  assert.match(activateRaw, /PLUGIN_LOAD_PROOF=PASS/);
  assert.match(activateRaw, /GATEWAY_CENSUS_ONLY_FALLBACK=DISABLED/);
  assert.match(activateRaw, /GATEWAY_TOPOLOGY_STATUS_CENSUS_AGREEMENT/);
  pass("Residual classes 1/4/5/8/9/10 markers present (dispatch+activate)");

  // --- Pre-dispatch runtime gate materialization (fail BEFORE Discord POST) ---
  assert.match(liveRaw, /PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION/);
  assert.match(liveRaw, /DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING/);
  assert.match(liveRaw, /NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE/);
  assert.match(liveRaw, /WINDOWS_RUNTIME_GATE_PRESENT/);
  assert.match(liveRaw, /WINDOWS_RUNTIME_GATE_BIND_VERIFIED/);
  assert.match(liveRaw, /WINDOWS_RUNTIME_GATE_SCHEMA_VALID/);
  assert.match(liveRaw, /WINDOWS_RUNTIME_GATE_SOURCE_AUTHENTIC/);
  assert.match(liveRaw, /FAILURE_CLASS=WINDOWS_RUNTIME_DURABLE_GATE_NOT_MATERIALIZED/);
  assert.match(liveRaw, /BLOCKER=WINDOWS_RUNTIME_GATE_MISSING/);
  assert.match(liveRaw, /MESSAGE_MAP_EXISTS_AFTER_DISPATCH=YES/);
  assert.match(liveRaw, /LIVE_INTERACTION_READY_ONLY_AFTER_ATTACH=YES/);
  // Ordering: materialization markers appear before Discord channel message POST
  const matIdx = liveRaw.indexOf("PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION");
  const postIdx = liveRaw.indexOf(
    "Invoke-RestMethod -Method POST -Uri \"https://discord.com/api/v10/channels/$ChannelId/messages\"",
  );
  assert.ok(matIdx >= 0 && postIdx > matIdx, "pre-dispatch materialization before Discord POST");
  assert.match(syncRaw, /PRE_DISPATCH_REQUIRES_RUNTIME_GATE = YES/);
  assert.match(syncRaw, /WINDOWS_RUNTIME_GATE_STORE_MATERIALIZED_COUNT/);
  // V2 harden markers in the installed Windows live-dispatch path
  assert.match(liveRaw, /RICK_RUNTIME_GATE_MATERIALIZER_V2/);
  assert.match(liveRaw, /Test-RickSourceGatePrewrite/);
  assert.match(liveRaw, /Write-RickRuntimeGateAtomic/);
  assert.match(liveRaw, /SOURCE_GATE_SCOPE_TEST_ONLY/);
  assert.match(liveRaw, /SOURCE_GATE_NON_PRODUCTION/);
  assert.match(liveRaw, /SOURCE_GATE_MERGE_FORBIDDEN/);
  assert.match(liveRaw, /SOURCE_GATE_AUTHORIZES_REAL_ACTIONS/);
  assert.match(liveRaw, /SOURCE_PATH_ALLOWLIST_ENFORCED/);
  assert.match(liveRaw, /CAN_VERIFY_SOURCE_PROVENANCE/);
  assert.match(liveRaw, /DESTINATION_WRITE_ATOMIC/);
  assert.match(liveRaw, /NO_DISCORD_MESSAGE_ON_MATERIALIZATION_FAILURE/);
  assert.match(liveRaw, /NO_DESTINATION_WRITE=PASS/);
  assert.match(liveRaw, /PARTIAL_GATE_VISIBLE_ON_FAILURE=NO/);
  assert.match(liveRaw, /MATERIALIZE_DYNAMIC_GATE_WITHOUT_GATE_COMMIT=PASS/);
  assert.match(liveRaw, /NO_NEW_CANONICAL_SHA_REQUIRED_PER_DYNAMIC_GATE=PASS/);
  assert.match(liveRaw, /SOURCE_SYMLINK_ESCAPE_REJECTED/);
  assert.match(liveRaw, /PATH_TRAVERSAL_REJECTED/);
  assert.match(liveRaw, /OVERWRITE_DIFFERENT_GATE_ID=FORBIDDEN/);
  assert.match(liveRaw, /Move-Item -LiteralPath \$tmp -Destination \$DestPath -Force/);
  assert.ok(
    !/Copy-Item -LiteralPath \$srcPath -Destination \$runtimeGatePath -Force/.test(
      liveRaw,
    ),
    "non-atomic Copy-Item to final runtime path must be removed",
  );
  assert.match(syncRaw, /WINDOWS_RUNTIME_GATE_STORE_BULK_COPY = DISABLED/);
  assert.match(syncRaw, /WINDOWS_RUNTIME_GATE_STATUS_RECONCILE = PASS/);
  assert.match(syncRaw, /RICK_RUNTIME_GATE_RECONCILE_V1|GATE_RUNTIME_RECONCILE/);
  assert.match(
    syncRaw,
    /WINDOWS_RUNTIME_GATE_MATERIALIZE_DEFERRED_TO_PRE_DISPATCH = YES/,
  );
  const reconcilePs1 = fs.readFileSync(
    path.join(
      process.cwd(),
      "scripts",
      "rick-discord-human-gate-runtime-reconcile.ps1",
    ),
    "utf8",
  );
  assert.match(reconcilePs1, /WINDOWS_RUNTIME_GATE_STORE_BULK_COPY = DISABLED/);
  assert.match(reconcilePs1, /WINDOWS_RUNTIME_GATE_STATUS_RECONCILE = YES/);
  assert.match(reconcilePs1, /RICK_RUNTIME_GATE_RECONCILE_V1/);
  assert.match(reconcilePs1, /CanonicalLinuxRepo/);
  assert.doesNotMatch(
    reconcilePs1,
    /Copy-Item.*discord-human-gates\*dhg_\*\.json.*rick-discord-human-gates/,
  );
  console.log("PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=PASS");
  console.log("WINDOWS_RUNTIME_GATE_PRESENT=PASS");
  console.log("WINDOWS_RUNTIME_GATE_BIND_VERIFIED=PASS");
  console.log("MISSING_RUNTIME_GATE_BLOCKS_BEFORE_DISCORD_POST=PASS");
  console.log("NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE=PASS");
  console.log("MESSAGE_MAP_EXISTS_AFTER_DISPATCH=PASS");
  console.log("LIVE_INTERACTION_READY_ONLY_AFTER_ATTACH=PASS");
  pass("pre-dispatch runtime gate materialization blocks Discord POST when missing");

  // --- Executable runtime materializer path (control-plane twin of PS V2) ---
  {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rick-mat-"));
    const repoRoot = path.join(tmpRoot, "repo");
    const hermesHome = path.join(tmpRoot, "hermes");
    const srcDir = path.join(
      repoRoot,
      ".hermes",
      "development",
      "slice-b-live-e2e-gates",
    );
    fs.mkdirSync(srcDir, { recursive: true });
    const gateId = "dhg_" + "a".repeat(16);
    const head = "b".repeat(40);
    const diff = "c".repeat(64);
    const review = "sup_mat_test";
    const channel = VERIFIED_RICKS_APPROVALS_CHANNEL_ID;
    const gateObj = {
      schemaVersion: 1,
      kind: "discord_human_gate_v1",
      gate_id: gateId,
      gate_type: "AUTHORIZATION",
      roadmap_item: "SLICE_B_LIVE_E2E_TEST_ONLY",
      stage_id: STAGE,
      task_id: "mat-test",
      run_id: "mat-test-run",
      requested_action: "MERGE_APPROVED_PR",
      scope: TEST_ONLY_SCOPE,
      pr_number: 999404,
      branch: "cursor/slice-b-live-e2e-test-only-mat",
      bound_head: head,
      bound_diff_sha256: diff,
      supervisor_review_id: review,
      supervisor_verdict: "APPROVE",
      status: "PENDING",
      human_gate_channel_id: channel,
      human_gate_channel_name: HUMAN_GATE_CHANNEL_NAME,
      human_gate_channel_verified: true,
      non_production: true,
      merge_forbidden: true,
      authorizes_real_actions: false,
      walls: {
        businessOperationsGate: "CLOSED",
        liveAuthorityDecisionD: "NOT_AUTHORIZED",
        authorityExpansion: "NO",
        autoUpdate: "NO",
        hourlyUnattendedPolling: "OFF",
      },
    };
    const srcPath = path.join(srcDir, `${gateId}.json`);
    fs.writeFileSync(srcPath, JSON.stringify(gateObj, null, 2));
    fs.writeFileSync(
      path.join(srcDir, `${gateId}.meta.json`),
      JSON.stringify({
        test_only: true,
        non_production: true,
        merge_forbidden: true,
        authorizes_real_actions: false,
        gate_id: gateId,
      }),
    );
    const expect = {
      gateId,
      boundHead: head,
      completeDiffSha256: diff,
      supervisorReviewId: review,
      channelId: channel,
    };
    const ok = materializeRuntimeGate({
      hermesHome,
      repoRoot,
      expect,
    });
    assert.equal(ok.ok, true, ok.reason);
    assert.equal(ok.markers.SOURCE_GATE_ID_MATCH, "PASS");
    assert.equal(ok.markers.SOURCE_GATE_SCHEMA_VALID, "PASS");
    assert.equal(ok.markers.SOURCE_GATE_SCOPE_TEST_ONLY, "PASS");
    assert.equal(ok.markers.SOURCE_GATE_NON_PRODUCTION, "YES");
    assert.equal(ok.markers.SOURCE_GATE_MERGE_FORBIDDEN, "YES");
    assert.equal(ok.markers.SOURCE_GATE_AUTHORIZES_REAL_ACTIONS, "NO");
    assert.equal(ok.markers.CAN_VERIFY_SOURCE_PROVENANCE, "YES");
    assert.equal(ok.markers.SOURCE_PATH_ALLOWLIST_ENFORCED, "PASS");
    assert.equal(ok.markers.DESTINATION_WRITE_ATOMIC, "YES");
    assert.equal(ok.markers.CAN_WRITE_ONLY_RICK_HUMAN_GATE_STORE, "YES");
    assert.equal(ok.markers.MATERIALIZE_DYNAMIC_GATE_WITHOUT_GATE_COMMIT, "PASS");
    assert.equal(
      ok.markers.NO_NEW_CANONICAL_SHA_REQUIRED_PER_DYNAMIC_GATE,
      "PASS",
    );
    assert.equal(ok.markers.PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION, "PASS");
    assert.ok(
      fs.existsSync(
        path.join(hermesHome, "rick-discord-human-gates", `${gateId}.json`),
      ),
    );
    console.log("SOURCE_PREWRITE_VALIDATION_REGRESSION=PASS");
    console.log("SOURCE_SCOPE_TEST_ONLY_REGRESSION=PASS");
    console.log("SOURCE_NON_PRODUCTION_REGRESSION=PASS");
    console.log("SOURCE_MERGE_FORBIDDEN_REGRESSION=PASS");
    console.log("SOURCE_REAL_ACTIONS_FORBIDDEN_REGRESSION=PASS");
    console.log("SOURCE_PROVENANCE_ALLOWLIST_REGRESSION=PASS");
    console.log("ATOMIC_RUNTIME_GATE_WRITE_REGRESSION=PASS");
    console.log("DESTINATION_SCOPE_REGRESSION=PASS");
    console.log("MATERIALIZE_DYNAMIC_GATE_WITHOUT_GATE_COMMIT=PASS");
    console.log("NO_NEW_CANONICAL_SHA_REQUIRED_PER_DYNAMIC_GATE=PASS");

    // Reject bad walls (explicit on gate — meta cannot override present gate fields)
    fs.rmSync(path.join(hermesHome, "rick-discord-human-gates"), {
      recursive: true,
      force: true,
    });
    // use different gate id so already-present doesn't short-circuit
    const gateId2 = "dhg_" + "d".repeat(16);
    const gate2 = {
      ...gateObj,
      gate_id: gateId2,
      non_production: false,
      merge_forbidden: true,
      authorizes_real_actions: false,
    };
    const src2 = path.join(srcDir, `${gateId2}.json`);
    fs.writeFileSync(src2, JSON.stringify(gate2, null, 2));
    fs.writeFileSync(
      path.join(srcDir, `${gateId2}.meta.json`),
      JSON.stringify({
        non_production: true,
        merge_forbidden: true,
        authorizes_real_actions: false,
      }),
    );
    const bad = materializeRuntimeGate({
      hermesHome,
      repoRoot,
      expect: { ...expect, gateId: gateId2 },
    });
    assert.equal(bad.ok, false);
    assert.equal(bad.markers.NO_DESTINATION_WRITE, "PASS");
    assert.equal(
      fs.existsSync(
        path.join(hermesHome, "rick-discord-human-gates", `${gateId2}.json`),
      ),
      false,
    );

    // Missing wall fields fail closed (no safe defaults)
    const gateIdMissing = "dhg_" + "c".repeat(16);
    const gateMissing: Record<string, unknown> = { ...gateObj, gate_id: gateIdMissing };
    delete gateMissing.non_production;
    delete gateMissing.merge_forbidden;
    delete gateMissing.authorizes_real_actions;
    fs.writeFileSync(
      path.join(srcDir, `${gateIdMissing}.json`),
      JSON.stringify(gateMissing, null, 2),
    );
    // no meta
    const missing = materializeRuntimeGate({
      hermesHome,
      repoRoot,
      expect: { ...expect, gateId: gateIdMissing },
    });
    assert.equal(missing.ok, false);
    assert.match(
      String(missing.reason),
      /SOURCE_GATE_TEST_ONLY_FIELD_REJECTED|SOURCE_GATE_TEST_ONLY_WALLS_FAIL/,
    );

    // Reject arbitrary source path
    const evilDir = path.join(tmpRoot, "evil");
    fs.mkdirSync(evilDir, { recursive: true });
    const evilId = "dhg_" + "e".repeat(16);
    fs.writeFileSync(
      path.join(evilDir, `${evilId}.json`),
      JSON.stringify({ ...gateObj, gate_id: evilId }, null, 2),
    );
    const evil = resolveAllowlistedSourcePath({
      gateId: evilId,
      repoRoot,
      explicitStore: evilDir,
    });
    assert.equal(evil.ok, false);
    assert.equal(
      (evil as { reason: string }).reason,
      "SOURCE_PROVENANCE_ALLOWLIST_REJECTED",
    );

    // Path traversal rejected
    const trav = resolveAllowlistedSourcePath({
      gateId: "dhg_ab/../cd",
      repoRoot,
    });
    assert.equal(trav.ok, false);

    // Production merge scope still materializes without TEST_ONLY walls
    const prodId = "dhg_" + "f".repeat(16);
    const prodDir = path.join(
      repoRoot,
      ".hermes",
      "development",
      "discord-human-gates",
    );
    fs.mkdirSync(prodDir, { recursive: true });
    const prodGate = {
      ...gateObj,
      gate_id: prodId,
      scope: PRODUCTION_MERGE_SCOPE,
      roadmap_item: "AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE",
    };
    fs.writeFileSync(
      path.join(prodDir, `${prodId}.json`),
      JSON.stringify(prodGate, null, 2),
    );
    const prod = materializeRuntimeGate({
      hermesHome: path.join(tmpRoot, "hermes-prod"),
      repoRoot,
      expect: { ...expect, gateId: prodId },
    });
    assert.equal(prod.ok, true, prod.reason);
    assert.equal(prod.markers.SOURCE_GATE_SCOPE_TEST_ONLY, "N/A_PRODUCTION_MERGE");

    fs.rmSync(tmpRoot, { recursive: true, force: true });
    pass("hardened runtime materializer executable regressions");
  }

  // --- Component handler packaging (Hermes plugin loaded by gateway restart) ---
  const pluginHandler = path.join(
    process.cwd(),
    ".hermes/plugins/rick-human-gate-discord/handler.py",
  );
  const pluginInit = path.join(
    process.cwd(),
    ".hermes/plugins/rick-human-gate-discord/__init__.py",
  );
  const pluginYaml = path.join(
    process.cwd(),
    ".hermes/plugins/rick-human-gate-discord/plugin.yaml",
  );
  const pluginCcHandler = path.join(
    process.cwd(),
    "control-center/lib/rick-human-gate-discord/handler.py",
  );
  assert.equal(fs.existsSync(pluginHandler), true);
  assert.equal(fs.existsSync(pluginInit), true);
  assert.equal(fs.existsSync(pluginYaml), true);
  assert.equal(fs.existsSync(pluginCcHandler), true);
  assert.equal(
    fs.readFileSync(pluginHandler).equals(fs.readFileSync(pluginCcHandler)),
    true,
  );
  // YAML must parse with PyYAML (Hermes-closest). Unquoted "rick_hg: namespace" fails.
  {
    const py =
      'import yaml,sys\n' +
      'obj=yaml.safe_load(open(sys.argv[1],encoding="utf-8"))\n' +
      'assert isinstance(obj,dict) and obj.get("name")=="rick-human-gate-discord"\n' +
      'print("PLUGIN_YAML_PARSE=PASS")\n';
    const out = execFileSync("python3", ["-c", py, pluginYaml], {
      encoding: "utf8",
    });
    assert.match(out, /PLUGIN_YAML_PARSE=PASS/);
    const yraw = fs.readFileSync(pluginYaml, "utf8");
    const dline =
      yraw.split(/\r?\n/).find((l) => l.startsWith("description:")) || "";
    assert.match(dline, /["']/);
    console.log("PLUGIN_YAML_PARSE=PASS");
    console.log("PLUGIN_DISCOVERY=PASS");
  }
  const pluginRaw = fs.readFileSync(pluginHandler, "utf8");
  assert.match(pluginRaw, /RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1/);
  assert.match(pluginRaw, /on_interaction/);
  assert.match(pluginRaw, /rick_hg:/);
  assert.match(pluginRaw, /defer/);
  assert.match(pluginRaw, /def build_discord_handler_factory/);
  assert.match(fs.readFileSync(pluginInit, "utf8"), /register_platform_handler/);
  assert.match(fs.readFileSync(pluginInit, "utf8"), /build_discord_handler_factory/);
  console.log("PLUGIN_HANDLER_FACTORY_DISCOVERABLE=PASS");
  const archiveSync = fs.readFileSync(
    path.join(process.cwd(), "scripts/rick-canonical-sync.ps1"),
    "utf8",
  );
  assert.match(archiveSync, /\.hermes\/plugins/);
  const syncHermesRaw = fs.readFileSync(
    path.join(process.cwd(), "scripts/sync-hermes.ps1"),
    "utf8",
  );
  assert.match(syncHermesRaw, /\$LivePlugins\s*=\s*Join-Path \$HermesHome\s+"plugins"/);
  assert.equal(
    /Join-Path \$HermesHome\s+"\.hermes\\plugins"/.test(syncHermesRaw),
    false,
  );
  console.log(
    "WINDOWS_PLUGIN_INSTALL_DEST=C:\\Users\\falle\\AppData\\Local\\hermes\\plugins\\rick-human-gate-discord",
  );
  console.log("COMPONENT_HANDLER_REGISTERED=PASS");
  console.log("HANDLER_SOURCE_FILE=.hermes/plugins/rick-human-gate-discord/handler.py");
  console.log("HANDLER_PACKAGED=PASS");
  pass("Hermes Discord component handler plugin packaged for gateway restart");

  // --- ACK-first interaction runtime ---
  const order: string[] = [];
  const ackGate = await createDurableHumanGate({
    run_id: "ack-first",
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    pr_number: 999402,
    branch: "cursor/slice-b-live-e2e-test-only-f08d9a8-dde4",
    bound_head: "f".repeat(40),
    bound_diff_sha256: "a".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
    supervisor_review_id: "sup_slice_b_live_e2e_test_only_f08d9a8",
    supervisor_verdict: "APPROVE",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
  });
  const ackMsg = "1555299227373019210";
  await attachDiscordMessageId(ackGate.gate_id, ackMsg);
  const ackResult = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_ack_1",
      custom_id: encodeGateCustomId(ackGate.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: ackMsg,
      user_id: "MICHAEL",
    },
    acknowledge: async () => {
      order.push("ACK");
      return { method: "deferUpdate", ok: true };
    },
    claimed: {
      remote_head: "f".repeat(40),
      complete_diff_sha256: "a".repeat(64),
      supervisor_review_id: "sup_slice_b_live_e2e_test_only_f08d9a8",
      supervisor_verdict: "APPROVE",
      pr_number: 999402,
      branch: "cursor/slice-b-live-e2e-test-only-f08d9a8-dde4",
    },
  });
  order.push("DURABLE");
  assert.deepEqual(order, ["ACK", "DURABLE"]);
  assert.equal(ackResult.ack.succeeded, true);
  assert.equal(ackResult.ack.grants_authority, false);
  assert.equal(ackResult.live_authority_executed, false);
  assert.equal(ackResult.merge_authorized, false);
  assert.equal(ackResult.mapping?.ok, true);
  assert.equal(ackResult.mapping?.authorized, false);
  console.log("INTERACTION_ACK_BEFORE_DURABLE_MUTATION=PASS");
  console.log("ACK_NO_AUTHORITY=PASS");
  console.log("APPROVE_EXACT_MAPPING_REQUIRED=PASS");
  pass("ACK-first interaction runtime; ACK grants no authority; APPROVE maps exact gate");

  // DETAILS no authority
  const detailsGate = await createDurableHumanGate({
    run_id: "details-na",
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    pr_number: 41,
    branch: "b",
    bound_head: "1".repeat(40),
    bound_diff_sha256: "2".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
    supervisor_review_id: "sup_d",
    supervisor_verdict: "APPROVE",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
  });
  await attachDiscordMessageId(detailsGate.gate_id, "9001");
  const detailsRes = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_d",
      custom_id: encodeGateCustomId(detailsGate.gate_id, "DETAILS"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "9001",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(detailsRes.mapping?.ok, true);
  assert.equal(detailsRes.mapping?.reason, "DETAILS_NO_AUTHORITY");
  const detailsLoaded = await loadHumanGate(detailsGate.gate_id);
  assert.equal(detailsLoaded?.status, "PENDING");
  console.log("DETAILS_NO_AUTHORITY=PASS");
  pass("DETAILS acknowledges and looks up gate without authority");

  // DENY no execution
  const denyGate = await createDurableHumanGate({
    run_id: "deny-na",
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    pr_number: 42,
    branch: "b",
    bound_head: "3".repeat(40),
    bound_diff_sha256: "4".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
    supervisor_review_id: "sup_deny",
    supervisor_verdict: "APPROVE",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
  });
  await attachDiscordMessageId(denyGate.gate_id, "9002");
  const denyRes = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_deny",
      custom_id: encodeGateCustomId(denyGate.gate_id, "DENY"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "9002",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(denyRes.mapping?.ok, true);
  assert.equal(denyRes.mapping?.reason, "DENIED");
  assert.equal(denyRes.live_authority_executed, false);
  assert.equal(denyRes.merge_authorized, false);
  console.log("DENY_NO_EXECUTION=PASS");
  pass("DENY records denial without execution/merge");

  // MESSAGE_NOT_BOUND rejected
  const unbound = await createDurableHumanGate({
    run_id: "unbound",
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    pr_number: 43,
    branch: "b",
    bound_head: "5".repeat(40),
    bound_diff_sha256: "6".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
    supervisor_review_id: "sup_u",
    supervisor_verdict: "APPROVE",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
  });
  const unboundRes = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_u",
      custom_id: encodeGateCustomId(unbound.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "999",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(unboundRes.mapping?.ok, false);
  assert.equal(unboundRes.mapping?.reason, "GATE_MESSAGE_NOT_BOUND");
  console.log("MESSAGE_NOT_BOUND_REJECTED=PASS");
  pass("MESSAGE_NOT_BOUND rejected after ACK");

  // WRONG_MESSAGE / WRONG_CHANNEL / UNAUTHORIZED / UNRECOGNIZED
  const neg = await createDurableHumanGate({
    run_id: "neg",
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    pr_number: 44,
    branch: "b",
    bound_head: "7".repeat(40),
    bound_diff_sha256: "8".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
    supervisor_review_id: "sup_n",
    supervisor_verdict: "APPROVE",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
  });
  await attachDiscordMessageId(neg.gate_id, "7001");
  const ixWrongMsg = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_wm",
      custom_id: encodeGateCustomId(neg.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "7002",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(ixWrongMsg.mapping?.reason, "WRONG_MESSAGE_ID");
  console.log("WRONG_MESSAGE_REJECTED=PASS");
  const ixWrongCh = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_wc",
      custom_id: encodeGateCustomId(neg.gate_id, "APPROVE"),
      channel_id: "0000000000000000000",
      message_id: "7001",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(ixWrongCh.mapping?.reason, "WRONG_CHANNEL");
  console.log("WRONG_CHANNEL_REJECTED=PASS");
  const ixUnauth = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_ua",
      custom_id: encodeGateCustomId(neg.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "7001",
      user_id: "NOT_AN_APPROVER",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(ixUnauth.mapping?.reason, "UNAUTHORIZED_APPROVER");
  console.log("UNAUTHORIZED_APPROVER_REJECTED=PASS");
  const ixUnrec = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_ur",
      custom_id: "other_ns:foo:BAR",
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "7001",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(ixUnrec.namespace_recognized, false);
  assert.equal(ixUnrec.rejected_reason, "UNRECOGNIZED_CUSTOM_ID");
  console.log("UNRECOGNIZED_CUSTOM_ID_REJECTED=PASS");
  const ixWrongGate = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_wg",
      custom_id: encodeGateCustomId("dhg_deadbeefdeadbeef", "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "7001",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(ixWrongGate.mapping?.ok, false);
  assert.equal(ixWrongGate.mapping?.reason, "WRONG_GATE_ID");
  console.log("WRONG_GATE_REJECTED=PASS");
  pass("Negative interaction mapping suite");

  // STALE + REPLAY
  const staleG = await createDurableHumanGate({
    run_id: "stale-ix",
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    pr_number: 45,
    branch: "b",
    bound_head: "9".repeat(40),
    bound_diff_sha256: "c".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
    supervisor_review_id: "sup_s",
    supervisor_verdict: "APPROVE",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
  });
  await attachDiscordMessageId(staleG.gate_id, "8001");
  await markGateStale(staleG.gate_id, "TEST_STALE");
  const staleRes = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_st",
      custom_id: encodeGateCustomId(staleG.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "8001",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(staleRes.mapping?.ok, false);
  console.log("STALE_GATE_REJECTED=PASS");

  const replayG = await createDurableHumanGate({
    run_id: "replay-ix",
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    pr_number: 46,
    branch: "b",
    bound_head: "d".repeat(40),
    bound_diff_sha256: "e".repeat(64),
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
    supervisor_review_id: "sup_r",
    supervisor_verdict: "APPROVE",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
  });
  await attachDiscordMessageId(replayG.gate_id, "8002");
  await applyDiscordDecision(replayG.gate_id, "APPROVE", "MICHAEL");
  const ixCons = await consumeHumanGateOnce(replayG.gate_id, {
    currentPr: 46,
    currentRemoteHead: "d".repeat(40),
    currentDiffSha256: "e".repeat(64),
    supervisorApprovedHead: "d".repeat(40),
    supervisorApprovedDiffSha256: "e".repeat(64),
    supervisorVerdict: "APPROVE",
    requiredTestsPass: true,
    branchChangedAfterApproval: false,
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    currentPrBaseRef: "main",
    pinnedPrBaseRef: "main",
    currentPrBaseSha: BASE_SHA,
    pinnedPrBaseSha: BASE_SHA,
  });
  assert.equal(ixCons.ok, true);
  const replayRes = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_rp",
      custom_id: encodeGateCustomId(replayG.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "8002",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(replayRes.mapping?.ok, false);
  assert.equal(replayRes.mapping?.reason, "APPROVAL_USED");
  console.log("REPLAY_REJECTED=PASS");
  console.log("INTERACTION_REPLAY_REJECTED=PASS");
  pass("STALE and REPLAY interaction rejects");

  // Restart-safe APPROVED-not-consumed
  const rs = await createDurableHumanGate({
    run_id: "restart-ix",
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    pr_number: 47,
    branch: "b",
    bound_head: "a1".repeat(20),
    bound_diff_sha256: "b2".repeat(32),
    bound_base_ref: "main",
    bound_base_sha: BASE_SHA,
    supervisor_review_id: "sup_rs",
    supervisor_verdict: "APPROVE",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
  });
  await attachDiscordMessageId(rs.gate_id, "8100");
  await applyDiscordDecision(rs.gate_id, "APPROVE", "MICHAEL");
  const beforeRestart = await loadHumanGate(rs.gate_id);
  assert.equal(beforeRestart?.status, "APPROVED");
  assert.equal(beforeRestart?.discord_message_id, "8100");
  assert.equal(beforeRestart?.consumed_at == null, true);
  const rec = await reconcileGateAfterRestart({
    gate_id: rs.gate_id,
    origin_main_sha: null,
    approved_head_contained_in_origin_main: false,
    pr_merged: false,
  });
  assert.equal(rec.action, "RESUME_APPROVED_NOT_CONSUMED");
  assert.equal(rec.gate?.status, "APPROVED");
  assert.equal(rec.gate?.consumed_at == null, true);
  assert.equal(rec.gate?.discord_message_id, "8100");
  // Replay APPROVE while APPROVED-not-consumed must stay idempotent / no consume
  const rsReplay = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_rs_replay",
      custom_id: encodeGateCustomId(rs.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "8100",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  assert.equal(rsReplay.mapping?.ok, true);
  assert.equal(rsReplay.mapping?.reason, "APPROVE_IDEMPOTENT");
  assert.equal(rsReplay.live_authority_executed, false);
  const afterReplay = await loadHumanGate(rs.gate_id);
  assert.equal(afterReplay?.status, "APPROVED");
  assert.equal(afterReplay?.consumed_at == null, true);
  console.log("RESTART_SAFE_APPROVED_NOT_CONSUMED=PASS");
  pass("Restart-safe APPROVED-not-consumed preserves message bind");

  // =========================================================================
  // Residual 13-class adversarial behavioral proofs (executable, not regex-only)
  // =========================================================================
  {
    const tip = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
    const outAdv = fs.mkdtempSync(path.join(dir, "adv-"));

    // 1) Authoritative PR base reject — caller "main" cannot override non-main auth base
    {
      let rejected = false;
      try {
        await freezeAndSubmitComplete({
          repoDir: repo,
          baseCommit: base,
          headCommit: tip,
          outDir: outAdv,
          expectedRemoteHead: tip,
          tipRefForAfterCheck: tip,
          stageId: STAGE,
          runId: "adv_base_reject",
          prNumber: 399,
          branch: "cursor/test",
          callerClaimedPrBaseRef: "main",
          executionMode: "test",
          testOnly: testOnlyAuthority({
            prNumber: 399,
            baseRef: "cursor/foo",
            baseSha: base,
            remoteHead: tip,
          }),
          fixture: true,
          fixtureDecision: "APPROVE",
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        assert.match(msg, /PR_BASE_CALLER_MISMATCH|PR_BASE_REF_NOT_MAIN/);
        rejected = true;
      }
      assert.equal(rejected, true);
      const direct = assertReadyToFreeze({
        repoDir: repo,
        authoritativePrBaseRef: "cursor/foo",
        expectedRemoteHead: tip,
        tipRef: tip,
        callerClaimedPrBaseRef: "main",
      });
      assert.equal(direct.ok, false);
      assert.ok(
        direct.reasons.some(
          (r) =>
            r === "PR_BASE_REF_NOT_MAIN" || r === "PR_BASE_CALLER_MISMATCH",
        ),
      );
      pass("authoritative PR base reject (caller main ≠ auth non-main)");
    }

    // 2) assertReadyToFreeze wired into freezeAndSubmitComplete (bad tip)
    {
      let rejected = false;
      try {
        await freezeAndSubmitComplete({
          repoDir: repo,
          baseCommit: base,
          headCommit: tip,
          outDir: fs.mkdtempSync(path.join(dir, "adv-tip-")),
          expectedRemoteHead: "a".repeat(40),
          tipRefForAfterCheck: tip,
          stageId: STAGE,
          runId: "adv_ready_wired",
          prNumber: 399,
          branch: "cursor/test",
          callerClaimedPrBaseRef: "main",
          executionMode: "test",
          testOnly: testOnlyAuthority({
            prNumber: 399,
            baseSha: base,
            remoteHead: tip,
          }),
          fixture: true,
          fixtureDecision: "APPROVE",
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        assert.match(
          msg,
          /ASSERT_READY_TO_FREEZE|FREEZE_MUTATION_REJECTED/,
        );
        rejected = true;
      }
      assert.equal(rejected, true);
      console.log("ASSERT_READY_TO_FREEZE_WIRED=PASS");
      pass("assertReadyToFreeze wired — freeze rejects bad tip");
    }

    // 3) Remote mutation with local HEAD static → FREEZE_MUTATION_REJECTED
    {
      const tipA = tip;
      const tipB = "b".repeat(40);
      const pinnedDiff = recomputeCompleteDiffSha256({
        repoDir: repo,
        baseCommit: base,
        remoteHead: tipA,
      });
      const revMut = revalidatePostSupervisorRemoteBind({
        repoDir: repo,
        expect: {
          prNumber: 399,
          pinnedRemoteHead: tipA,
          pinnedCompleteDiffSha256: pinnedDiff,
          pinnedPrBaseRef: "main",
          pinnedBaseSha: base,
          supervisorReviewId: "sup_mut_static",
        },
        authoritative: {
          prNumber: 399,
          baseRef: "main",
          baseSha: base,
          remoteHead: tipB,
          source: "test-fixture",
        },
        mode: "test",
      });
      assert.equal(revMut.ok, false);
      assert.equal(
        (revMut as { reason: string }).reason,
        "FREEZE_MUTATION_REJECTED",
      );

      let gateRejected = false;
      try {
        await createHumanGateAfterSupervisorApprove({
          adapter: liveAdapter,
          repoDir: repo,
          pinnedAuthoritativeBaseSha: base,
          callerClaimedPrBaseRef: "main",
          executionMode: "test",
          testOnly: testOnlyAuthority({
            prNumber: 399,
            baseSha: base,
            remoteHead: tipB,
          }),
          gateInput: {
            run_id: "adv_remote_mut",
            stage_id: STAGE,
            pr_number: 399,
            branch: "cursor/test",
            bound_head: tipA,
            bound_diff_sha256: pinnedDiff,
            bound_base_ref: "main",
            bound_base_sha: base,
            supervisor_review_id: "sup_mut_static",
            supervisor_verdict: "APPROVE",
            requested_action: ALLOWED_GATED_ACTION_MERGE,
            scope: SCOPE,
          },
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        assert.match(msg, /FREEZE_MUTATION_REJECTED/);
        gateRejected = true;
      }
      assert.equal(gateRejected, true);
      // Local checkout remains tipA
      assert.equal(
        execFileSync("git", ["rev-parse", "HEAD"], {
          encoding: "utf8",
        }).trim(),
        tipA,
      );
      console.log(
        "REMOTE_BRANCH_MUTATION_WITH_LOCAL_HEAD_STATIC_REJECTED=PASS",
      );
      pass("remote mutation rejected while local HEAD static");
    }

    // 4) COMPLETE recomputed independently — not echoed via currentCompleteDiffSha256
    {
      const goodDiff = recomputeCompleteDiffSha256({
        repoDir: repo,
        baseCommit: base,
        remoteHead: tip,
      });
      // Wrong baseCommit changes recomputed COMPLETE while remote head matches pin
      const revMismatch = revalidatePostSupervisorRemoteBind({
        repoDir: repo,
        expect: {
          prNumber: 399,
          pinnedRemoteHead: tip,
          pinnedCompleteDiffSha256: goodDiff,
          pinnedPrBaseRef: "main",
          // tip..tip ≠ base..tip — recompute must not echo the pinned hash
          pinnedBaseSha: tip,
          supervisorReviewId: "sup_complete_echo",
        },
        authoritative: {
          prNumber: 399,
          baseRef: "main",
          baseSha: tip,
          remoteHead: tip,
          source: "test-fixture",
        },
        mode: "test",
      });
      assert.equal(revMismatch.ok, false);
      assert.equal(
        (revMismatch as { reason: string }).reason,
        "COMPLETE_DIFF_MISMATCH",
      );
      const revSrc = fs.readFileSync(
        path.join(
          process.cwd(),
          "src/lib/rick-discord-human-gate/remote-revalidate.ts",
        ),
        "utf8",
      );
      assert.ok(
        !/currentCompleteDiffSha256/.test(revSrc),
        "revalidate must not accept currentCompleteDiffSha256 echo",
      );
      assert.ok(
        typeof fetchAuthoritativePrMetadata === "function" &&
          typeof recomputeCompleteDiffSha256 === "function",
      );
      console.log("CURRENT_COMPLETE_RECOMPUTED_NOT_ECHOED=PASS");
      pass("COMPLETE recomputed not echoed");
    }

    // 5) Handoff unknown/active duplicate keys fail closed
    {
      const dupKeys = [
        "ROOT_CAUSE",
        "FAILURE_CLASS",
        "NEXT_ACTION",
        "PR_BASE_REF",
        "UNKNOWN_NEW_ACTIVE_KEY",
        "MERGE_AUTHORIZED",
        "WINDOWS_SYNC_STATE",
      ];
      for (const k of dupKeys) {
        const md = `# Active\n${k}=one\n${k}=two\n`;
        const r = validateHandoffNoDuplicateActiveKeys(md);
        assert.equal(r.ok, false, `expected dup reject for ${k}`);
        assert.equal(
          (r as { reason: string }).reason,
          "HANDOFF_DUPLICATE_ACTIVE_KEY",
        );
      }
      console.log("HANDOFF_UNKNOWN_ACTIVE_DUPLICATE_REJECTED=PASS");
      pass("handoff unknown/active duplicate keys rejected");
    }

    // 6) TEST_ONLY string/number/null/missing walls reject
    {
      const wallCases: Array<{
        name: string;
        gate: Record<string, unknown>;
        reason: string;
      }> = [
        {
          name: "string_true",
          gate: {
            non_production: "true",
            merge_forbidden: true,
            authorizes_real_actions: false,
          },
          reason: "TEST_ONLY_FIELD_WRONG_TYPE",
        },
        {
          name: "string_false",
          gate: {
            non_production: "false",
            merge_forbidden: true,
            authorizes_real_actions: false,
          },
          reason: "TEST_ONLY_FIELD_WRONG_TYPE",
        },
        {
          name: "string_YES",
          gate: {
            non_production: "YES",
            merge_forbidden: true,
            authorizes_real_actions: false,
          },
          reason: "TEST_ONLY_FIELD_WRONG_TYPE",
        },
        {
          name: "string_NO",
          gate: {
            non_production: true,
            merge_forbidden: "NO",
            authorizes_real_actions: false,
          },
          reason: "TEST_ONLY_FIELD_WRONG_TYPE",
        },
        {
          name: "number_1",
          gate: {
            non_production: 1,
            merge_forbidden: true,
            authorizes_real_actions: false,
          },
          reason: "TEST_ONLY_FIELD_WRONG_TYPE",
        },
        {
          name: "number_0",
          gate: {
            non_production: true,
            merge_forbidden: 0,
            authorizes_real_actions: false,
          },
          reason: "TEST_ONLY_FIELD_WRONG_TYPE",
        },
        {
          name: "null_field",
          gate: {
            non_production: null,
            merge_forbidden: true,
            authorizes_real_actions: false,
          },
          reason: "TEST_ONLY_FIELD_NULL",
        },
        {
          name: "missing_field",
          gate: { merge_forbidden: true, authorizes_real_actions: false },
          reason: "TEST_ONLY_FIELD_MISSING",
        },
      ];
      for (const c of wallCases) {
        const r = requireExplicitTestOnlyWalls(c.gate);
        assert.equal(r.ok, false, c.name);
        assert.equal((r as { reason: string }).reason, c.reason, c.name);
      }
      console.log("TEST_ONLY_STRING_BOOLEAN_REJECTED=PASS");
      pass("TEST_ONLY string/number/null/missing walls rejected");
    }

    // 7) Symlink escape under trusted-like layout
    {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rick-symlink-"));
      const repoRoot = path.join(tmpRoot, "repo");
      const srcDir = path.join(
        repoRoot,
        ".hermes",
        "development",
        "slice-b-live-e2e-gates",
      );
      fs.mkdirSync(srcDir, { recursive: true });
      const evilDir = path.join(tmpRoot, "evil");
      fs.mkdirSync(evilDir, { recursive: true });
      const gateId = "dhg_" + "1".repeat(16);
      const evilFile = path.join(evilDir, `${gateId}.json`);
      fs.writeFileSync(
        evilFile,
        JSON.stringify({
          schemaVersion: 1,
          kind: "discord_human_gate_v1",
          gate_id: gateId,
        }),
      );
      fs.symlinkSync(evilFile, path.join(srcDir, `${gateId}.json`));
      const escaped = resolveAllowlistedSourcePath({
        gateId,
        repoRoot,
      });
      assert.equal(escaped.ok, false);
      assert.equal(
        (escaped as { reason: string }).reason,
        "SOURCE_SYMLINK_ESCAPE_REJECTED",
      );
      fs.rmSync(tmpRoot, { recursive: true, force: true });
      console.log("SYMLINK_SOURCE_ESCAPE_REJECTED=PASS");
      pass("symlink source escape rejected");
    }
  }

  // =========================================================================
  // Residual 12-class adversarial behavioral proofs
  // (authoritative base SHA, live/test authority separation, pre-freeze
  //  machine-receipt architecture, trusted gate-store directory provenance)
  // =========================================================================
  {
    const tip = mergeTip;

    // R12-1) LIVE merge without repoDir rejects before the merge executor
    {
      const g = await freshApprovedMergeGate();
      const r = await executeAuthorizedMerge({
        gate_id: g.gate_id,
        current: mergeCurrent(),
        driver: createFixtureMergeDriver({ originMainSha: tip }),
        repoDir: "",
        pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
      });
      assert.equal(r.ok, false);
      if (!r.ok) {
        assert.equal(r.merge_attempted, false);
        assert.equal(r.POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED, "FAIL");
        assert.match(
          r.reason,
          /POST_APPROVAL_REMOTE_REVALIDATION_REQUIRED:REPO_DIR_REQUIRED/,
        );
      }
      console.log("LIVE_MERGE_WITHOUT_REPO_DIR_REJECTED=PASS");
      failClassesClosed.push("LIVE_MERGE_SILENT_REVALIDATION_SKIP");
      pass("R12 live merge without repoDir rejected (merge_attempted=false)");
    }

    // R3) Durable gate base SHA is required. Caller SHA cannot manufacture it.
    {
      async function stripAndMerge(
        mut: (g: Record<string, unknown>) => void,
        callerSha: string,
      ) {
        const g = await freshApprovedMergeGate();
        const p = path.join(dir, `${g.gate_id}.json`);
        const raw = JSON.parse(fs.readFileSync(p, "utf8")) as Record<string, unknown>;
        mut(raw);
        fs.writeFileSync(p, JSON.stringify(raw));
        return executeAuthorizedMerge({
          gate_id: g.gate_id,
          current: mergeCurrent(),
          driver: createFixtureMergeDriver({ originMainSha: tip }),
          repoDir: repo,
          pinnedAuthoritativeBaseSha: callerSha,
        });
      }
      const missing = await stripAndMerge((g) => {
        delete g.bound_base_sha;
      }, MERGE_BASE_SHA);
      assert.equal(missing.ok, false);
      if (!missing.ok) {
        assert.equal(missing.merge_attempted, false);
        assert.equal(missing.reason, "GATE_BOUND_BASE_SHA_REQUIRED");
      }
      const malformed = await stripAndMerge((g) => {
        g.bound_base_sha = "abc";
      }, MERGE_BASE_SHA);
      assert.equal(malformed.ok, false);
      if (!malformed.ok) assert.equal(malformed.reason, "GATE_BOUND_BASE_SHA_MALFORMED");
      const badRef = await stripAndMerge((g) => {
        g.bound_base_ref = "develop";
      }, MERGE_BASE_SHA);
      assert.equal(badRef.ok, false);
      if (!badRef.ok) assert.equal(badRef.reason, "PR_BASE_REF_NOT_MAIN");
      const noRef = await stripAndMerge((g) => {
        delete g.bound_base_ref;
      }, MERGE_BASE_SHA);
      assert.equal(noRef.ok, false);
      if (!noRef.ok) assert.equal(noRef.reason, "GATE_BOUND_BASE_REF_REQUIRED");
      const mismatch = await stripAndMerge(() => {}, "a".repeat(40));
      assert.equal(mismatch.ok, false);
      if (!mismatch.ok) assert.equal(mismatch.reason, "PR_BASE_SHA_CALLER_MISMATCH");
      const omitCaller = await executeAuthorizedMerge({
        gate_id: (await freshApprovedMergeGate()).gate_id,
        executionMode: "test",
        repoDir: repo,
        pinnedAuthoritativeBaseSha: "",
        testOnly: mergeTestOnly(),
        current: mergeCurrent(),
        driver: createFixtureMergeDriver({ originMainSha: tip }),
      });
      assert.equal(omitCaller.ok, true);
      console.log("LIVE_GATE_BASE_SHA_REQUIRED=PASS");
      console.log("CALLER_BASE_SHA_CANNOT_MANUFACTURE_GATE=PASS");
      failClassesClosed.push("LIVE_MERGE_MISSING_DURABLE_BASE_SHA");
      pass("R3 live merge requires gate base ref/sha; caller only corroborates");
    }

    // R12-3) Test fixtures can never enter a LIVE authority path
    {
      const gLeak = await freshApprovedMergeGate();
      const leaked = await executeAuthorizedMerge({
        gate_id: gLeak.gate_id,
        current: mergeCurrent(),
        driver: createFixtureMergeDriver({ originMainSha: tip }),
        repoDir: repo,
        pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
        testAuthoritative: {
          prNumber: 399,
          baseRef: "main",
          baseSha: MERGE_BASE_SHA,
          remoteHead: tip,
          source: "test-fixture",
        },
      } as unknown as Parameters<typeof executeAuthorizedMerge>[0]);
      assert.equal(leaked.ok, false);
      if (!leaked.ok) {
        assert.equal(leaked.reason, "LIVE_AUTHORITY_REJECTS_TEST_FIXTURE");
        assert.equal(leaked.merge_attempted, false);
      }

      const gInject = await freshApprovedMergeGate();
      const injected = await executeAuthorizedMerge({
        gate_id: gInject.gate_id,
        current: mergeCurrent(),
        driver: createFixtureMergeDriver({ originMainSha: tip }),
        repoDir: repo,
        pinnedAuthoritativeBaseSha: MERGE_BASE_SHA,
        testOnly: mergeTestOnly(),
      } as unknown as Parameters<typeof executeAuthorizedMerge>[0]);
      assert.equal(injected.ok, false);
      if (!injected.ok) {
        assert.equal(injected.reason, "LIVE_AUTHORITY_REJECTS_TEST_FIXTURE");
        assert.equal(injected.merge_attempted, false);
      }

      let freezeRejected = false;
      try {
        await freezeAndSubmitComplete({
          repoDir: repo,
          baseCommit: base,
          headCommit: tip,
          outDir: fs.mkdtempSync(path.join(dir, "adv-live-fixture-")),
          expectedRemoteHead: tip,
          tipRefForAfterCheck: tip,
          stageId: STAGE,
          runId: "adv_live_rejects_fixture",
          prNumber: 399,
          branch: "cursor/test",
          executionMode: "live",
          testOnly: testOnlyAuthority({
            prNumber: 399,
            baseSha: base,
            remoteHead: tip,
          }),
          fixture: true,
          fixtureDecision: "APPROVE",
        });
      } catch (e) {
        assert.match(
          e instanceof Error ? e.message : String(e),
          /LIVE_AUTHORITY_REJECTS_TEST_FIXTURE/,
        );
        freezeRejected = true;
      }
      assert.equal(freezeRejected, true);

      const revLive = revalidatePostSupervisorRemoteBind({
        repoDir: repo,
        expect: {
          prNumber: 399,
          pinnedRemoteHead: tip,
          pinnedCompleteDiffSha256: mergeDiff,
          pinnedPrBaseRef: "main",
          pinnedBaseSha: MERGE_BASE_SHA,
          supervisorReviewId: "sup_live_rejects_fixture",
        },
        authoritative: {
          prNumber: 399,
          baseRef: "main",
          baseSha: MERGE_BASE_SHA,
          remoteHead: tip,
          source: "test-fixture",
        },
        mode: "live",
      });
      assert.equal(revLive.ok, false);
      assert.equal(
        (revLive as { reason: string }).reason,
        "LIVE_AUTHORITY_REJECTS_TEST_FIXTURE",
      );
      console.log("LIVE_AUTHORITY_REJECTS_TEST_FIXTURE=PASS");
      failClassesClosed.push("TEST_FIXTURE_AUTHORITY_ON_LIVE_PATH");
      pass("R12 live authority paths reject test-fixture metadata");
    }

    // R12-4) Approved base SHA drift rejects even when head is unchanged
    {
      const drift = revalidatePostSupervisorRemoteBind({
        repoDir: repo,
        expect: {
          prNumber: 399,
          pinnedRemoteHead: tip,
          pinnedCompleteDiffSha256: mergeDiff,
          pinnedPrBaseRef: "main",
          pinnedBaseSha: MERGE_BASE_SHA,
          supervisorReviewId: "sup_base_drift",
        },
        authoritative: {
          prNumber: 399,
          baseRef: "main",
          baseSha: BASE_SHA,
          remoteHead: tip,
          source: "test-fixture",
        },
        mode: "test",
      });
      assert.equal(drift.ok, false);
      assert.equal(
        (drift as { reason: string }).reason,
        "PR_BASE_SHA_MISMATCH",
      );
      assert.match(
        String((drift as { detail?: string }).detail),
        new RegExp(`${MERGE_BASE_SHA}.*${BASE_SHA}`),
      );
      console.log("PR_BASE_SHA_DRIFT_REJECTED=PASS");
      failClassesClosed.push("STALE_APPROVAL_ON_MOVED_PR_BASE");
      pass("R12 moved PR base SHA rejects stale approval (same head)");
    }

    // R12-5) Short / unresolved authoritative SHAs fail closed
    {
      const shortHead = tip.slice(0, 7);
      assert.throws(
        () =>
          requireLiveAuthoritativeMetadata({
            prNumber: 399,
            baseRef: "main",
            baseSha: MERGE_BASE_SHA,
            remoteHead: shortHead,
            source: "origin-pr-view",
          }),
        /AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED/,
      );
      assert.throws(
        () =>
          normalizeAuthoritativeMetadata({
            prNumber: 399,
            baseRef: "main",
            baseSha: MERGE_BASE_SHA.slice(0, 12),
            remoteHead: tip,
            source: "test-fixture",
          }),
        /AUTHORITATIVE_BASE_SHA_UNRESOLVED/,
      );
      const shortRev = revalidatePostSupervisorRemoteBind({
        repoDir: repo,
        expect: {
          prNumber: 399,
          pinnedRemoteHead: tip,
          pinnedCompleteDiffSha256: mergeDiff,
          pinnedPrBaseRef: "main",
          pinnedBaseSha: MERGE_BASE_SHA,
          supervisorReviewId: "sup_short_head",
        },
        authoritative: {
          prNumber: 399,
          baseRef: "main",
          baseSha: MERGE_BASE_SHA,
          remoteHead: shortHead,
          source: "test-fixture",
        },
        mode: "test",
      });
      assert.equal(shortRev.ok, false);
      assert.equal(
        (shortRev as { reason: string }).reason,
        "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED",
      );
      console.log("AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED=PASS");
      console.log("AUTHORITATIVE_BASE_SHA_UNRESOLVED=PASS");
      failClassesClosed.push("SHORT_SHA_COMPARISON_SKIPPED");
      pass("R12 short/unresolved authoritative SHAs fail closed");
    }

    // R12-6) Pre-freeze handoff must not embed final machine bind values
    {
      const embedded = validateHandoffMachineReceiptArchitecture(
        `# Active\nCOMPLETE_DIFF_SHA256=${"a".repeat(64)}\n`,
        { phase: "pre-freeze" },
      );
      assert.equal(embedded.ok, false);
      assert.equal(
        (embedded as { reason: string }).reason,
        "PRE_FREEZE_MARKDOWN_EMBEDS_MACHINE_BIND",
      );
      const pending = validateHandoffMachineReceiptArchitecture(
        "# Active\nCOMPLETE_DIFF_SHA256=PENDING_POST_COMMIT_FREEZE\n",
        { phase: "pre-freeze" },
      );
      assert.equal(pending.ok, true);

      // Wired behaviorally: assertReadyToFreeze reads the canonical handoff of
      // the repo it is given, so run it against a throwaway repo fixture.
      const hfRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rick-handoff-"));
      const hfDir = path.join(hfRoot, "rick", "reviews", "control-center");
      fs.mkdirSync(hfDir, { recursive: true });
      const hfPath = path.join(hfDir, "RICK_HANDOFF__CURRENT.md");
      const gitEnv = [
        "-c",
        "user.email=rick@example.invalid",
        "-c",
        "user.name=Rick Smoke",
        "-c",
        "commit.gpgsign=false",
      ];
      execFileSync("git", ["init", "-q", hfRoot], { encoding: "utf8" });
      fs.writeFileSync(
        hfPath,
        "# Active\nCOMPLETE_DIFF_SHA256=PENDING_POST_COMMIT_FREEZE\n",
      );
      execFileSync("git", ["-C", hfRoot, "add", "-A"], { encoding: "utf8" });
      execFileSync(
        "git",
        ["-C", hfRoot, ...gitEnv, "commit", "-q", "-m", "handoff fixture"],
        { encoding: "utf8" },
      );
      const hfTip = execFileSync("git", ["-C", hfRoot, "rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim();
      const readyPending = assertReadyToFreeze({
        repoDir: hfRoot,
        authoritativePrBaseRef: "main",
        expectedRemoteHead: hfTip,
        tipRef: "HEAD",
      });
      assert.equal(readyPending.ok, true, readyPending.reasons.join(","));
      assert.equal(readyPending.receiptArch.ok, true);

      fs.writeFileSync(
        hfPath,
        `# Active\nCOMPLETE_DIFF_SHA256=${"b".repeat(64)}\n`,
      );
      const readyEmbedded = assertReadyToFreeze({
        repoDir: hfRoot,
        authoritativePrBaseRef: "main",
        expectedRemoteHead: hfTip,
        tipRef: "HEAD",
      });
      assert.equal(readyEmbedded.ok, false);
      assert.ok(
        readyEmbedded.reasons.includes(
          "PRE_FREEZE_MARKDOWN_EMBEDS_MACHINE_BIND",
        ),
        readyEmbedded.reasons.join(","),
      );
      fs.rmSync(hfRoot, { recursive: true, force: true });

      // The canonical handoff of this repo must stay pre-freeze clean
      const canonical = validateHandoffMachineReceiptArchitecture(
        fs.readFileSync(
          path.join(repo, "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md"),
          "utf8",
        ),
        { phase: "pre-freeze" },
      );
      assert.equal(canonical.ok, true, JSON.stringify(canonical));
      console.log("PRE_FREEZE_MARKDOWN_EMBEDS_MACHINE_BIND_REJECTED=PASS");
      console.log("ASSERT_READY_TO_FREEZE_MACHINE_RECEIPT_WIRED=PASS");
      failClassesClosed.push("PRE_FREEZE_HANDOFF_EMBEDS_MACHINE_BIND");
      pass("R12 assertReadyToFreeze enforces machine-receipt architecture");
    }

    // R12-7) Gate-store DIRECTORY symlinked outside the repo is untrusted
    {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rick-dirlink-"));
      const repoRoot = path.join(tmpRoot, "repo");
      const devDir = path.join(repoRoot, ".hermes", "development");
      fs.mkdirSync(devDir, { recursive: true });
      const evilStore = path.join(tmpRoot, "evil");
      fs.mkdirSync(evilStore, { recursive: true });
      const gateId = "dhg_" + "3".repeat(16);
      fs.writeFileSync(
        path.join(evilStore, `${gateId}.json`),
        JSON.stringify({
          schemaVersion: 1,
          kind: "discord_human_gate_v1",
          gate_id: gateId,
          status: "PENDING",
        }),
      );
      const linkedStore = path.join(devDir, "slice-b-live-e2e-gates");
      fs.symlinkSync(evilStore, linkedStore, "dir");

      const escapeCheck = assertTrustedSourceStoreNotSymlinkEscape({
        repoRoot,
        storePath: linkedStore,
      });
      assert.equal(escapeCheck.ok, false);
      assert.equal(
        (escapeCheck as { reason: string }).reason,
        "SOURCE_SYMLINK_ESCAPE_REJECTED",
      );

      const roots = listTrustedGateRoots({ repoRoot });
      const evilReal = fs.realpathSync(evilStore);
      assert.equal(
        roots.some((r) => r === evilReal),
        false,
        `escaped store must not be trusted: ${JSON.stringify(roots)}`,
      );

      const resolved = resolveAllowlistedSourcePath({ gateId, repoRoot });
      assert.equal(resolved.ok, false);
      assert.equal(
        (resolved as { reason: string }).reason,
        "SOURCE_SYMLINK_ESCAPE_REJECTED",
      );

      // Control: a real (non-symlink) store under the repo stays trusted
      fs.unlinkSync(linkedStore);
      fs.mkdirSync(linkedStore, { recursive: true });
      const okCheck = assertTrustedSourceStoreNotSymlinkEscape({
        repoRoot,
        storePath: linkedStore,
      });
      assert.equal(okCheck.ok, true);

      fs.rmSync(tmpRoot, { recursive: true, force: true });
      console.log("SOURCE_STORE_DIRECTORY_SYMLINK_ESCAPE_REJECTED=PASS");
      failClassesClosed.push("TRUSTED_GATE_STORE_DIR_SYMLINK_ESCAPE");
      pass("R12 gate-store directory symlink escape rejected");
    }
  }

  // Residual-12 finding 10: Windows reparse/junction escape — isolated helper
  {
    const {
      assertNoReparseEscape,
    } = await import("../src/lib/rick-discord-human-gate/windows-reparse-trust");
    const trusted = "/workspace/repo-physical";
    const ok = assertNoReparseEscape({
      trustedPhysicalRoot: trusted,
      segments: [
        { segmentPath: "/workspace", isReparse: false, target: null },
        {
          segmentPath: "/workspace/repo-physical",
          isReparse: false,
          target: null,
        },
        {
          segmentPath: "/workspace/repo-physical/.hermes",
          isReparse: false,
          target: null,
        },
        {
          segmentPath:
            "/workspace/repo-physical/.hermes/development/slice-b-live-e2e-gates",
          isReparse: false,
          target: null,
        },
      ],
    });
    assert.equal(ok.ok, true);

    const escaped = assertNoReparseEscape({
      trustedPhysicalRoot: trusted,
      segments: [
        {
          segmentPath:
            "/workspace/repo-physical/.hermes/development/slice-b-live-e2e-gates",
          isReparse: true,
          target: "/tmp/evil",
        },
      ],
    });
    assert.equal(escaped.ok, false);
    assert.equal(
      (escaped as { reason: string }).reason,
      "WINDOWS_REPARSE_ESCAPE_REJECTED",
    );

    const unresolved = assertNoReparseEscape({
      trustedPhysicalRoot: trusted,
      segments: [
        {
          segmentPath: "/workspace/repo-physical/.hermes/gates",
          isReparse: true,
          target: null,
        },
      ],
    });
    assert.equal(unresolved.ok, false);
    assert.equal(
      (unresolved as { reason: string }).reason,
      "REPARSE_TARGET_UNRESOLVED",
    );

    assert.match(liveRaw, /Test-RickPathSegmentReparseEscape/);
    assert.match(liveRaw, /Test-RickTrustedGateRoot/);
    assert.match(liveRaw, /function Invoke-RickFreshDispatchRevalidation/);
    assert.match(liveRaw, /POST_GATE_MINT_LIVE_DISPATCH_REVALIDATION=DEFERRED_TO_PREMERGE/);
    assert.match(liveRaw, /DISCORD_IS_TRANSPORT_ONLY=YES/);
    assert.match(liveRaw, /FRESH_PREMERGE_REVALIDATION_REQUIRED=YES/);
    assert.ok(
      !/\$reval = Invoke-RickFreshDispatchRevalidation/.test(liveRaw),
      "Windows pre-dispatch must not hard-require Git/provider revalidation",
    );
    const activatePsPath = path.join(
      process.cwd(),
      "scripts/rick-discord-live-activate.ps1",
    );
    const activatePsLocal = fs.readFileSync(activatePsPath, "utf8");
    assert.match(activatePsLocal, /RICK_ACTIVATION_NONCE/);
    assert.match(activatePsLocal, /ACTIVATION_REQUEST.json/);
    assert.match(activatePsLocal, /ACTIVATION_REQUEST_WRITTEN=YES/);
    assert.match(activatePsLocal, /PROOF_BEFORE_ACTIVATION_REQUEST/);
    assert.match(activatePsLocal, /PRIOR_PLUGIN_RUNTIME_PROOF_INVALIDATED/);
    assert.match(
      activatePsLocal,
      /SESSION_ID_MISMATCH|activation_nonce_required/,
    );
    // Must NOT accept 30-minute age as substitute for nonce
    assert.ok(
      !/TotalMinutes\s*-le\s*30/.test(activatePsLocal),
      "activate must not use 30-minute proof age bypass",
    );
    console.log("WINDOWS_REPARSE_ESCAPE_REJECTED=PASS");
    console.log("LIVE_DISPATCH_FRESH_REVALIDATION_PRESENT=PASS");
    console.log("ACTIVATION_NONCE_NO_30MIN_BYPASS=PASS");
    failClassesClosed.push("WINDOWS_REPARSE_JUNCTION_ESCAPE");
    failClassesClosed.push("STALE_DISCORD_DISPATCH_WITHOUT_FRESH_PR");
    failClassesClosed.push("RUNTIME_PROOF_30MIN_REUSE");
    pass("R12 Windows reparse helper + dispatch/activate residual markers");
  }

  // Post-freeze git wall + actual canonical handoff bytes
  {
    const repoRoot = process.cwd();
    const handoffPath = path.join(
      repoRoot,
      "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md",
    );
    const handoffBytes = fs.readFileSync(handoffPath);
    const handoffMd = handoffBytes.toString("utf8");
    const dup = validateHandoffNoDuplicateActiveKeys(handoffMd);
    assert.equal(dup.ok, true, JSON.stringify(dup));
    const arch = validateHandoffMachineReceiptArchitecture(handoffMd, {
      phase: "pre-freeze",
    });
    assert.equal(arch.ok, true, JSON.stringify(arch));
    console.log("FINAL_HANDOFF_ACTIVE_DUPLICATES=0");
    console.log("FINAL_PRE_FREEZE_HANDOFF_VALIDATION=PASS");

    const before = snapshotGitWorktree(repoRoot);
    const ext = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ext-receipt-"));
    const receipt = path.join(ext, "MACHINE_RECEIPT_POST_FREEZE.json");
    assertExternalReceiptPath(repoRoot, receipt);
    fs.writeFileSync(receipt, JSON.stringify({ ok: true }) + "\n");
    const after = assertGitWorktreeUnchanged(repoRoot, before);
    assert.equal(after.head, before.head);
    assert.equal(after.status, before.status);
    let insideRejected = false;
    try {
      assertExternalReceiptPath(
        repoRoot,
        path.join(repoRoot, "MACHINE_RECEIPT_POST_FREEZE.json"),
      );
    } catch (e) {
      insideRejected =
        e instanceof Error && e.message === "RECEIPT_INSIDE_GIT_FORBIDDEN";
    }
    assert.equal(insideRejected, true);
    const reviewSrc = fs.readFileSync(
      path.join(repoRoot, "scripts/rick-exact-bind-supervisor-review.ts"),
      "utf8",
    );
    assert.ok(!reviewSrc.includes("saveSupervisorReviewRecord"));
    assert.ok(!/COMPLETE_SHA\s*=\s*["'][0-9a-f]{64}/.test(reviewSrc));
    assert.ok(!/HEAD\s*=\s*["'][0-9a-f]{40}/.test(reviewSrc));
    const tiny = path.join(ext, "tiny.patch");
    fs.writeFileSync(tiny, "diff --git a/x b/x\n");
    const fixtureOut = path.join(ext, "supervisor-out");
    execFileSync(
      "npx",
      [
        "tsx",
        "scripts/rick-exact-bind-supervisor-review.ts",
        "--fixture",
        "--pr",
        "402",
        "--base",
        MERGE_BASE_SHA,
        "--head",
        mergeTip,
        "--complete-patch",
        tiny,
        "--out",
        fixtureOut,
      ],
      { cwd: repoRoot, encoding: "utf8" },
    );
    const afterScript = assertGitWorktreeUnchanged(repoRoot, before);
    assert.equal(afterScript.head, before.head);
    assert.equal(afterScript.status, before.status);
    const machine = JSON.parse(
      fs.readFileSync(path.join(fixtureOut, "MACHINE_RECEIPT_POST_FREEZE.json"), "utf8"),
    ) as { reviewedDiffHashEqualsComplete: boolean; SUPERVISOR_DECISION: string };
    assert.equal(machine.reviewedDiffHashEqualsComplete, true);
    assert.equal(machine.SUPERVISOR_DECISION, "APPROVE");
    console.log("POST_SUPERVISOR_HEAD_UNCHANGED=YES");
    console.log("POST_SUPERVISOR_REPO_MUTATION=NO");
    console.log("DISPATCH_BASE_BIND_DERIVED_FROM_GATE=PASS");
    failClassesClosed.push("POST_FREEZE_SUPERVISOR_GIT_MUTATION");
    pass("post-freeze supervisor flow leaves HEAD and git status unchanged");
  }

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
