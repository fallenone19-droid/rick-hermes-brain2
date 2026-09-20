#!/usr/bin/env npx tsx
/**
 * Night Shift controller hardening smoke (Phases 1–3).
 * Deterministic: queue, park-and-continue, resume-before-spawn, leases, reclaim.
 * No live mutation. No Stage 605 / BOG / C2B.
 */
import assert from "node:assert/strict";
import {
  COMPLETED_FINGERPRINT_REGISTRY,
  admitCandidate,
  advanceOnEvent,
  beginRepair,
  completeTask,
  createNightShiftSession,
  endSession,
  evaluateSpawnGate,
  hashesMatch,
  isForbiddenNightShiftMutation,
  parkHumanAndContinue,
  parkHumanAndContinueWithFallback,
  reclaimAbandonedWorkers,
  resumeSession,
  selectNextTask,
  startTask,
  acquireTaskLease,
  reclaimStaleLease,
  markLeaseExpired,
  heartbeatLease,
  releaseLease,
  makeWorkerId,
  evaluateSpawnGateWithLeases,
  transitionLeaseState,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  assert.equal(COMPLETED_FINGERPRINT_REGISTRY.hourlyPolling, undefined);
  ok("registry intact");

  // --- Spawn gate: already done / parked / new ---
  const done = evaluateSpawnGate({
    taskId: "TI-D6B",
    problemSignature: "stage605:ti-d6b-cc-schema",
    rootCauseSignature: "ti_d6b_cc_app_db_schema_v2_to_v3_tenant_columns",
    affectedFiles: ["src/lib/rick-tenant-data-migration/d6b-ops.ts"],
  });
  assert.equal(done.action, "SKIP_ALREADY_DONE");
  assert.equal(done.matchedFingerprintId, "fp-pr-158");
  ok("TI-D6B rediscovery → SKIP_ALREADY_DONE (fp-pr-158)");

  const parked = evaluateSpawnGate({ taskId: "TI-D6C" });
  assert.equal(parked.action, "PARK_HUMAN");
  ok("TI-D6C → PARK_HUMAN (continue, do not implement)");

  const c2b = evaluateSpawnGate({ taskId: "TI-C2B" });
  assert.equal(c2b.action, "PARK_HUMAN");
  ok("TI-C2B → PARK_HUMAN");

  const novel = evaluateSpawnGate({
    taskId: "NS-CTRL-SMOKE-001",
    problemSignature: "night_shift:controller_hardening_session_v1",
    affectedFiles: ["src/lib/rick-night-shift/session-controller.ts"],
  });
  assert.equal(novel.action, "SPAWN");
  ok("novel ordinary → SPAWN");

  const resumeWorker = evaluateSpawnGate({
    taskId: "NS-CTRL-SMOKE-001b",
    problemSignature: "night_shift:controller_hardening_resume",
    existingWorkerId: "nsw_abc123",
  });
  assert.equal(resumeWorker.action, "RESUME");
  assert.equal(resumeWorker.resumeWorkerId, "nsw_abc123");
  ok("existing worker → RESUME before spawn");

  const resumePr = evaluateSpawnGate({
    taskId: "NS-CTRL-SMOKE-001c",
    problemSignature: "night_shift:controller_hardening_pr",
    existingPr: 999,
    existingBranch: "cursor/night-shift-controller-hardening-8b32",
  });
  assert.equal(resumePr.action, "RESUME");
  ok("existing PR/branch → RESUME");

  // evaluateSpawnGateWithLeases resolves ACTIVE lease → RESUME
  const leaseForGate = acquireTaskLease({
    taskId: "NS-LEASE-GATE",
    ownerWorkerId: "nsw_gate",
    phase: "IMPLEMENT",
    nowMs: Date.parse("2026-09-18T22:00:00.000Z"),
    leaseMs: 60_000,
  });
  assert.ok(leaseForGate.lease);
  const withLease = evaluateSpawnGateWithLeases({
    taskId: "NS-LEASE-GATE",
    problemSignature: "night_shift:spawn_gate_with_leases",
    leases: [leaseForGate.lease!],
    nowMs: Date.parse("2026-09-18T22:00:30.000Z"),
  });
  assert.equal(withLease.action, "RESUME");
  assert.equal(withLease.resumeWorkerId, "nsw_gate");
  ok("evaluateSpawnGateWithLeases → RESUME active owner");

  // --- Session lifecycle ---
  let session = createNightShiftSession({
    sessionId: "ns_test_controller",
    sessionStart: "2026-09-18T22:08:54.000Z",
    startingMainCommit: "11754970cd7fec255908ab98bdeda2bb25b3f168",
  });
  assert.equal(session.hourlyPolling, "OFF");
  assert.equal(session.walls.STAGE_605_STATUS, "COMPLETE");
  assert.equal(session.walls.TENANT_ISOLATION_VERIFIED, "YES");
  assert.equal(session.walls.BUSINESS_OPERATIONS_GATE, "CLOSED");
  ok("session created with walls + HOURLY_POLLING=OFF");

  // Skip already-done candidate
  let r = admitCandidate(session, {
    taskId: "TI-D6B",
    description: "must not rediscover D6B",
    problemSignature: "stage605:ti-d6b-cc-schema",
    rootCauseSignature: "ti_d6b_cc_app_db_schema_v2_to_v3_tenant_columns",
  });
  session = r.state;
  assert.equal(r.admitted, false);
  assert.equal(r.action, "SKIP_ALREADY_DONE");
  assert.equal(session.skippedAlreadyDone.length, 1);
  ok("admitCandidate skips ALREADY_COMPLETED");

  // Park human and continue
  r = admitCandidate(session, {
    taskId: "TI-D6C",
    description: "Hermes repartition — not authorized",
    humanDecisionRequested: "APPROVE_TI_D6C_* named decision",
  });
  session = r.state;
  assert.equal(r.admitted, true);
  assert.equal(r.action, "PARK_HUMAN");
  assert.equal(session.status, "PARKED_HUMAN_CONTINUE");
  assert.ok(session.parkedHumanTaskIds.includes("TI-D6C"));
  ok("park human does not stop session (PARKED_HUMAN_CONTINUE)");

  // Admit ordinary work and keep going
  r = admitCandidate(session, {
    taskId: "NS-CTRL-SMOKE-001",
    description: "Night Shift controller hardening",
    problemSignature: "night_shift:controller_hardening_session_v1",
    affectedFiles: ["src/lib/rick-night-shift/session-controller.ts"],
  });
  session = r.state;
  assert.equal(r.admitted, true);
  assert.ok(["SPAWN", "RESUME"].includes(r.action));
  ok("ordinary candidate admitted while parked human exists");

  // Duplicate admission prevented
  r = admitCandidate(session, {
    taskId: "NS-CTRL-SMOKE-001",
    description: "duplicate",
    problemSignature: "night_shift:controller_hardening_session_v1",
  });
  session = r.state;
  assert.equal(r.admitted, false);
  assert.equal(r.action, "RESUME");
  assert.ok(session.duplicatePreventionEvents.length >= 1);
  ok("duplicate task admission prevented");

  // Select next — skips parked
  let sel = selectNextTask(session);
  assert.ok(sel.task);
  assert.equal(sel.task!.taskId, "NS-CTRL-SMOKE-001");
  ok("selectNextTask skips PARKED_HUMAN");

  // Start under lease
  const started = startTask(session, {
    taskId: "NS-CTRL-SMOKE-001",
    branch: "cursor/night-shift-controller-hardening-8b32",
    nowMs: Date.parse("2026-09-18T22:10:00.000Z"),
    leaseMs: 60_000,
  });
  session = started.state;
  assert.equal(started.ok, true);
  assert.ok(started.workerId);
  const workerId = started.workerId!;
  const running = session.tasks.find((t) => t.taskId === "NS-CTRL-SMOKE-001");
  assert.equal(running!.state, "RUNNING");
  assert.equal(running!.ownerWorkerId, workerId);
  ok("startTask acquires single-owner lease");

  // Second worker collision
  const collide = startTask(session, {
    taskId: "NS-CTRL-SMOKE-001",
    workerId: makeWorkerId("other"),
    nowMs: Date.parse("2026-09-18T22:10:30.000Z"),
    leaseMs: 60_000,
  });
  assert.equal(collide.ok, false);
  assert.equal(collide.reason, "lease_held_by_other_worker");
  ok("second worker cannot steal active lease");

  // Same owner reentrant OK
  const reenter = startTask(session, {
    taskId: "NS-CTRL-SMOKE-001",
    workerId,
    nowMs: Date.parse("2026-09-18T22:10:45.000Z"),
    leaseMs: 60_000,
  });
  session = reenter.state;
  assert.equal(reenter.ok, true);
  ok("same owner reentrant lease renew");

  // Heartbeat + non-owner release
  const leaseNow = session.leases.find((l) => l.taskId === "NS-CTRL-SMOKE-001");
  assert.ok(leaseNow);
  const hb = heartbeatLease({
    lease: leaseNow!,
    ownerWorkerId: workerId,
    nowMs: Date.parse("2026-09-18T22:11:00.000Z"),
    leaseMs: 60_000,
    event: "progress_implement",
    phase: "IMPLEMENT",
  });
  assert.equal(hb.ok, true);
  assert.equal(hb.reason, "heartbeat_ok");
  ok("heartbeatLease renews owner lease");
  const hbOther = heartbeatLease({
    lease: hb.lease,
    ownerWorkerId: makeWorkerId("intruder"),
    nowMs: Date.parse("2026-09-18T22:11:10.000Z"),
  });
  assert.equal(hbOther.ok, false);
  assert.equal(hbOther.reason, "not_lease_owner");
  ok("heartbeat rejects non-owner");
  const relOther = releaseLease({
    lease: hb.lease,
    ownerWorkerId: makeWorkerId("intruder2"),
  });
  assert.equal(relOther.ok, false);
  assert.equal(relOther.reason, "not_lease_owner");
  ok("releaseLease rejects non-owner");
  session = {
    ...session,
    leases: session.leases.map((l) =>
      l.taskId === "NS-CTRL-SMOKE-001" ? hb.lease : l,
    ),
  };

  // Repair same candidate
  session = beginRepair(session, {
    taskId: "NS-CTRL-SMOKE-001",
    workerId,
    detail: "fix smoke flake",
  });
  assert.equal(
    session.tasks.find((t) => t.taskId === "NS-CTRL-SMOKE-001")!.state,
    "REPAIRING",
  );
  assert.equal(
    session.tasks.find((t) => t.taskId === "NS-CTRL-SMOKE-001")!.repairCount,
    1,
  );
  ok("repair stays on same candidate (no duplicate spawn)");

  // Complete — 1h real elapsed from start (22:10 → 23:10)
  session = completeTask(session, {
    taskId: "NS-CTRL-SMOKE-001",
    workerId,
    mergeCommit: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    fingerprintId: "fp-pr-test",
    reviewedDiffHash: "abc",
    finalDiffHash: "abc",
    openaiReviewId: "sup_test",
    openaiDecision: "APPROVE",
    pr: 160,
    nowMs: Date.parse("2026-09-18T23:10:00.000Z"),
  });
  assert.equal(
    session.tasks.find((t) => t.taskId === "NS-CTRL-SMOKE-001")!.state,
    "DONE",
  );
  assert.equal(session.activeWorkMs, 3_600_000);
  ok("completeTask → DONE + active work accounting");

  // Event-driven advance
  const adv = advanceOnEvent(session, "TASK_COMPLETED", "next", {
    taskId: "NS-CTRL-SMOKE-001",
  });
  session = adv.state;
  assert.equal(adv.continued, true);
  ok("advanceOnEvent continues without polling");

  // Stale lease reclaim (ACTIVE → EXPIRED → RECLAIMED)
  const leaseAcq = acquireTaskLease({
    taskId: "NS-STALE",
    ownerWorkerId: "nsw_stale",
    phase: "IMPLEMENT",
    nowMs: Date.parse("2026-09-18T20:00:00.000Z"),
    leaseMs: 1_000,
  });
  assert.ok(leaseAcq.lease);
  const expired = markLeaseExpired({
    lease: leaseAcq.lease!,
    nowMs: Date.parse("2026-09-18T22:00:00.000Z"),
  });
  assert.equal(expired.changed, true);
  assert.equal(expired.lease.leaseState, "EXPIRED");
  ok("stale ACTIVE → EXPIRED");
  const reclaimed = reclaimStaleLease({
    lease: expired.lease,
    nowMs: Date.parse("2026-09-18T22:00:00.000Z"),
  });
  assert.equal(reclaimed.reclaimed, true);
  assert.equal(reclaimed.lease.leaseState, "RECLAIMED");
  ok("EXPIRED → RECLAIMED");
  const direct = reclaimStaleLease({
    lease: leaseAcq.lease!,
    nowMs: Date.parse("2026-09-18T22:00:00.000Z"),
  });
  assert.equal(direct.reclaimed, true);
  assert.equal(direct.lease.leaseState, "RECLAIMED");
  ok("stale lease reclaim (single call ACTIVE→RECLAIMED)");

  // transitionLeaseState explicit EXPIRED
  const acq2 = acquireTaskLease({
    taskId: "NS-TRANS",
    ownerWorkerId: "nsw_trans",
    phase: "TEST",
    nowMs: Date.parse("2026-09-18T20:00:00.000Z"),
    leaseMs: 60_000,
  });
  assert.ok(acq2.lease);
  const expiredOnly = transitionLeaseState(acq2.lease!, "EXPIRED");
  assert.equal(expiredOnly.leaseState, "EXPIRED");
  const fromExpired = reclaimStaleLease({
    lease: expiredOnly,
    nowMs: Date.parse("2026-09-18T22:00:00.000Z"),
  });
  assert.equal(fromExpired.reclaimed, true);
  assert.equal(fromExpired.lease.leaseState, "RECLAIMED");
  ok("transitionLeaseState EXPIRED → reclaim RECLAIMED");

  // Duplicate event / callback idempotency
  const beforeDup = session.events.length;
  const dup1 = advanceOnEvent(session, "QUEUE_MUTATED", "same_callback", {
    taskId: "NS-CTRL-SMOKE-001",
  });
  session = dup1.state;
  const afterFirst = session.events.length;
  const dup2 = advanceOnEvent(session, "QUEUE_MUTATED", "same_callback", {
    taskId: "NS-CTRL-SMOKE-001",
  });
  session = dup2.state;
  assert.equal(session.events.length, afterFirst);
  assert.ok(
    session.duplicatePreventionEvents.some((e) =>
      e.detail.includes("duplicate_event_ignored"),
    ),
  );
  assert.ok(afterFirst > beforeDup);
  ok("duplicate queue event ignored (idempotent)");

  // Abandoned worker recovery on session
  r = admitCandidate(session, {
    taskId: "NS-CRASH",
    description: "crash recovery fixture",
    problemSignature: "night_shift:crash_reclaim_fixture",
  });
  session = r.state;
  const crashStart = startTask(session, {
    taskId: "NS-CRASH",
    workerId: "nsw_crash",
    nowMs: Date.parse("2026-09-18T21:00:00.000Z"),
    leaseMs: 1_000,
  });
  session = crashStart.state;
  const { state: afterReclaim, reclaimed: ids } = reclaimAbandonedWorkers(
    session,
    Date.parse("2026-09-18T22:00:00.000Z"),
  );
  session = afterReclaim;
  assert.ok(ids.includes("NS-CRASH"));
  assert.equal(
    session.tasks.find((t) => t.taskId === "NS-CRASH")!.state,
    "READY",
  );
  ok("abandoned RUNNING → reclaim → READY");

  // NS-P40: time-expired ACTIVE lease must be reclaimed inside admitCandidate
  // before spawn-gate (otherwise SPAWN leaves a stale ACTIVE owner row).
  {
    const t0 = Date.parse("2026-09-18T23:00:00.000Z");
    const tLater = Date.parse("2026-09-18T23:30:00.000Z");
    let staleSess = createNightShiftSession({
      sessionStart: "2026-09-18T23:00:00.000Z",
      startingMainCommit: "11754970cd7fec255908ab98bdeda2bb25b3f168",
    });
    let ar = admitCandidate(staleSess, {
      taskId: "NS-STALE-LEASE",
      description: "owner with soon-expiring lease",
      problemSignature: "night_shift:stale_lease_admit_fixture",
      nowMs: t0,
    });
    staleSess = ar.state;
    const st = startTask(staleSess, {
      taskId: "NS-STALE-LEASE",
      workerId: "nsw_stale",
      nowMs: t0,
      leaseMs: 60_000,
    });
    staleSess = st.state;
    assert.equal(
      staleSess.leases.find((l) => l.taskId === "NS-STALE-LEASE")!.leaseState,
      "ACTIVE",
    );
    ar = admitCandidate(staleSess, {
      taskId: "NS-AFTER-STALE",
      description: "admitted after stale lease expiry",
      problemSignature: "night_shift:after_stale_admit_fixture",
      nowMs: tLater,
    });
    staleSess = ar.state;
    assert.ok(ar.admitted);
    const staleLease = staleSess.leases.find((l) => l.taskId === "NS-STALE-LEASE");
    assert.ok(staleLease);
    assert.equal(staleLease!.leaseState, "RECLAIMED");
    assert.equal(
      staleSess.tasks.find((t) => t.taskId === "NS-STALE-LEASE")!.state,
      "READY",
    );
    assert.equal(
      staleSess.leases.filter(
        (l) =>
          l.leaseState === "ACTIVE" && Date.parse(l.expiresAt) <= tLater,
      ).length,
      0,
    );
    assert.ok(
      staleSess.duplicatePreventionEvents.some((e) =>
        e.detail.includes("reclaim_before_admit: NS-STALE-LEASE"),
      ),
    );
    ok("admitCandidate reclaim-before-admit clears expired ACTIVE lease");
  }

  // Park mid-flight and continue to next
  r = admitCandidate(session, {
    taskId: "NS-HUMAN",
    description: "needs michael",
    problemSignature: "night_shift:needs_human_fixture",
  });
  session = r.state;
  const hs = startTask(session, {
    taskId: "NS-HUMAN",
    workerId: "nsw_h",
    nowMs: Date.parse("2026-09-18T22:20:00.000Z"),
  });
  session = hs.state;
  session = parkHumanAndContinue(session, {
    taskId: "NS-HUMAN",
    workerId: "nsw_h",
    reason: "SENSITIVE_HUMAN_REQUIRED",
    humanDecisionRequested: "Michael review PR",
  });
  assert.equal(session.status, "PARKED_HUMAN_CONTINUE");
  sel = selectNextTask(session);
  // NS-CRASH should be READY after reclaim
  assert.ok(sel.task);
  assert.equal(sel.task!.taskId, "NS-CRASH");
  ok("park-human-and-continue selects next eligible task");

  // NO-IDLE: park merge-blocked tip work → same-tick non-stack fallback
  {
    let idleSess = createNightShiftSession({
      sessionId: "night-shift__no-idle-test",
      startingMainCommit: "maindeadbeef",
      nowMs: Date.parse("2026-09-19T02:00:00.000Z"),
    });
    idleSess = admitCandidate(idleSess, {
      taskId: "NS-P58-TIP",
      description: "tip-stack deepen while merge parked",
      problemSignature: "night_shift:tip_stack_deepen",
    }).state;
    idleSess = admitCandidate(idleSess, {
      taskId: "NS-AUDIT-FALLBACK",
      description: "safe non-stack audit",
      problemSignature: "night_shift:non_stack_audit",
    }).state;
    const tipStart = startTask(idleSess, {
      taskId: "NS-P58-TIP",
      workerId: "nsw_tip",
      nowMs: Date.parse("2026-09-19T02:00:01.000Z"),
    });
    idleSess = tipStart.state;
    const parked = parkHumanAndContinueWithFallback(idleSess, {
      taskId: "NS-P58-TIP",
      workerId: "nsw_tip",
      reason: "PARKED_MERGE_CAPABILITY",
      humanDecisionRequested: "Restore Origin merge capability",
      sourcePrCreationParked: true,
    });
    idleSess = parked.state;
    assert.equal(parked.idleGapMs, 0);
    assert.equal(idleSess.status, "PARKED_HUMAN_CONTINUE");
    assert.ok(parked.nextTask);
    assert.equal(parked.nextTask!.taskId, "NS-AUDIT-FALLBACK");
    assert.equal(parked.needsNonStackDiscovery, false);
    assert.ok(
      idleSess.events.some((e) => e.detail.includes("fallback_selected NS-AUDIT-FALLBACK")),
    );
    ok("NO-IDLE: park merge-blocked tip selects non-stack fallback same tick");
  }

  // Hash binding
  assert.equal(
    hashesMatch({
      reviewedDiffHash: "aaa",
      finalDiffHash: "aaa",
      currentPrDiffHash: "aaa",
    }).ok,
    true,
  );
  assert.equal(
    hashesMatch({
      reviewedDiffHash: "aaa",
      finalDiffHash: "bbb",
      currentPrDiffHash: "aaa",
    }).ok,
    false,
  );
  assert.equal(
    hashesMatch({
      reviewedDiffHash: null,
      finalDiffHash: "aaa",
      currentPrDiffHash: "aaa",
    }).reason,
    "missing_hash",
  );
  ok("exact hash triple equality gate");

  // Forbidden mutations
  assert.equal(isForbiddenNightShiftMutation("TI-D6C"), true);
  assert.equal(isForbiddenNightShiftMutation("NS-CTRL-SMOKE-001"), false);
  ok("Stage 605 / C2B forbidden mutation guard");

  // Resume + end
  session = resumeSession(session);
  assert.equal(session.status, "ACTIVE");
  assert.equal(session.hourlyPolling, "OFF");
  ok("session resume");

  const ended = endSession(session, {
    endingMainCommit: "11754970cd7fec255908ab98bdeda2bb25b3f168",
    sessionEnd: "2026-09-18T22:30:00.000Z",
    force: true, // pre-minimum fixture; gate covered in post-block-resume smoke
  });
  session = ended.state;
  assert.equal(ended.ok, true);
  assert.equal(session.status, "SESSION_COMPLETE");
  ok("session end");

  console.log(`\n=== night-shift controller smoke PASS (${passed}) ===`);
  console.log("NIGHT_SHIFT_CONTROLLER_HARDENING = PASS");
  console.log("HOURLY_POLLING = OFF");
  console.log("RESUME_BEFORE_SPAWN = PASS");
  console.log("WORKER_LEASE = PASS");
  console.log("PARK_HUMAN_AND_CONTINUE = PASS");
  console.log("DUPLICATE_PREVENTION = PASS");
  console.log("STAGE_605_STATUS = COMPLETE");
  console.log("TENANT_ISOLATION_VERIFIED = YES");
  console.log("BUSINESS_OPERATIONS_GATE = CLOSED");
}

main();
