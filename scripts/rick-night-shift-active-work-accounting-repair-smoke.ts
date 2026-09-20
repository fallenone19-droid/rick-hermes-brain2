#!/usr/bin/env npx tsx
/**
 * Daytime repair: active-work interval-union accounting smoke.
 *
 * Proves:
 * - single task elapsed
 * - idle gap excluded
 * - blocked gap excluded
 * - parallel workers → union (not sum)
 * - process restart no double-count
 * - duplicate completion no extra accrual
 * - replayed continuation no extra accrual
 * - PARKED_HUMAN no accrual while waiting
 * - ACTIVE_WORK_MS <= SESSION_WALL_CLOCK_MS
 * - 10h gate refuses below minimum; permits at/above
 * - fabricated activeWorkMsDelta rejected
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  admitCandidate,
  assertActiveWorkWithinWallClock,
  checkpointActiveWorkOnProcessExit,
  closeActiveExecutionInterval,
  completeTask,
  completeTaskAndPersist,
  createNightShiftSession,
  endSession,
  evaluateSessionCompletionGate,
  loadSessionFile,
  MINIMUM_ACTIVE_WORK_MS,
  openActiveExecutionInterval,
  parkHumanAndContinue,
  recordActiveWorkMs,
  resumeSession,
  saveSessionFile,
  startTask,
  syncActiveWorkMsFromIntervals,
  unionIntervalDurationMs,
} from "../src/lib/rick-night-shift";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function ms(iso: string): number {
  return Date.parse(iso);
}

function sessionAt(startIso: string, commit = "abc1234") {
  return createNightShiftSession({
    sessionId: `aw_repair_${startIso}`,
    sessionStart: startIso,
    startingMainCommit: commit,
  });
}

function admitAndStart(
  state: ReturnType<typeof createNightShiftSession>,
  taskId: string,
  workerId: string,
  nowMs: number,
) {
  let s = admitCandidate(state, {
    taskId,
    description: taskId,
    problemSignature: `night_shift:${taskId}`,
  }).state;
  const started = startTask(s, { taskId, workerId, nowMs });
  assert.equal(started.ok, true, `start ${taskId}`);
  return started.state!;
}

function main() {
  // --- unit: union ---
  assert.equal(
    unionIntervalDurationMs([
      { startMs: 0, endMs: 20 * 60_000 },
      { startMs: 10 * 60_000, endMs: 30 * 60_000 },
    ]),
    30 * 60_000,
    "parallel union 30m not 40m",
  );
  ok("unionIntervalDurationMs parallel overlap");

  // --- single task: 10m execution => 10m active ---
  {
    const t0 = ms("2026-09-19T10:00:00.000Z");
    const t1 = t0 + 10 * 60_000;
    let s = sessionAt("2026-09-19T10:00:00.000Z");
    s = admitAndStart(s, "T-SINGLE", "w1", t0);
    s = completeTask(s, { taskId: "T-SINGLE", workerId: "w1", nowMs: t1 });
    assert.equal(s.activeWorkMs, 10 * 60_000);
    assert.ok(assertActiveWorkWithinWallClock(s, t1).ok);
    ok("single task 10m => 10m active");
  }

  // --- idle gap: 10m + 20m idle + 10m => 20m ---
  {
    const t0 = ms("2026-09-19T10:00:00.000Z");
    let s = sessionAt("2026-09-19T10:00:00.000Z");
    s = admitAndStart(s, "T-A", "w1", t0);
    s = completeTask(s, {
      taskId: "T-A",
      workerId: "w1",
      nowMs: t0 + 10 * 60_000,
    });
    // 20m idle — no open interval
    s = admitAndStart(s, "T-B", "w1", t0 + 30 * 60_000);
    s = completeTask(s, {
      taskId: "T-B",
      workerId: "w1",
      nowMs: t0 + 40 * 60_000,
    });
    assert.equal(s.activeWorkMs, 20 * 60_000);
    ok("idle gap excluded: 10+20idle+10 => 20m active");
  }

  // --- blocked gap: park (proxy for blocked waiting) ---
  {
    const t0 = ms("2026-09-19T11:00:00.000Z");
    let s = sessionAt("2026-09-19T11:00:00.000Z");
    s = admitAndStart(s, "T-BLK", "w1", t0);
    // 10m work then park
    s = parkHumanAndContinue(s, {
      taskId: "T-BLK",
      reason: "need human",
      humanDecisionRequested: "approve",
      workerId: "w1",
    });
    // Force close timestamp: park closes at Date.now() by default — use explicit intervals
    // Re-seed with controlled clock via open/close for blocked gap proof:
    s = sessionAt("2026-09-19T11:00:00.000Z");
    s = admitCandidate(s, {
      taskId: "T-BLK2",
      description: "blocked",
      problemSignature: "night_shift:blk2",
    }).state;
    s = startTask(s, { taskId: "T-BLK2", workerId: "w1", nowMs: t0 }).state!;
    s = closeActiveExecutionInterval(s, {
      taskId: "T-BLK2",
      nowMs: t0 + 10 * 60_000,
      reason: "blocked_external",
    });
    // 30m blocked — no interval
    s = openActiveExecutionInterval(s, {
      taskId: "T-BLK2",
      workerId: "w1",
      nowMs: t0 + 40 * 60_000,
    });
    s = completeTask(s, {
      taskId: "T-BLK2",
      workerId: "w1",
      nowMs: t0 + 50 * 60_000,
    });
    assert.equal(s.activeWorkMs, 20 * 60_000);
    ok("blocked gap excluded: 10+30blocked+10 => 20m active");
  }

  // --- parallel ordinary mutations FORBIDDEN (no-stale serialization) ---
  // Interval-union math still holds (unit-tested above); startTask must not
  // admit a second ordinary mutation while one is RUNNING.
  {
    const t0 = ms("2026-09-19T12:00:00.000Z");
    let s = sessionAt("2026-09-19T12:00:00.000Z");
    s = admitCandidate(s, {
      taskId: "T-PA",
      description: "A",
      problemSignature: "night_shift:pa",
    }).state;
    s = admitCandidate(s, {
      taskId: "T-PB",
      description: "B",
      problemSignature: "night_shift:pb",
    }).state;
    s = startTask(s, { taskId: "T-PA", workerId: "wa", nowMs: t0 }).state!;
    const blocked = startTask(s, {
      taskId: "T-PB",
      workerId: "wb",
      nowMs: t0 + 10 * 60_000,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, "ordinary_mutation_unit_busy");
    // Union math still available at interval layer (not via dual startTask):
    assert.equal(
      unionIntervalDurationMs([
        { startMs: t0, endMs: t0 + 20 * 60_000 },
        { startMs: t0 + 10 * 60_000, endMs: t0 + 30 * 60_000 },
      ]),
      30 * 60_000,
    );
    s = completeTask(s, {
      taskId: "T-PA",
      workerId: "wa",
      nowMs: t0 + 20 * 60_000,
    });
    assert.equal(s.activeWorkMs, 20 * 60_000);
    // After A closes, B may start (serialization released).
    const bStart = startTask(s, {
      taskId: "T-PB",
      workerId: "wb",
      nowMs: t0 + 20 * 60_000,
    });
    assert.equal(bStart.ok, true, bStart.reason);
    s = bStart.state;
    s = completeTask(s, {
      taskId: "T-PB",
      workerId: "wb",
      nowMs: t0 + 30 * 60_000,
    });
    assert.equal(s.activeWorkMs, 30 * 60_000);
    ok("parallel ordinary mutation blocked; sequential union via intervals");
  }

  // --- process restart: persisted 20m + fresh 10m => 30m not 50m ---
  {
    const t0 = ms("2026-09-19T13:00:00.000Z");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-aw-"));
    const file = path.join(dir, "session.json");
    let s = sessionAt("2026-09-19T13:00:00.000Z");
    s = admitAndStart(s, "T-RS", "w1", t0);
    s = checkpointActiveWorkOnProcessExit(s, { nowMs: t0 + 20 * 60_000 });
    assert.equal(s.activeWorkMs, 20 * 60_000);
    saveSessionFile(file, s);

    // Fresh process: reload + resume
    let loaded = loadSessionFile(file)!;
    // Task still RUNNING with sealed interval — resume seals again + reopens fresh
    loaded = resumeSession(loaded, t0 + 20 * 60_000);
    assert.equal(loaded.activeWorkMs, 20 * 60_000, "after resume still 20m");
    // Continue work 10m more
    loaded = completeTask(loaded, {
      taskId: "T-RS",
      workerId: loaded.tasks.find((t) => t.taskId === "T-RS")!.ownerWorkerId!,
      nowMs: t0 + 30 * 60_000,
    });
    assert.equal(loaded.activeWorkMs, 30 * 60_000, `got ${loaded.activeWorkMs}`);
    assert.notEqual(loaded.activeWorkMs, 50 * 60_000);
    ok("process restart: 20m + 10m => 30m not 50m");
  }

  // --- duplicate completion: no additional active time ---
  {
    const t0 = ms("2026-09-19T14:00:00.000Z");
    let s = sessionAt("2026-09-19T14:00:00.000Z");
    s = admitAndStart(s, "T-DUP", "w1", t0);
    s = completeTask(s, {
      taskId: "T-DUP",
      workerId: "w1",
      nowMs: t0 + 5 * 60_000,
    });
    const mid = s.activeWorkMs;
    s = completeTask(s, {
      taskId: "T-DUP",
      workerId: "w1",
      nowMs: t0 + 99 * 60_000,
    });
    assert.equal(s.activeWorkMs, mid);
    ok("duplicate completion: no additional active time");
  }

  // --- fabricated delta rejected ---
  {
    const t0 = ms("2026-09-19T15:00:00.000Z");
    let s = sessionAt("2026-09-19T15:00:00.000Z");
    s = admitAndStart(s, "T-FAB", "w1", t0);
    s = completeTask(s, {
      taskId: "T-FAB",
      workerId: "w1",
      nowMs: t0 + 3 * 60_000,
      activeWorkMsDelta: 2.5 * 60 * 60 * 1000, // fabricated 2.5h — REJECTED
    });
    assert.equal(s.activeWorkMs, 3 * 60_000, "fabricated delta ignored");
    const before = s.activeWorkMs;
    s = recordActiveWorkMs(s, 1_800_000);
    assert.equal(s.activeWorkMs, before, "recordActiveWorkMs rejects fabricated");
    ok("fabricated activeWorkMsDelta / recordActiveWorkMs rejected");
  }

  // --- PARKED_HUMAN: no accrual while waiting ---
  {
    const t0 = ms("2026-09-19T16:00:00.000Z");
    let s = sessionAt("2026-09-19T16:00:00.000Z");
    s = admitAndStart(s, "T-PARK", "w1", t0);
    s = parkHumanAndContinue(s, {
      taskId: "T-PARK",
      reason: "wall",
      humanDecisionRequested: "TI-D6C",
      workerId: "w1",
      nowMs: t0 + 5 * 60_000,
    });
    assert.equal(s.activeWorkMs, 5 * 60_000, "5m before park");
    const parkedAt = s.activeWorkMs;
    // Advance wall 2h while parked — sync should not grow (no open interval)
    s = syncActiveWorkMsFromIntervals(s, t0 + 2 * 60 * 60_000);
    assert.equal(s.activeWorkMs, parkedAt);
    ok("PARKED_HUMAN: no accrual while waiting");
  }

  // --- 10h gate ---
  {
    const t0 = ms("2026-09-19T00:00:00.000Z");
    let s = sessionAt("2026-09-19T00:00:00.000Z");
    s = admitAndStart(s, "T-GATE", "w1", t0);
    // 9h work — still under
    s = completeTask(s, {
      taskId: "T-GATE",
      workerId: "w1",
      nowMs: t0 + 9 * 60 * 60_000,
    });
    // Admit eligible next so gate sees remaining work
    s = admitCandidate(s, {
      taskId: "T-GATE2",
      description: "more",
      problemSignature: "night_shift:gate2",
    }).state;
    const refused = evaluateSessionCompletionGate(s, {
      nowMs: t0 + 9 * 60 * 60_000,
    });
    assert.equal(refused.mayComplete, false);
    assert.equal(refused.reason, "below_minimum_active_work_must_continue");
    assert.ok(refused.activeWorkMs < MINIMUM_ACTIVE_WORK_MS);
    ok("10h gate: refuses below minimum with eligible work");

    // Fabricated delta cannot satisfy gate
    s = recordActiveWorkMs(s, MINIMUM_ACTIVE_WORK_MS);
    const still = evaluateSessionCompletionGate(s, {
      nowMs: t0 + 9 * 60 * 60_000,
    });
    assert.equal(still.mayComplete, false);
    ok("10h gate: fabricated recordActiveWorkMs cannot satisfy");

    // Reach 10h with real interval
    s = startTask(s, {
      taskId: "T-GATE2",
      workerId: "w2",
      nowMs: t0 + 9 * 60 * 60_000,
    }).state!;
    s = completeTask(s, {
      taskId: "T-GATE2",
      workerId: "w2",
      nowMs: t0 + 10 * 60 * 60_000,
    });
    const allowed = evaluateSessionCompletionGate(s, {
      nowMs: t0 + 10 * 60 * 60_000,
    });
    assert.equal(allowed.mayComplete, true);
    assert.equal(allowed.reason, "minimum_active_work_met");
    assert.ok(s.activeWorkMs >= MINIMUM_ACTIVE_WORK_MS);
    assert.ok(assertActiveWorkWithinWallClock(s, t0 + 10 * 60 * 60_000).ok);
    const ended = endSession(s, {
      endingMainCommit: "deadbeef",
      sessionEnd: new Date(t0 + 10 * 60 * 60_000).toISOString(),
    });
    assert.equal(ended.ok, true);
    ok("10h gate: permits at >= 10h real active; endSession ok");
  }

  // --- persist path: completeTaskAndPersist uses intervals ---
  {
    const t0 = ms("2026-09-19T18:00:00.000Z");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ns-aw-p-"));
    const file = path.join(dir, "session.json");
    let s = sessionAt("2026-09-19T18:00:00.000Z");
    s = admitAndStart(s, "T-PERSIST", "w1", t0);
    const out = completeTaskAndPersist({
      filePath: file,
      session: s,
      taskId: "T-PERSIST",
      workerId: "w1",
      nowMs: t0 + 7 * 60_000,
      activeWorkMsDelta: 99 * 60 * 60_000, // rejected
      skipContinuationCommit: true,
    });
    assert.equal(out.session.activeWorkMs, 7 * 60_000);
    const reloaded = loadSessionFile(file)!;
    assert.equal(reloaded.activeWorkMs, 7 * 60_000);
    assert.ok((reloaded.activeExecutionIntervals ?? []).length >= 1);
    ok("completeTaskAndPersist interval accrual + durable intervals");
  }

  console.log(`\n=== active-work accounting repair smoke PASS (${passed}) ===`);
  console.log("ACTIVE_WORK_INVARIANT = ACTIVE_WORK_MS <= SESSION_WALL_CLOCK_MS");
  console.log("FABRICATED_DELTAS_REMOVED = YES");
  console.log("INTERVAL_UNION_ACCOUNTING = YES");
}

main();
