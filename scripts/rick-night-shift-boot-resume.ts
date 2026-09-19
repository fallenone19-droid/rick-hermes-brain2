#!/usr/bin/env npx tsx
/**
 * Fresh-process Night Shift boot resume CLI.
 * Loads durable session → reclaim → reconcileActiveSession → persist.
 * Does NOT schedule relaunch (no hourly polling / no daemon).
 */
import {
  bootResumeNightShiftFromDurableState,
} from "../src/lib/rick-night-shift";

const file =
  process.argv[2] ||
  "rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json";
const workerId = process.argv[3] || `nsw_boot_${process.pid}`;

const result = bootResumeNightShiftFromDurableState({
  filePath: file,
  workerId,
  nowMs: Date.now(),
});

console.log(
  JSON.stringify(
    {
      ok: result.ok,
      reason: result.reason,
      nextTaskId: result.nextTaskId,
      started: result.started,
      workerId: result.workerId,
      idleViolationFixed: result.idleViolationFixed,
      noSafeWorkRemains: result.noSafeWorkRemains,
      reclaimed: result.reclaimed,
      activeWorkMs: result.session?.activeWorkMs ?? null,
      status: result.session?.status ?? null,
      hourlyPolling: result.session?.hourlyPolling ?? null,
      pid: process.pid,
    },
    null,
    2,
  ),
);
process.exit(result.ok ? 0 : 1);
