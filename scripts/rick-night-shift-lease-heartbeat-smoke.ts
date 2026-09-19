#!/usr/bin/env npx tsx
/**
 * NS-P80: recordTaskProgress heartbeats ACTIVE lease during IMPLEMENT.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  admitCandidate,
  advanceOnEvent,
  beginRepair,
  createNightShiftSession,
  DEFAULT_LEASE_MS,
  findActiveLeaseForTask,
  recordTaskProgress,
  recordTaskProgressAndPersist,
  startTask,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  const t0 = Date.parse("2026-09-19T14:00:00.000Z");
  const leaseMs = 5 * 60 * 1000; // 5m for fast smoke

  let session = createNightShiftSession({
    startingMainCommit: "deadbeef",
    sessionId: "night-shift__ns-p80-test",
  });
  session = admitCandidate(session, {
    taskId: "NS-P80-SMOKE-001",
    description: "lease heartbeat smoke",
    problemSignature: "night_shift:ns-p80-smoke",
  }).state;
  session = startTask(session, {
    taskId: "NS-P80-SMOKE-001",
    workerId: "nsw_p80_smoke",
    nowMs: t0,
    leaseMs,
  }).state;

  const lease0 = findActiveLeaseForTask(session.leases, "NS-P80-SMOKE-001", t0)!;
  assert.ok(lease0);
  const exp0 = Date.parse(lease0.expiresAt);

  // Mid-lease progress extends expiry
  const t1 = t0 + 2 * 60 * 1000;
  const prog = recordTaskProgress(session, {
    taskId: "NS-P80-SMOKE-001",
    workerId: "nsw_p80_smoke",
    phase: "IMPLEMENT",
    event: "mid_implement",
    nowMs: t1,
    leaseMs,
  });
  assert.equal(prog.ok, true, prog.reason);
  session = prog.state;
  const lease1 = findActiveLeaseForTask(session.leases, "NS-P80-SMOKE-001", t1)!;
  assert.ok(lease1);
  const exp1 = Date.parse(lease1.expiresAt);
  assert.ok(exp1 > exp0, `expiresAt extended ${exp0} → ${exp1}`);
  assert.equal(exp1, t1 + leaseMs);
  ok("recordTaskProgress extends ACTIVE lease expiresAt");

  // Wrong worker refused
  const bad = recordTaskProgress(session, {
    taskId: "NS-P80-SMOKE-001",
    workerId: "nsw_other",
    nowMs: t1 + 1000,
    leaseMs,
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, "no_active_lease");
  ok("wrong worker cannot heartbeat");

  // advanceOnEvent with worker heartbeats
  const t2 = t1 + 60 * 1000;
  const adv = advanceOnEvent(session, "TEST_COMPLETED", "unit ok", {
    taskId: "NS-P80-SMOKE-001",
    workerId: "nsw_p80_smoke",
    nowMs: t2,
  });
  session = adv.state;
  const lease2 = findActiveLeaseForTask(session.leases, "NS-P80-SMOKE-001", t2)!;
  assert.equal(Date.parse(lease2.expiresAt), t2 + DEFAULT_LEASE_MS);
  ok("advanceOnEvent heartbeats when taskId+workerId set (default leaseMs)");

  // beginRepair still heartbeats via recordTaskProgress
  const t3 = t2 + 30 * 1000;
  // Need lease still active — re-progress with short lease first
  session = recordTaskProgress(session, {
    taskId: "NS-P80-SMOKE-001",
    workerId: "nsw_p80_smoke",
    nowMs: t3,
    leaseMs,
  }).state;
  session = beginRepair(session, {
    taskId: "NS-P80-SMOKE-001",
    workerId: "nsw_p80_smoke",
    detail: "review REVISE",
  });
  const task = session.tasks.find((t) => t.taskId === "NS-P80-SMOKE-001")!;
  assert.equal(task.state, "REPAIRING");
  assert.equal(task.phase, "REPAIR");
  assert.ok(findActiveLeaseForTask(session.leases, "NS-P80-SMOKE-001", Date.now()));
  ok("beginRepair uses recordTaskProgress then REPAIRING");

  // Persist helper
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-p80-"));
  const file = path.join(dir, "SESSION.json");
  const t4 = t3 + 60 * 1000;
  const persisted = recordTaskProgressAndPersist({
    filePath: file,
    session,
    taskId: "NS-P80-SMOKE-001",
    workerId: "nsw_p80_smoke",
    event: "persist_progress",
    nowMs: t4,
    leaseMs,
  });
  assert.equal(persisted.ok, true, persisted.reason);
  assert.equal(persisted.saved, true);
  assert.ok(persisted.expiresAt);
  assert.ok(fs.existsSync(file));
  ok("recordTaskProgressAndPersist saves durable session");

  console.log(`\n=== night-shift lease heartbeat smoke PASS (${passed}) ===`);
  console.log("NS_P80_LEASE_HEARTBEAT = PASS");
  console.log("HOURLY_POLLING = OFF");
  console.log("STAGE_605_STATUS = PARKED_HUMAN");
  console.log(`DEFAULT_LEASE_MS = ${DEFAULT_LEASE_MS}`);
}

main();
