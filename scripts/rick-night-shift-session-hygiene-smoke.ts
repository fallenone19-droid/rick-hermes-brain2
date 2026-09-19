#!/usr/bin/env npx tsx
/**
 * NS-P78: normalizeSessionHygiene — DONE phase + RUNNING without lease repair.
 */
import assert from "node:assert/strict";
import {
  admitCandidate,
  createNightShiftSession,
  findActiveLeaseForTask,
  normalizeSessionHygiene,
  reconcileActiveSession,
  startTask,
  completeTask,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  const t0 = Date.parse("2026-09-19T13:00:00.000Z");

  let session = createNightShiftSession({
    startingMainCommit: "deadbeef",
    sessionId: "night-shift__ns-p78-test",
  });

  // Admit + start, then strip lease to simulate lease-less RUNNING
  let r = admitCandidate(session, {
    taskId: "NS-P78-SMOKE-RUN",
    description: "hygiene smoke running",
    problemSignature: "night_shift:ns-p78-smoke-run",
  });
  session = r.state;
  session = startTask(session, {
    taskId: "NS-P78-SMOKE-RUN",
    workerId: "nsw_p78_smoke",
    nowMs: t0,
  }).state;
  assert.ok(findActiveLeaseForTask(session.leases, "NS-P78-SMOKE-RUN", t0));
  // Strip leases + clear currentTaskId to simulate drift
  session = {
    ...session,
    leases: [],
    currentTaskId: null,
  };
  assert.equal(findActiveLeaseForTask(session.leases, "NS-P78-SMOKE-RUN", t0), null);

  const hyg = normalizeSessionHygiene(session, { nowMs: t0 + 1000 });
  assert.equal(hyg.reason, "hygiene_applied");
  assert.deepEqual(hyg.leasesRepaired, ["NS-P78-SMOKE-RUN"]);
  session = hyg.state;
  assert.ok(findActiveLeaseForTask(session.leases, "NS-P78-SMOKE-RUN", t0 + 1000));
  assert.equal(session.currentTaskId, "NS-P78-SMOKE-RUN");
  ok("RUNNING without lease → lease repaired + currentTaskId restored");

  // Idempotent
  const hyg2 = normalizeSessionHygiene(session, { nowMs: t0 + 2000 });
  assert.equal(hyg2.reason, "hygiene_clean");
  assert.equal(hyg2.leasesRepaired.length, 0);
  ok("hygiene idempotent when clean");

  // DONE with phase=IMPLEMENT + stray ACTIVE lease
  session = completeTask(session, {
    taskId: "NS-P78-SMOKE-RUN",
    workerId: "nsw_p78_smoke",
    activeWorkMsDelta: 500,
    nowMs: t0 + 3000,
  });
  // Force drift: DONE but phase IMPLEMENT; re-inject ACTIVE lease
  const done = session.tasks.find((t) => t.taskId === "NS-P78-SMOKE-RUN")!;
  assert.equal(done.state, "DONE");
  assert.equal(done.phase, "DONE");
  session = {
    ...session,
    tasks: session.tasks.map((t) =>
      t.taskId === "NS-P78-SMOKE-RUN" ? { ...t, phase: "IMPLEMENT" as const } : t,
    ),
    leases: [
      {
        taskId: "NS-P78-SMOKE-RUN",
        ownerWorkerId: "nsw_stale",
        leaseState: "ACTIVE" as const,
        startedAt: new Date(t0).toISOString(),
        lastProgressEvent: new Date(t0).toISOString(),
        heartbeatAt: new Date(t0).toISOString(),
        expiresAt: new Date(t0 + 60 * 60 * 1000).toISOString(),
        currentBranch: null,
        currentPr: null,
        currentPhase: "IMPLEMENT" as const,
      },
    ],
  };

  const hyg3 = normalizeSessionHygiene(session, { nowMs: t0 + 4000 });
  assert.equal(hyg3.reason, "hygiene_applied");
  assert.ok(hyg3.donePhaseFixed.includes("NS-P78-SMOKE-RUN"));
  assert.ok(hyg3.staleLeasesOnDoneReleased.includes("NS-P78-SMOKE-RUN"));
  session = hyg3.state;
  const fixed = session.tasks.find((t) => t.taskId === "NS-P78-SMOKE-RUN")!;
  assert.equal(fixed.phase, "DONE");
  assert.equal(
    findActiveLeaseForTask(session.leases, "NS-P78-SMOKE-RUN", t0 + 4000),
    null,
  );
  ok("DONE phase=IMPLEMENT + stray lease → phase DONE + lease released");

  // reconcile applies hygiene before already_has_active_task short-circuit
  r = admitCandidate(session, {
    taskId: "NS-P78-SMOKE-RUN2",
    description: "second",
    problemSignature: "night_shift:ns-p78-smoke-run2",
  });
  session = r.state;
  session = startTask(session, {
    taskId: "NS-P78-SMOKE-RUN2",
    workerId: "nsw_p78_smoke2",
    nowMs: t0 + 5000,
  }).state;
  session = { ...session, leases: [] };
  const rec = reconcileActiveSession(session, { nowMs: t0 + 6000 });
  assert.ok(
    rec.reason === "already_has_active_task_hygiene_repaired" ||
      rec.reason === "already_has_active_task",
  );
  assert.ok(
    findActiveLeaseForTask(rec.state.leases, "NS-P78-SMOKE-RUN2", t0 + 6000),
  );
  assert.equal(rec.idleViolationFixed, true);
  ok("reconcileActiveSession repairs lease-less RUNNING before short-circuit");

  console.log(`\n=== night-shift session hygiene smoke PASS (${passed}) ===`);
  console.log("NS_P78_SESSION_HYGIENE = PASS");
  console.log("HOURLY_POLLING = OFF");
  console.log("STAGE_605_STATUS = PARKED_HUMAN");
}

main();
