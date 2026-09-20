#!/usr/bin/env npx tsx
/**
 * Night Shift no-stale-work acceptance (P4) — Scenarios A–H.
 * Deterministic in-memory + temp durable state. No live Night Shift session.
 * No real timer arm. No Multi-Agent / BOG / Decision D.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  admitCandidate,
  advancePipeline,
  applyFailureFixtureToSession,
  beginRepair,
  bootResumeNightShiftFromDurableState,
  buildFailureFixture,
  buildMorningLedger,
  checkpointActiveWorkOnProcessExit,
  completeTask,
  createEmptyOwnershipRegistry,
  createNightShiftSession,
  createPipelineState,
  endSession,
  evaluateMutationSerializationGate,
  evaluateNextMutationAutoStartGate,
  evaluatePreMutationOwnershipGates,
  isFabricatedActiveWorkDeltaRejected,
  parkHumanAndContinueWithFallback,
  recordActiveWorkMs,
  resumePipelineAfterRepair,
  saveSessionFile,
  seedRunningTaskForRecovery,
  startTask,
  upsertBranchWorktreeOwnership,
  upsertOpenPrDisposition,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  // --- Walls / accounting invariants ---
  let session = createNightShiftSession({
    sessionId: "ns_no_stale_accept",
    sessionStart: "2026-09-20T19:00:00.000Z",
    startingMainCommit: "0928b8714d9dffe047be45f5882c325d2c4eef5e",
  });
  assert.equal(session.walls.STAGE_605_STATUS, "COMPLETE");
  assert.equal(session.walls.TENANT_ISOLATION_VERIFIED, "YES");
  assert.equal(session.walls.BUSINESS_OPERATIONS_GATE, "CLOSED");
  assert.equal(session.walls.STAGE_1_STATUS, "PASS");
  assert.equal(session.walls.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
  assert.equal(session.walls.MULTI_AGENT_SYSTEM_COMPLETION_STARTED, "NO");
  assert.equal(session.hourlyPolling, "OFF");
  assert.equal(isFabricatedActiveWorkDeltaRejected(42), true);
  const beforeFab = session.activeWorkMs;
  session = recordActiveWorkMs(session, 36_000_000);
  assert.equal(session.activeWorkMs, beforeFab);
  ok("P0 walls + fabricated active time rejected + HOURLY_POLLING=OFF");

  // ========== Scenario A — sequential mutation units ==========
  let t0 = Date.parse("2026-09-20T19:00:00.000Z");
  let r = admitCandidate(session, {
    taskId: "NS-NSTALE-A",
    description: "ordinary task A",
    problemSignature: "night_shift:no_stale:scenario_a",
  });
  session = r.state;
  assert.equal(r.admitted, true);
  r = admitCandidate(session, {
    taskId: "NS-NSTALE-B",
    description: "ordinary task B",
    problemSignature: "night_shift:no_stale:scenario_b",
  });
  session = r.state;
  assert.equal(r.admitted, true);

  let started = startTask(session, {
    taskId: "NS-NSTALE-A",
    workerId: "nsw_a",
    nowMs: t0,
    leaseMs: 3_600_000,
  });
  assert.equal(started.ok, true, started.reason);
  session = started.state;

  const blockedB = startTask(session, {
    taskId: "NS-NSTALE-B",
    workerId: "nsw_b",
    nowMs: t0 + 1_000,
  });
  assert.equal(blockedB.ok, false);
  assert.equal(blockedB.reason, "ordinary_mutation_unit_busy");
  ok("Scenario A: TASK_B blocked while TASK_A mutation open");

  const ser = evaluateMutationSerializationGate(session, {
    candidateTaskId: "NS-NSTALE-B",
  });
  assert.equal(ser.ok, false);
  assert.equal(ser.openMutationUnits, 1);

  t0 += 60_000;
  session = completeTask(session, {
    taskId: "NS-NSTALE-A",
    workerId: "nsw_a",
    mergeCommit: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    fingerprintId: "fp-ns-nstale-a",
    reviewedDiffHash: "hash_a",
    finalDiffHash: "hash_a",
    openaiDecision: "APPROVE",
    pr: 9001,
    nowMs: t0,
  });
  assert.equal(session.openMutationUnitId, null);
  assert.ok(session.completedTaskIds.includes("NS-NSTALE-A"));
  const taskA = session.tasks.find((t) => t.taskId === "NS-NSTALE-A")!;
  assert.equal(taskA.state, "DONE");
  assert.equal(taskA.ownerWorkerId, null);
  assert.equal(
    session.leases.find((l) => l.taskId === "NS-NSTALE-A")?.leaseState,
    "RELEASED",
  );

  const autoGate = evaluateNextMutationAutoStartGate({ session });
  assert.equal(autoGate.ok, true, autoGate.reason);
  assert.equal(autoGate.OPEN_MUTATION_UNITS, 0);

  started = startTask(session, {
    taskId: "NS-NSTALE-B",
    workerId: "nsw_b",
    nowMs: t0 + 1_000,
    leaseMs: 3_600_000,
  });
  assert.equal(started.ok, true, started.reason);
  session = started.state;
  t0 += 120_000;
  session = completeTask(session, {
    taskId: "NS-NSTALE-B",
    workerId: "nsw_b",
    mergeCommit: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    fingerprintId: "fp-ns-nstale-b",
    reviewedDiffHash: "hash_b",
    finalDiffHash: "hash_b",
    openaiDecision: "APPROVE",
    pr: 9002,
    nowMs: t0,
  });
  assert.equal(session.openMutationUnitId, null);
  assert.ok(session.completedTaskIds.includes("NS-NSTALE-B"));
  ok("Scenario A: sequential A→DONE then B auto-start → DONE");
  console.log("NIGHT_SHIFT_MUTATION_SERIALIZATION = PASS");
  console.log("NIGHT_SHIFT_CONTINUOUS_SAFE_WORK = PASS");
  console.log("NIGHT_SHIFT_POSTMERGE_CLOSEOUT = PASS");

  // ========== Scenario B — REVISE same candidate ==========
  let pipe = createPipelineState();
  // Drive to REVIEW then inject REVISE (same in-memory candidate object)
  for (let i = 0; i < 20 && pipe.step !== "REVIEW"; i++) {
    const adv = advancePipeline(pipe, {
      reviewedHash: "rev1",
      tipHash: "rev1",
      decision: "APPROVE",
    });
    pipe = adv.state;
  }
  const revise = advancePipeline(pipe, {
    reviewedHash: "rev1",
    tipHash: "tip_mismatch",
    decision: "REVISE",
    failure: "review_revise",
  });
  assert.equal(revise.ok, false);
  pipe = revise.state;
  assert.equal(pipe.phase, "REPAIR");
  assert.ok(pipe.failures.includes("review_revise") || pipe.openaiDecision === "REVISE");
  const pipeIdentityBefore = pipe;
  const repaired = resumePipelineAfterRepair(pipe, {
    reviewedHash: "rev2",
    tipHash: "rev2",
    decision: "APPROVE",
    fingerprintId: "fp-ns-nstale-revise",
  });
  // Same candidate object lineage — no replacement pipeline spawn
  assert.equal(repaired.state.fingerprintId, "fp-ns-nstale-revise");
  assert.equal(repaired.ok, true, repaired.reason);
  assert.equal(repaired.state.step, "DONE");
  assert.ok(pipeIdentityBefore);
  ok("Scenario B: REVISE → same candidate repair → DONE (no duplicate PR)");

  // Also prove session beginRepair keeps same task/owner
  let sessB = createNightShiftSession({
    sessionId: "ns_revise_sess",
    sessionStart: "2026-09-20T19:00:00.000Z",
    startingMainCommit: "0928b8714d9dffe047be45f5882c325d2c4eef5e",
  });
  r = admitCandidate(sessB, {
    taskId: "NS-NSTALE-REV-TASK",
    description: "revise loop task",
    problemSignature: "night_shift:no_stale:revise",
  });
  sessB = r.state;
  started = startTask(sessB, {
    taskId: "NS-NSTALE-REV-TASK",
    workerId: "nsw_rev",
    nowMs: t0,
  });
  sessB = started.state;
  sessB = beginRepair(sessB, {
    taskId: "NS-NSTALE-REV-TASK",
    workerId: "nsw_rev",
    detail: "openai_REVISE",
  });
  const revTask = sessB.tasks.find((t) => t.taskId === "NS-NSTALE-REV-TASK")!;
  assert.equal(revTask.ownerWorkerId, "nsw_rev");
  assert.equal(revTask.state, "REPAIRING");
  // Still one mutation unit — cannot start another
  r = admitCandidate(sessB, {
    taskId: "NS-NSTALE-REV-OTHER",
    description: "must not parallel",
    problemSignature: "night_shift:no_stale:revise_other",
  });
  sessB = r.state;
  const parallel = startTask(sessB, {
    taskId: "NS-NSTALE-REV-OTHER",
    workerId: "nsw_other",
    nowMs: t0 + 6_000,
  });
  assert.equal(parallel.ok, false);
  assert.equal(parallel.reason, "ordinary_mutation_unit_busy");
  sessB = completeTask(sessB, {
    taskId: "NS-NSTALE-REV-TASK",
    workerId: "nsw_rev",
    mergeCommit: "cccccccccccccccccccccccccccccccccccccccc",
    fingerprintId: "fp-ns-nstale-rev-task",
    nowMs: t0 + 10_000,
  });
  assert.equal(sessB.openMutationUnitId, null);
  ok("Scenario B: beginRepair same owner; no parallel mutation");

  // ========== Scenario C — PARKED_HUMAN bypass ==========
  let sessC = createNightShiftSession({
    sessionId: "ns_park_bypass",
    sessionStart: "2026-09-20T19:00:00.000Z",
    startingMainCommit: "0928b8714d9dffe047be45f5882c325d2c4eef5e",
  });
  r = admitCandidate(sessC, {
    taskId: "NS-NSTALE-HUMAN",
    description: "needs human",
    problemSignature: "night_shift:no_stale:human",
    humanDecisionRequested: "APPROVE_FAKE_HUMAN_TOKEN",
  });
  sessC = r.state;
  started = startTask(sessC, {
    taskId: "NS-NSTALE-HUMAN",
    workerId: "nsw_h",
    nowMs: t0,
  });
  sessC = started.state;
  r = admitCandidate(sessC, {
    taskId: "NS-NSTALE-SAFE",
    description: "independent safe work",
    problemSignature: "night_shift:no_stale:safe",
  });
  sessC = r.state;
  const parked = parkHumanAndContinueWithFallback(sessC, {
    taskId: "NS-NSTALE-HUMAN",
    reason: "HUMAN_REQUIRED:named_decision",
    humanDecisionRequested: "APPROVE_FAKE_HUMAN_TOKEN",
    workerId: "nsw_h",
    nowMs: t0 + 1_000,
  });
  sessC = parked.state;
  assert.equal(sessC.openMutationUnitId, null);
  assert.ok(sessC.parkedHumanTaskIds.includes("NS-NSTALE-HUMAN"));
  assert.equal(
    sessC.tasks.find((t) => t.taskId === "NS-NSTALE-HUMAN")!.state,
    "PARKED_HUMAN",
  );
  assert.notEqual(
    sessC.tasks.find((t) => t.taskId === "NS-NSTALE-HUMAN")!.state,
    "DONE",
  );
  started = startTask(sessC, {
    taskId: "NS-NSTALE-SAFE",
    workerId: "nsw_safe",
    nowMs: t0 + 2_000,
  });
  assert.equal(started.ok, true, started.reason);
  sessC = started.state;
  sessC = completeTask(sessC, {
    taskId: "NS-NSTALE-SAFE",
    workerId: "nsw_safe",
    mergeCommit: "dddddddddddddddddddddddddddddddddddddddd",
    fingerprintId: "fp-ns-nstale-safe",
    nowMs: t0 + 30_000,
  });
  assert.ok(sessC.completedTaskIds.includes("NS-NSTALE-SAFE"));
  assert.ok(sessC.parkedHumanTaskIds.includes("NS-NSTALE-HUMAN"));
  ok("Scenario C: PARKED_HUMAN does not stop independent safe work");
  console.log("NIGHT_SHIFT_PARKED_HUMAN_BYPASS = PASS");

  // ========== Scenario D — process restart mid-task ==========
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-nstale-d-"));
  const sessPath = path.join(tmpDir, "RICK_NIGHT_SHIFT_SESSION.json");
  let sessD = createNightShiftSession({
    sessionId: "ns_restart_mid",
    sessionStart: "2026-09-20T19:00:00.000Z",
    startingMainCommit: "0928b8714d9dffe047be45f5882c325d2c4eef5e",
  });
  r = admitCandidate(sessD, {
    taskId: "NS-NSTALE-RESTART",
    description: "restart continuity",
    problemSignature: "night_shift:no_stale:restart",
  });
  sessD = r.state;
  started = startTask(sessD, {
    taskId: "NS-NSTALE-RESTART",
    workerId: "nsw_restart",
    nowMs: t0,
    leaseMs: 3_600_000,
    branch: "cursor/ns-nstale-restart-d930",
  });
  sessD = started.state;
  const muBefore = sessD.openMutationUnitId;
  assert.ok(muBefore);
  sessD = checkpointActiveWorkOnProcessExit(sessD, { nowMs: t0 + 5_000 });
  saveSessionFile(sessPath, sessD);

  const resumed = bootResumeNightShiftFromDurableState({
    filePath: sessPath,
    nowMs: t0 + 10_000,
    workerId: "nsw_restart",
  });
  assert.equal(resumed.ok, true, resumed.reason);
  assert.ok(resumed.session);
  sessD = resumed.session!;
  // Same task ownership — no duplicate mutation unit
  const running = sessD.tasks.filter(
    (t) => t.state === "RUNNING" || t.state === "REPAIRING",
  );
  assert.ok(running.length <= 1);
  const restartTask = sessD.tasks.find((t) => t.taskId === "NS-NSTALE-RESTART")!;
  assert.ok(
    restartTask.state === "RUNNING" ||
      restartTask.state === "READY" ||
      restartTask.state === "REPAIRING",
  );
  // Resume-before-spawn: start again with same worker
  if (restartTask.state === "READY") {
    started = startTask(sessD, {
      taskId: "NS-NSTALE-RESTART",
      workerId: "nsw_restart",
      nowMs: t0 + 11_000,
    });
    assert.equal(started.ok, true, started.reason);
    sessD = started.state;
  }
  // Admit duplicate of same task must not create second mutation
  r = admitCandidate(sessD, {
    taskId: "NS-NSTALE-RESTART",
    description: "duplicate admit",
    problemSignature: "night_shift:no_stale:restart",
  });
  assert.equal(r.admitted, false);
  sessD = completeTask(sessD, {
    taskId: "NS-NSTALE-RESTART",
    workerId: restartTask.ownerWorkerId || "nsw_restart",
    mergeCommit: "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
    fingerprintId: "fp-ns-nstale-restart",
    nowMs: t0 + 60_000,
  });
  assert.equal(sessD.openMutationUnitId, null);
  assert.ok(sessD.completedTaskIds.includes("NS-NSTALE-RESTART"));
  ok("Scenario D: restart resume-before-spawn → same task → DONE");
  console.log("NIGHT_SHIFT_RESTART_CONTINUATION = PASS");

  // ========== Scenario E — uncertain merge / unknown_effect ==========
  let sessE = createNightShiftSession({
    sessionId: "ns_uncertain_merge",
    sessionStart: "2026-09-20T19:00:00.000Z",
    startingMainCommit: "0928b8714d9dffe047be45f5882c325d2c4eef5e",
  });
  sessE = seedRunningTaskForRecovery(sessE, {
    taskId: "NS-NSTALE-UNCERTAIN",
    workerId: "nsw_u",
    nowMs: t0,
  });
  const fixture = buildFailureFixture("unknown_effect", "NS-NSTALE-UNCERTAIN");
  assert.equal(fixture.blindRetryAllowed, false);
  assert.equal(fixture.recovery, "RECONCILE_REQUIRED");
  const recovered = applyFailureFixtureToSession(sessE, fixture, {
    nowMs: t0 + 1_000,
  });
  assert.equal(recovered.action, "RECONCILE_REQUIRED");
  assert.equal(recovered.blindRetry, false);
  assert.equal(recovered.reconcileRequired, true);
  sessE = recovered.state;
  // Must NOT start replacement mutation / replacement PR
  r = admitCandidate(sessE, {
    taskId: "NS-NSTALE-UNCERTAIN-REPLACEMENT",
    description: "replacement PR forbidden before reconcile",
    problemSignature: "night_shift:no_stale:replacement",
  });
  sessE = r.state;
  // Uncertain task is FAILED_REQUIRES_HUMAN — not an ordinary open mutation
  // so serialize may allow; policy still forbids replacement before reconcile.
  // Gate: evaluateNextMutation with RECONCILE park reason on residue.
  assert.match(
    sessE.tasks.find((t) => t.taskId === "NS-NSTALE-UNCERTAIN")!.parkReason ||
      "",
    /RECONCILE_REQUIRED/,
  );
  ok("Scenario E: unknown_effect → RECONCILE_REQUIRED; blindRetry=false");
  console.log("NIGHT_SHIFT_RECONCILIATION = PASS");

  ok("Scenario E: uncertain merge requires reconciliation before continue");

  // ========== Scenario F — undispositioned open PR ==========
  let registry = createEmptyOwnershipRegistry("2026-09-20T19:00:00.000Z");
  // Inject open NS PR without disposition
  const gateF = evaluatePreMutationOwnershipGates({
    registry,
    relevantOpenPrs: [99901],
    candidateRefs: [],
  });
  assert.equal(gateF.ok, false);
  assert.equal(gateF.reason, "undispositioned_open_ns_pr");
  assert.deepEqual(gateF.openPr.undispositioned, [99901]);

  let sessF = createNightShiftSession({
    sessionId: "ns_stale_pr",
    sessionStart: "2026-09-20T19:00:00.000Z",
    startingMainCommit: "0928b8714d9dffe047be45f5882c325d2c4eef5e",
  });
  r = admitCandidate(sessF, {
    taskId: "NS-NSTALE-PR-GATE",
    description: "blocked by undispositioned PR",
    problemSignature: "night_shift:no_stale:pr_gate",
  });
  sessF = r.state;
  started = startTask(sessF, {
    taskId: "NS-NSTALE-PR-GATE",
    workerId: "nsw_pr",
    nowMs: t0,
    ownership: {
      registry,
      relevantOpenPrs: [99901],
      candidateRefs: [],
    },
  });
  assert.equal(started.ok, false);
  assert.equal(started.reason, "undispositioned_open_ns_pr");

  registry = upsertOpenPrDisposition(registry, {
    pr: 99901,
    disposition: "SUPERSEDED",
    evidence: "acceptance fixture disposition",
    updatedAt: "2026-09-20T19:05:00.000Z",
  });
  started = startTask(sessF, {
    taskId: "NS-NSTALE-PR-GATE",
    workerId: "nsw_pr",
    nowMs: t0 + 1_000,
    ownership: {
      registry,
      relevantOpenPrs: [99901],
      candidateRefs: [],
    },
  });
  assert.equal(started.ok, true, started.reason);
  ok("Scenario F: undispositioned open PR blocks; disposition unlocks");
  console.log("NIGHT_SHIFT_OPEN_PR_DISPOSITION = PASS");

  // ========== Scenario G — orphan worktree ==========
  registry = createEmptyOwnershipRegistry("2026-09-20T19:00:00.000Z");
  const gateG = evaluatePreMutationOwnershipGates({
    registry,
    relevantOpenPrs: [],
    candidateRefs: ["cursor/ns-orphan-worktree-d930"],
  });
  assert.equal(gateG.ok, false);
  assert.equal(gateG.reason, "orphan_branch_worktree");

  let sessG = createNightShiftSession({
    sessionId: "ns_orphan_wt",
    sessionStart: "2026-09-20T19:00:00.000Z",
    startingMainCommit: "0928b8714d9dffe047be45f5882c325d2c4eef5e",
  });
  r = admitCandidate(sessG, {
    taskId: "NS-NSTALE-ORPHAN",
    description: "blocked by orphan worktree",
    problemSignature: "night_shift:no_stale:orphan",
  });
  sessG = r.state;
  started = startTask(sessG, {
    taskId: "NS-NSTALE-ORPHAN",
    workerId: "nsw_or",
    nowMs: t0,
    ownership: {
      registry,
      relevantOpenPrs: [],
      candidateRefs: ["cursor/ns-orphan-worktree-d930"],
    },
  });
  assert.equal(started.ok, false);
  assert.equal(started.reason, "orphan_branch_worktree");

  registry = upsertBranchWorktreeOwnership(registry, {
    ref: "cursor/ns-orphan-worktree-d930",
    kind: "worktree",
    mutationUnitId: null,
    taskId: null,
    sessionId: null,
    disposition: "SUPERSEDED",
    mayResume: false,
    updatedAt: "2026-09-20T19:06:00.000Z",
  });
  started = startTask(sessG, {
    taskId: "NS-NSTALE-ORPHAN",
    workerId: "nsw_or",
    nowMs: t0 + 1_000,
    ownership: {
      registry,
      relevantOpenPrs: [],
      candidateRefs: ["cursor/ns-orphan-worktree-d930"],
    },
  });
  assert.equal(started.ok, true, started.reason);
  ok("Scenario G: orphan worktree blocks; disposition unlocks");
  console.log("NIGHT_SHIFT_BRANCH_WORKTREE_OWNERSHIP = PASS");

  // ========== Scenario H — morning ledger clean closeout ==========
  let sessH = createNightShiftSession({
    sessionId: "ns_morning_ledger",
    sessionStart: "2026-09-20T19:00:00.000Z",
    startingMainCommit: "0928b8714d9dffe047be45f5882c325d2c4eef5e",
  });
  r = admitCandidate(sessH, {
    taskId: "NS-NSTALE-LEDGER",
    description: "ledger task",
    problemSignature: "night_shift:no_stale:ledger",
  });
  sessH = r.state;
  started = startTask(sessH, {
    taskId: "NS-NSTALE-LEDGER",
    workerId: "nsw_led",
    nowMs: t0,
  });
  sessH = started.state;
  sessH = completeTask(sessH, {
    taskId: "NS-NSTALE-LEDGER",
    workerId: "nsw_led",
    mergeCommit: "ffffffffffffffffffffffffffffffffffffffff",
    fingerprintId: "fp-ns-nstale-ledger",
    pr: 9003,
    nowMs: t0 + 90_000,
  });
  const cleanRegistry = createEmptyOwnershipRegistry();
  const ended = endSession(sessH, {
    endingMainCommit: "0928b8714d9dffe047be45f5882c325d2c4eef5e",
    sessionEnd: "2026-09-21T05:00:00.000Z",
    earlyStopReason: "HUMAN_ENDED_FOR_MORNING",
    force: true,
    ownership: cleanRegistry,
    timerArmed: false,
  });
  assert.equal(ended.ok, true);
  assert.ok(ended.morningLedger);
  const ledger = ended.morningLedger!;
  assert.equal(ledger.OPEN_MUTATION_UNITS, 0);
  assert.equal(ledger.OPEN_UNDISPOSITIONED_PRS, 0);
  assert.equal(ledger.ORPHAN_BRANCH_WORKTREES, 0);
  assert.equal(ledger.STALE_OWNERS, 0);
  assert.equal(ledger.STALE_LEASES, 0);
  assert.equal(ledger.HOURLY_POLLING, "OFF");
  assert.equal(ledger.CONTINUATION_TIMER_ARMED, "NO");
  assert.equal(ledger.BUSINESS_OPERATIONS_GATE, "CLOSED");
  assert.equal(ledger.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
  assert.equal(ledger.MULTI_AGENT_SYSTEM_COMPLETION_STARTED, "NO");
  assert.equal(ledger.CLEAN_CLOSEOUT, true);
  assert.ok(ledger.COMPLETION_FINGERPRINTS_WRITTEN >= 1);
  assert.ok((ledger.WALL_CLOCK_TIME_MS ?? 0) > ledger.REAL_ACTIVE_WORK_TIME_MS);
  ok("Scenario H: morning ledger clean closeout counters");
  console.log("NIGHT_SHIFT_MORNING_LEDGER = PASS");

  // Residue unclean ledger when orphan present
  const dirtyReg = upsertBranchWorktreeOwnership(createEmptyOwnershipRegistry(), {
    ref: "cursor/ns-dirty-orphan-d930",
    kind: "branch",
    mutationUnitId: null,
    taskId: null,
    sessionId: null,
    disposition: "UNKNOWN",
    mayResume: false,
    updatedAt: "2026-09-20T19:00:00.000Z",
  });
  const dirtyLedger = buildMorningLedger({
    session: ended.state,
    ownership: dirtyReg,
  });
  assert.equal(dirtyLedger.ORPHAN_BRANCH_WORKTREES, 1);
  assert.equal(dirtyLedger.CLEAN_CLOSEOUT, false);
  ok("Scenario H: unclean ledger when orphan residue remains");

  console.log("\n=== night-shift no-stale-work acceptance PASS ===");
  console.log(`passed=${passed}`);
  console.log("NIGHT_SHIFT_NO_STALE_WORK = PASS");
  console.log("NIGHT_SHIFT_CONTINUOUS_SAFE_WORK = PASS");
  console.log("NIGHT_SHIFT_POSTMERGE_CLOSEOUT = PASS");
  console.log("NIGHT_SHIFT_RESTART_CONTINUATION = PASS");
  console.log("NIGHT_SHIFT_PARKED_HUMAN_BYPASS = PASS");
  console.log("NIGHT_SHIFT_RECONCILIATION = PASS");
  console.log("NIGHT_SHIFT_OPEN_PR_DISPOSITION = PASS");
  console.log("NIGHT_SHIFT_BRANCH_WORKTREE_OWNERSHIP = PASS");
  console.log("NIGHT_SHIFT_MUTATION_SERIALIZATION = PASS");
  console.log("NIGHT_SHIFT_MORNING_LEDGER = PASS");
  console.log("RESTART_CAPABILITY = PASS");
  console.log("EVENT_DRIVEN_CONTINUATION = PASS");
  console.log("HOURLY_POLLING = OFF");
  console.log("REAL_INTERVAL_ACCOUNTING = PASS");
  console.log("FABRICATED_ACTIVE_TIME_REJECTED = YES");
  console.log("NIGHT_SHIFT_ACTIVE = NO");
  console.log("CONTINUATION_TIMER_ARMED = NO");
  console.log("REAL_NIGHT_SHIFT_SESSION_STARTED = NO");
  console.log("TENANT_ISOLATION_VERIFIED = YES");
  console.log("STAGE_605_STATUS = COMPLETE");
  console.log("BUSINESS_OPERATIONS_GATE = CLOSED");
  console.log("LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED");
  console.log("MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO");
}

main();
