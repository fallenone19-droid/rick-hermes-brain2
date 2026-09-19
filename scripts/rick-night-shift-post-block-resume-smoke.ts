#!/usr/bin/env npx tsx
/**
 * NS-P61: Post-block resume + 10h gate + no-idle invariant (deterministic).
 *
 * Exact failure: merge park → PARKED_HUMAN_CONTINUE → fallback → restore merge
 * capability → BLOCK_RESOLVED → auto-select next ordinary task (no human prompt).
 */
import assert from "node:assert/strict";
import {
  admitCandidate,
  assertActiveSessionHasTaskOrEligibleWork,
  completeTask,
  createNightShiftSession,
  endSession,
  evaluateSessionCompletionGate,
  MINIMUM_ACTIVE_WORK_MS,
  parkHumanAndContinueWithFallback,
  reconcileActiveSession,
  recordActiveWorkMs,
  resolveBlockAndContinue,
  startTask,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed += 1;
  console.log(`ok  ${msg}`);
}

const t0 = Date.parse("2026-09-19T10:00:00.000Z");

// --- Scenario: exact Night Shift early-stop failure ---
let session = createNightShiftSession({
  sessionId: "night-shift__post-block-resume-test",
  startingMainCommit: "maindeadbeef01",
  sessionStart: new Date(t0).toISOString(),
});

// Ordinary task
let r = admitCandidate(session, {
  taskId: "NS-ORD-001",
  description: "ordinary controller work",
  problemSignature: "night_shift:ordinary_001",
  nowMs: t0,
});
session = r.state;
assert.equal(r.admitted, true);
let st = startTask(session, {
  taskId: "NS-ORD-001",
  workerId: "nsw_ord",
  nowMs: t0 + 1000,
});
session = st.state;
assert.equal(st.ok, true);
ok("start ordinary task");

// Simulate merge permission failure → park with fallback ready
r = admitCandidate(session, {
  taskId: "NS-FALLBACK-001",
  description: "safe non-stack audit fallback",
  problemSignature: "night_shift:non_stack_audit_001",
  nowMs: t0 + 2000,
});
session = r.state;
assert.equal(r.admitted, true);

const parked = parkHumanAndContinueWithFallback(session, {
  taskId: "NS-ORD-001",
  workerId: "nsw_ord",
  reason: "MERGE_CAPABILITY_BLOCKED token_not_scoped",
  humanDecisionRequested: "Restore Origin merge capability",
  sourcePrCreationParked: true,
});
session = parked.state;
assert.equal(session.status, "PARKED_HUMAN_CONTINUE");
assert.equal(parked.idleGapMs, 0);
assert.ok(parked.nextTask);
assert.equal(parked.nextTask!.taskId, "NS-FALLBACK-001");
ok("merge block parks + same-tick fallback select");

// Start fallback worker
st = startTask(session, {
  taskId: "NS-FALLBACK-001",
  workerId: "nsw_fb",
  nowMs: t0 + 3000,
});
session = st.state;
assert.equal(st.ok, true);
session = completeTask(session, {
  taskId: "NS-FALLBACK-001",
  workerId: "nsw_fb",
  mergeCommit: "fbdeadbeef",
  nowMs: t0 + 3000 + 60_000,
});
ok("fallback worker finishes");

// Stack recovery / SOURCE_PR_CREATION enabled — admit next ordinary candidate
// (simulates discovery providing next work after stack clear)
r = admitCandidate(session, {
  taskId: "NS-ORD-002",
  description: "next ordinary after stack recovery",
  problemSignature: "night_shift:ordinary_002",
  nowMs: t0 + 4000,
});
session = r.state;
assert.equal(r.admitted, true);
assert.equal(
  session.tasks.find((t) => t.taskId === "NS-ORD-002")!.state,
  "READY",
);

// Restore merge capability → BLOCK_RESOLVED must auto-start next (no human)
const resolved = resolveBlockAndContinue(session, {
  blockKind: "MERGE_CAPABILITY_BLOCKED",
  detail: "SOURCE_PR_CREATION=ENABLED stack recovery complete",
  nowMs: t0 + 5000,
  workerId: "nsw_next",
});
session = resolved.state;
assert.equal(session.status, "ACTIVE");
assert.ok(
  session.events.some((e) => e.kind === "BLOCK_RESOLVED"),
  "must emit BLOCK_RESOLVED",
);
assert.equal(resolved.started, true);
assert.ok(resolved.nextTask);
assert.equal(resolved.nextTask!.taskId, "NS-ORD-002");
assert.equal(resolved.nextTask!.state, "RUNNING");
assert.equal(resolved.workerId, "nsw_next");
ok("BLOCK_RESOLVED auto-selects and starts next ordinary task (no human)");

// --- merge block clears while no worker active ---
{
  let s2 = createNightShiftSession({
    startingMainCommit: "main2",
    sessionStart: new Date(t0).toISOString(),
  });
  s2 = admitCandidate(s2, {
    taskId: "NS-READY-A",
    description: "ready after clear",
    problemSignature: "night_shift:ready_a",
    nowMs: t0,
  }).state;
  // Force PARKED_HUMAN_CONTINUE with no running worker
  s2 = { ...s2, status: "PARKED_HUMAN_CONTINUE" };
  const out = resolveBlockAndContinue(s2, {
    blockKind: "PARKED_HUMAN_CONTINUE",
    detail: "merge restored; no active worker",
    nowMs: t0 + 10,
    workerId: "nsw_a",
  });
  assert.equal(out.started, true);
  assert.equal(out.nextTask!.taskId, "NS-READY-A");
  assert.equal(out.nextTask!.state, "RUNNING");
  ok("merge clear with no active worker starts READY");
}

// --- reconcile: ACTIVE + eligible READY + no running → must start ---
{
  let s3 = createNightShiftSession({ startingMainCommit: "main3" });
  s3 = admitCandidate(s3, {
    taskId: "NS-IDLE-READY",
    description: "eligible idle ready",
    problemSignature: "night_shift:idle_ready",
  }).state;
  s3 = { ...s3, status: "ACTIVE" };
  const inv = assertActiveSessionHasTaskOrEligibleWork(s3);
  assert.equal(inv.ok, false);
  assert.equal(
    inv.violation,
    "ACTIVE_SESSION_WITH_ELIGIBLE_WORK_CANNOT_HAVE_NO_ACTIVE_TASK",
  );
  const rec = reconcileActiveSession(s3, { workerId: "nsw_rec", nowMs: t0 + 20 });
  assert.equal(rec.started, true);
  assert.equal(rec.nextTask!.taskId, "NS-IDLE-READY");
  assert.equal(rec.idleViolationFixed, true);
  ok("reconcile fixes ACTIVE+eligible+no-task idle violation");
}

// --- fallback ladder when READY empty ---
{
  let s4 = createNightShiftSession({ startingMainCommit: "main4" });
  s4 = { ...s4, status: "ACTIVE" };
  const rec = reconcileActiveSession(s4, {
    nowMs: t0 + 30,
    workerId: "nsw_fb2",
    fallbackCandidates: [
      {
        taskId: "NS-FB-LADDER",
        description: "fallback ladder ordinary",
        problemSignature: "night_shift:fb_ladder",
      },
    ],
  });
  assert.equal(rec.started, true);
  assert.equal(rec.nextTask!.taskId, "NS-FB-LADDER");
  ok("fallback ladder admits+starts when queue empty");
}

// --- completed candidate skipped; next valid selected ---
{
  let s5 = createNightShiftSession({ startingMainCommit: "main5" });
  s5 = admitCandidate(s5, {
    taskId: "NS-DONE-SKIP",
    description: "will complete",
    problemSignature: "night_shift:done_skip",
  }).state;
  s5 = startTask(s5, { taskId: "NS-DONE-SKIP", workerId: "w1", nowMs: t0 }).state;
  s5 = completeTask(s5, { taskId: "NS-DONE-SKIP", workerId: "w1" });
  s5 = admitCandidate(s5, {
    taskId: "NS-NEXT-VALID",
    description: "next valid",
    problemSignature: "night_shift:next_valid",
  }).state;
  const out = resolveBlockAndContinue(s5, {
    blockKind: "BLOCKED_EXTERNAL",
    detail: "external cleared",
    workerId: "w2",
    nowMs: t0 + 40,
  });
  assert.equal(out.nextTask!.taskId, "NS-NEXT-VALID");
  assert.notEqual(out.nextTask!.taskId, "NS-DONE-SKIP");
  ok("completed candidate skipped; next valid selected");
}

// --- no duplicate worker / task on resolve ---
{
  let s6 = createNightShiftSession({ startingMainCommit: "main6" });
  s6 = admitCandidate(s6, {
    taskId: "NS-DUP",
    description: "dup guard",
    problemSignature: "night_shift:dup",
  }).state;
  const a = resolveBlockAndContinue(s6, {
    blockKind: "MERGE_CAPABILITY_BLOCKED",
    detail: "first",
    workerId: "wA",
    nowMs: t0 + 50,
  });
  s6 = a.state;
  const b = resolveBlockAndContinue(s6, {
    blockKind: "MERGE_CAPABILITY_BLOCKED",
    detail: "second",
    workerId: "wB",
    nowMs: t0 + 60,
  });
  // Already RUNNING — reconcile should see active task, not steal
  const rec = reconcileActiveSession(b.state, { workerId: "wC", nowMs: t0 + 70 });
  assert.equal(rec.reason, "already_has_active_task");
  assert.equal(rec.nextTask!.ownerWorkerId, "wA");
  ok("no duplicate worker steal after resolve");
}

// --- Stage 605 forbidden in fallback ladder ---
{
  let s7 = createNightShiftSession({ startingMainCommit: "main7" });
  const rec = reconcileActiveSession(s7, {
    fallbackCandidates: [
      {
        taskId: "TI-D6C",
        description: "Hermes repartition",
        problemSignature: "ti:d6c",
      },
      {
        taskId: "NS-SAFE",
        description: "safe ordinary",
        problemSignature: "night_shift:safe",
      },
    ],
    workerId: "w7",
  });
  assert.equal(rec.nextTask!.taskId, "NS-SAFE");
  ok("fallback ladder skips Stage 605 / TI-D6C");
}

// --- 10h gate: refuse silent complete below minimum ---
{
  let s8 = createNightShiftSession({ startingMainCommit: "main8" });
  // Fabricated deltas rejected — real activeWorkMs stays 0 (< 10h)
  s8 = recordActiveWorkMs(s8, 2 * 60 * 60 * 1000);
  assert.equal(s8.activeWorkMs, 0, "fabricated recordActiveWorkMs rejected");
  const gate = evaluateSessionCompletionGate(s8);
  assert.equal(gate.mayComplete, false);
  assert.equal(gate.minimumMet, false);
  assert.ok(gate.activeWorkMs < MINIMUM_ACTIVE_WORK_MS);
  const refused = endSession(s8, { endingMainCommit: "x" });
  assert.equal(refused.ok, false);
  assert.equal(refused.state.status, "ACTIVE");
  assert.ok(
    refused.state.events.some((e) => e.kind === "MINIMUM_ACTIVE_WORK_CHECK"),
  );
  ok("endSession refused below 10h without early-stop reason");
}

// --- early stop only with explicit NO_SAFE_WORK ---
{
  let s9 = createNightShiftSession({ startingMainCommit: "main9" });
  s9 = recordActiveWorkMs(s9, 90 * 60 * 1000); // rejected; still below 10h
  const ended = endSession(s9, {
    endingMainCommit: "y",
    earlyStopReason: "NO_SAFE_USEFUL_WORK_REMAINS",
  });
  assert.equal(ended.ok, true);
  assert.equal(ended.state.status, "SESSION_COMPLETE");
  ok("early stop allowed only with NO_SAFE_USEFUL_WORK_REMAINS");
}

// --- HUMAN_ENDED_FOR_MORNING allowed below 10h when no RUNNING ---
{
  let sMorning = createNightShiftSession({ startingMainCommit: "mainMorning" });
  sMorning = recordActiveWorkMs(sMorning, 90 * 60 * 1000); // rejected; still below 10h
  const refusedWhileRunning = (() => {
    let s = admitCandidate(sMorning, {
      taskId: "NS-MORNING-RUN",
      description: "still running",
      problemSignature: "night_shift:morning-run",
    }).state;
    s = startTask(s, { taskId: "NS-MORNING-RUN", workerId: "wM" }).state;
    return endSession(s, {
      endingMainCommit: "z",
      earlyStopReason: "HUMAN_ENDED_FOR_MORNING",
    });
  })();
  assert.equal(refusedWhileRunning.ok, false);
  const morningEnd = endSession(sMorning, {
    endingMainCommit: "z",
    earlyStopReason: "HUMAN_ENDED_FOR_MORNING",
  });
  assert.equal(morningEnd.ok, true);
  assert.equal(morningEnd.state.status, "SESSION_COMPLETE");
  assert.equal(morningEnd.gate.earlyStopReason, "HUMAN_ENDED_FOR_MORNING");
  ok("HUMAN_ENDED_FOR_MORNING allowed below 10h when no RUNNING task");
}

// --- expired lease reclaim then continue ---
{
  let s10 = createNightShiftSession({ startingMainCommit: "main10" });
  s10 = admitCandidate(s10, {
    taskId: "NS-LEASE",
    description: "lease reclaim",
    problemSignature: "night_shift:lease",
  }).state;
  s10 = startTask(s10, {
    taskId: "NS-LEASE",
    workerId: "wL",
    nowMs: t0,
    leaseMs: 1,
  }).state;
  // expire
  const later = t0 + 60_000;
  const rec = reconcileActiveSession(s10, {
    nowMs: later,
    workerId: "wL2",
    fallbackCandidates: [
      {
        taskId: "NS-AFTER-LEASE",
        description: "after reclaim",
        problemSignature: "night_shift:after_lease",
      },
    ],
  });
  // After reclaim, NS-LEASE should be READY again or fallback starts
  assert.ok(rec.started || rec.nextTask);
  ok("expired lease path reconciles without human");
}

console.log(`\n=== night-shift post-block-resume smoke PASS (${passed}) ===`);
console.log("POST_BLOCK_AUTO_RESUME = PASS");
console.log("TEN_HOUR_ENFORCEMENT = PASS");
console.log("NO_IDLE_INVARIANT = PASS");
console.log("HOURLY_POLLING = OFF");
console.log("STAGE_605_STATUS = PARKED_HUMAN");
