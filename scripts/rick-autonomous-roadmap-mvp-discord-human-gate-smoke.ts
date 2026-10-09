#!/usr/bin/env npx tsx
/**
 * Autonomous Roadmap MVP Slice A — adversarial smoke suite.
 * No live Discord. No BOG/Decision D expansion. No channel ID invention.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  ALLOWED_GATED_ACTION_MERGE,
  FixtureDiscordHumanGateAdapter,
  applyDiscordDecision,
  bindVerifiedApprovalsChannelId,
  clearWaitingTask,
  consumeHumanGateOnce,
  createDurableHumanGate,
  ingestRequestChangesFindings,
  loadHumanGate,
  persistWaitingTask,
  requestChangesCreatesMergeGate,
  revalidateExactGate,
  unresolvedApprovalsChannelBinding,
  waitingImpliesRoadmapExhausted,
  loadWaitingLedger,
  HUMAN_GATE_CHANNEL_NAME,
  MAX_AUTONOMOUS_REPAIR_CYCLES,
} from "../src/lib/rick-discord-human-gate";
import {
  generateCompleteArtifact,
  verifyCompleteB64,
} from "../src/lib/rick-complete-artifact";
import {
  isRequestChangesVerdict,
  normalizeSupervisorVerdict,
  toExternalVerdictLabel,
} from "../src/lib/rick-development-supervisor/verdict-alias";

const HEAD = "7f2a5f7b1a7dc5df39684373101881338e32f2de";
const DIFF =
  "5013db26959e59375c2e8d6627d1d6b9901319ae1b0091bd6c81a7ab47278fab";
const BASE = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const SCOPE = "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD";

function current(over: Partial<Parameters<typeof revalidateExactGate>[1]> = {}) {
  return {
    currentPr: 376,
    currentRemoteHead: HEAD,
    currentDiffSha256: DIFF,
    supervisorApprovedHead: HEAD,
    supervisorApprovedDiffSha256: DIFF,
    supervisorVerdict: "APPROVE",
    requiredTestsPass: true,
    branchChangedAfterApproval: false,
    scope: SCOPE,
    pinnedPrBaseRef: "main",
    currentPrBaseRef: "main",
    pinnedPrBaseSha: BASE,
    currentPrBaseSha: BASE,
    ...over,
  };
}

async function mkGate(extra: Record<string, unknown> = {}) {
  return createDurableHumanGate({
    run_id: `run_${Math.random().toString(36).slice(2, 8)}`,
    requested_action: ALLOWED_GATED_ACTION_MERGE,
    scope: SCOPE,
    stage_id: "autonomous-roadmap-execution-mvp-discord-human-gate",
    roadmap_item: "mvp",
    task_id: "t1",
    pr_number: 376,
    branch: "cursor/test",
    bound_head: HEAD,
    bound_diff_sha256: DIFF,
    bound_base_ref: "main",
    bound_base_sha: BASE,
    supervisor_review_id: "sup_test",
    supervisor_verdict: "APPROVE",
    ...extra,
  });
}

async function main(): Promise<void> {
  console.log("=== Autonomous Roadmap MVP Slice A adversarial smoke ===\n");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mvp-a-"));
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = dir;
  process.env.RICK_WAITING_TASKS_PATH = path.join(dir, "WAITING_TASKS.json");
  process.env.RICK_ENGINEERING_LEARNING_PATH = path.join(
    dir,
    "ENGINEERING_LEARNING.json",
  );

  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  console.log("PASS no Business Operations Gate expansion");

  assert.equal(HUMAN_GATE_CHANNEL_NAME, "#ricks-approvals");
  const unresolved = unresolvedApprovalsChannelBinding();
  assert.equal(unresolved.human_gate_channel_verified, false);
  assert.equal(
    unresolved.live_gate_dispatch,
    "WAITING_EXTERNAL_DEPENDENCY",
  );
  console.log("PASS missing/unverified Discord channel ID fails closed/parked");

  assert.equal(
    bindVerifiedApprovalsChannelId("bad").live_gate_dispatch,
    "FAIL_CLOSED",
  );
  console.log("PASS malformed channel ID FAIL_CLOSED");

  assert.equal(normalizeSupervisorVerdict("REQUEST_CHANGES"), "REVISE");
  assert.equal(isRequestChangesVerdict("REQUEST_CHANGES"), true);
  assert.equal(toExternalVerdictLabel("REVISE"), "REQUEST_CHANGES");
  console.log("PASS REQUEST_CHANGES maps to REVISE/repair path");

  assert.equal(requestChangesCreatesMergeGate(), false);
  await assert.rejects(
    () =>
      createDurableHumanGate({
        run_id: "x",
        scope: SCOPE,
        pr_number: 1,
        branch: "b",
        bound_head: HEAD,
        bound_diff_sha256: DIFF,
        bound_base_sha: BASE,
        supervisor_review_id: "s",
        supervisor_verdict: "APPROVE",
        raw_external_verdict: "REQUEST_CHANGES",
      }),
    /REQUEST_CHANGES_CANNOT_CREATE_MERGE_GATE/,
  );
  console.log("PASS REQUEST_CHANGES never creates merge gate");

  const g0 = await mkGate();
  assert.equal(g0.status, "PENDING");
  assert.equal(g0.requested_action, ALLOWED_GATED_ACTION_MERGE);
  console.log("PASS APPROVE exact binding can create merge gate");

  // DETAILS cannot approve
  const adapter = new FixtureDiscordHumanGateAdapter(unresolved);
  const notifyParked = await adapter.createAndNotify({
    run_id: "run_park",
    scope: SCOPE,
    pr_number: 376,
    branch: "cursor/test",
    bound_head: HEAD,
    bound_diff_sha256: DIFF,
    bound_base_sha: BASE,
    supervisor_review_id: "sup",
    supervisor_verdict: "APPROVE",
  });
  assert.equal(notifyParked.ok, false);
  assert.equal(notifyParked.fabricated, false);
  console.log("PASS Discord unavailable/unverified does not fabricate delivery");

  const details = await adapter.handleInteraction({
    gateId: notifyParked.gate.gate_id,
    interaction: "DETAILS",
    actor: "MICHAEL",
  });
  assert.equal(details.authorized, false);
  assert.equal((await loadHumanGate(notifyParked.gate.gate_id))!.status, "PENDING");
  console.log("PASS DETAILS cannot approve");

  // APPROVE with PENDING → APPROVED (not execute)
  const gPend = await mkGate();
  const appr = await adapter.handleInteraction({
    gateId: gPend.gate_id,
    interaction: "APPROVE",
    actor: "MICHAEL",
  });
  assert.equal(appr.ok, true);
  assert.equal(appr.authorized, false);
  assert.equal((await loadHumanGate(gPend.gate_id))!.status, "APPROVED");
  console.log("PASS APPROVE interaction transitions PENDING→APPROVED without execute");

  // duplicate APPROVE interaction
  const dup = await adapter.handleInteraction({
    gateId: gPend.gate_id,
    interaction: "APPROVE",
    actor: "MICHAEL",
  });
  assert.equal(dup.ok, true);
  assert.equal((await loadHumanGate(gPend.gate_id))!.status, "APPROVED");
  console.log("PASS duplicate APPROVE interaction idempotent");

  // consume once
  const cons = await consumeHumanGateOnce(gPend.gate_id, current());
  assert.equal(cons.ok, true);
  const replay = await consumeHumanGateOnce(gPend.gate_id, current());
  assert.equal(replay.ok, false);
  assert.equal(replay.reason, "APPROVAL_USED");
  console.log("PASS approval consumed once / replay after CONSUMED fails");

  // Multi-store saveGate: CONSUMED must propagate to every dir that already
  // holds the gate (Windows runtime zombies otherwise stay APPROVED/PENDING).
  {
    const { listGateStoreDirs } = await import(
      "../src/lib/rick-discord-human-gate/gate-store.ts"
    );
    const winRuntime = path.join(dir, "hermes-runtime", "rick-discord-human-gates");
    const prevHermes = process.env.HERMES_HOME;
    const prevLocal = process.env.LOCALAPPDATA;
    process.env.HERMES_HOME = path.join(dir, "hermes-runtime");
    delete process.env.LOCALAPPDATA;
    fs.mkdirSync(winRuntime, { recursive: true });
    const gMulti = await mkGate();
    // Simulate pre-dispatch materialize: copy PENDING into Windows runtime.
    fs.copyFileSync(
      path.join(dir, `${gMulti.gate_id}.json`),
      path.join(winRuntime, `${gMulti.gate_id}.json`),
    );
    await applyDiscordDecision(gMulti.gate_id, "APPROVE", "MICHAEL");
    const consMulti = await consumeHumanGateOnce(gMulti.gate_id, current());
    assert.equal(consMulti.ok, true, "multi-store consume ok");
    const primary = JSON.parse(
      fs.readFileSync(path.join(dir, `${gMulti.gate_id}.json`), "utf8"),
    );
    const runtime = JSON.parse(
      fs.readFileSync(path.join(winRuntime, `${gMulti.gate_id}.json`), "utf8"),
    );
    assert.equal(primary.status, "CONSUMED");
    assert.equal(runtime.status, "CONSUMED");
    assert.equal(runtime.execution_receipt_id, primary.execution_receipt_id);
    assert.ok(listGateStoreDirs().some((d) => d.includes("hermes-runtime")));
    if (prevHermes === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = prevHermes;
    if (prevLocal === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = prevLocal;
    console.log("PASS saveGate propagates CONSUMED to all stores holding the gate");
  }

  // APPROVE with already CONSUMED
  const late = await adapter.handleInteraction({
    gateId: gPend.gate_id,
    interaction: "APPROVE",
    actor: "MICHAEL",
  });
  assert.equal(late.ok, false);
  console.log("PASS APPROVE with already CONSUMED gate fails");

  // wrong gate_id
  assert.equal(await loadHumanGate("dhg_nonexistent"), null);
  console.log("PASS wrong gate_id");

  // wrong PR / HEAD / DIFF / scope / supervisor
  const g2 = await mkGate();
  await applyDiscordDecision(g2.gate_id, "APPROVE", "MICHAEL");
  for (const [label, over, reason] of [
    ["wrong PR", { currentPr: 999 }, "CURRENT_PR_MISMATCH"],
    [
      "wrong HEAD",
      { currentRemoteHead: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
      "CURRENT_REMOTE_HEAD_MISMATCH",
    ],
    [
      "wrong diff SHA",
      {
        currentDiffSha256:
          "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      },
      "CURRENT_DIFF_SHA256_MISMATCH",
    ],
    ["scope changed", { scope: "WIDER" }, "SCOPE_CHANGED"],
    [
      "Supervisor approval invalidated",
      { supervisorVerdict: "REQUEST_CHANGES" },
      "SUPERVISOR_VERDICT_NOT_APPROVE",
    ],
  ] as const) {
    const g = await mkGate();
    await applyDiscordDecision(g.gate_id, "APPROVE", "MICHAEL");
    const r = await consumeHumanGateOnce(g.gate_id, current(over));
    assert.equal(r.ok, false, label);
    assert.equal(r.reason, reason, label);
    assert.equal((await loadHumanGate(g.gate_id))!.status, "STALE", label);
    console.log(`PASS ${label} → STALE`);
  }

  // DENY then late APPROVE
  const gDeny = await mkGate();
  await applyDiscordDecision(gDeny.gate_id, "DENY", "MICHAEL");
  const lateAppr = await adapter.handleInteraction({
    gateId: gDeny.gate_id,
    interaction: "APPROVE",
    actor: "MICHAEL",
  });
  assert.equal(lateAppr.ok, false);
  console.log("PASS DENY then stale/late APPROVE fails");

  // APPROVE with STALE gate
  const gStale = await mkGate();
  await applyDiscordDecision(gStale.gate_id, "APPROVE", "MICHAEL");
  await consumeHumanGateOnce(
    gStale.gate_id,
    current({ currentPr: 1 }),
  );
  assert.equal((await loadHumanGate(gStale.gate_id))!.status, "STALE");
  const staleAppr = await adapter.handleInteraction({
    gateId: gStale.gate_id,
    interaction: "APPROVE",
    actor: "MICHAEL",
  });
  assert.equal(staleAppr.ok, false);
  console.log("PASS APPROVE with STALE gate fails");

  // restart with PENDING / APPROVED-not-consumed
  const gPend2 = await mkGate();
  assert.equal((await loadHumanGate(gPend2.gate_id))!.status, "PENDING");
  const gAppr2 = await mkGate();
  await applyDiscordDecision(gAppr2.gate_id, "APPROVE", "MICHAEL");
  assert.equal((await loadHumanGate(gAppr2.gate_id))!.status, "APPROVED");
  const still = await consumeHumanGateOnce(gAppr2.gate_id, current());
  assert.equal(still.ok, true);
  console.log("PASS restart with PENDING / APPROVED-not-consumed durable");

  // waiting task ≠ roadmap exhausted
  await persistWaitingTask({
    task_id: "wait1",
    stage_id: "autonomous-roadmap-execution-mvp-discord-human-gate",
    run_id: "r1",
    kind: "WAITING_EXTERNAL_DEPENDENCY",
    reason: "CHANNEL_ID_UNRESOLVED",
  });
  const ledger = await loadWaitingLedger();
  assert.equal(waitingImpliesRoadmapExhausted(ledger), false);
  assert.equal(ledger.roadmap_exhausted, false);
  assert.equal(ledger.hourly_unattended_polling, "OFF");
  await clearWaitingTask("wait1");
  console.log("PASS waiting task state does not mark roadmap exhausted / no hourly polling");

  // REQUEST_CHANGES repair foundation
  assert.equal(MAX_AUTONOMOUS_REPAIR_CYCLES, 3);
  const ingest = await ingestRequestChangesFindings({
    stage_id: "autonomous-roadmap-execution-mvp-discord-human-gate",
    run_id: "repair1",
    source_review_id: "sup_rc",
    findings: [
      {
        FAILURE_CLASS: "IDENTITY_TYPE_COERCION",
        ROOT_CAUSE: "String() on bind",
        ENGINEERING_RULE: "primitive string only",
        AFFECTED_SUBSYSTEM: "chat-threads",
        REGRESSION_TEST: "repair13 suite",
      },
      {
        FAILURE_CLASS: "IDENTITY_TYPE_COERCION",
        ROOT_CAUSE: "duplicate class",
        ENGINEERING_RULE: "consolidate",
        AFFECTED_SUBSYSTEM: "chat-threads",
      },
    ],
    cycle: 0,
  });
  assert.equal(ingest.plan.failure_classes.length, 1);
  assert.equal(ingest.plan.merge_gate_created, false);
  assert.equal(ingest.should_repair, true);
  const exhausted = await ingestRequestChangesFindings({
    stage_id: "autonomous-roadmap-execution-mvp-discord-human-gate",
    run_id: "repair2",
    source_review_id: "sup_rc2",
    findings: [
      {
        FAILURE_CLASS: "X",
        ROOT_CAUSE: "y",
        ENGINEERING_RULE: "z",
        AFFECTED_SUBSYSTEM: "s",
      },
    ],
    cycle: 3,
  });
  assert.equal(exhausted.exhausted, true);
  console.log("PASS REQUEST_CHANGES repair orchestration foundation + learning");

  // COMPLETE artifact
  const repo = process.cwd();
  const base = "0522bba7abad20bbd9e9909f93da36b9d7003b93";
  const tip = "c09127d3617d0a877959dc133b8aff778dfb7004";
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "complete-"));
  const art = generateCompleteArtifact({
    repoDir: repo,
    baseCommit: base,
    headCommit: tip,
    outDir: out,
    expectedRemoteHead: tip,
    tipRefForAfterCheck: tip,
    // Smoke may run with unrelated untracked files; COMPLETE is from objects only.
    allowDirtyWorktree: true,
  });
  assert.equal(verifyCompleteB64(art.b64Path, art.completeDiffSha256).ok, true);
  assert.equal(art.noCommitsAfterArtifact, true);
  console.log("PASS COMPLETE artifact Base64 decode identity");

  // HEAD changed after freeze
  assert.throws(
    () =>
      generateCompleteArtifact({
        repoDir: repo,
        baseCommit: base,
        headCommit: tip,
        outDir: out,
        expectedRemoteHead: HEAD,
        allowDirtyWorktree: true,
      }),
    /REMOTE_HEAD_MISMATCH/,
  );
  console.log("PASS artifact HEAD changed after freeze fails");

  // commits after tip fail when tipRef is ahead of headCommit
  const { execFileSync } = await import("node:child_process");
  const aheadTip = execFileSync(
    "git",
    ["rev-parse", "HEAD"],
    { cwd: repo, encoding: "utf8" },
  ).trim();
  if (aheadTip !== tip) {
    assert.throws(
      () =>
        generateCompleteArtifact({
          repoDir: repo,
          baseCommit: base,
          headCommit: tip,
          outDir: out,
          expectedRemoteHead: tip,
          tipRefForAfterCheck: aheadTip,
          allowDirtyWorktree: true,
        }),
      /COMMITS_AFTER_ARTIFACT/,
    );
    console.log("PASS artifact commits after freeze fails");
  } else {
    console.log("SKIP commits-after (HEAD equals frozen tip)");
  }

  // verified channel fixture can "dispatch"
  const ready = new FixtureDiscordHumanGateAdapter(
    bindVerifiedApprovalsChannelId("123456789012345678"),
  );
  const liveFix = await ready.createAndNotify({
    run_id: "run_fix",
    scope: SCOPE,
    pr_number: 376,
    branch: "cursor/test",
    bound_head: HEAD,
    bound_diff_sha256: DIFF,
    bound_base_sha: BASE,
    supervisor_review_id: "sup",
    supervisor_verdict: "APPROVE",
  });
  assert.equal(liveFix.ok, true);
  if (liveFix.ok) assert.equal(liveFix.mode, "FIXTURE");
  console.log("PASS fixture dispatch only when channel verified (still not live API)");

  ready.simulateUnavailable = true;
  const unavail = await ready.createAndNotify({
    run_id: "run_unavail",
    scope: SCOPE,
    pr_number: 376,
    branch: "cursor/test",
    bound_head: HEAD,
    bound_diff_sha256: DIFF,
    bound_base_sha: BASE,
    supervisor_review_id: "sup",
    supervisor_verdict: "APPROVE",
  });
  assert.equal(unavail.ok, false);
  assert.equal(unavail.fabricated, false);
  console.log("PASS Discord unavailable does not fabricate delivery");

  console.log("\nALL ADVERSARIAL SMOKES PASS");
  console.log("AUTHORITY_EXPANSION=NO");
  console.log("LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED");
  console.log("HOURLY_UNATTENDED_POLLING=OFF");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
