/**
 * Night Shift active-work accounting — interval-union semantics.
 *
 * activeWorkMs = union of durable execution intervals (RUNNING/REPAIRING),
 * capped by session wall clock. Never fabricated round-number deltas,
 * never overlapping worker-hour sums, never idle/blocked/PARKED waiting,
 * never re-add of persisted spans after restart.
 *
 * Ordinary reliability only — no authority expansion.
 */

import type {
  ActiveExecutionInterval,
  NightShiftSessionState,
} from "./task-types";

export type { ActiveExecutionInterval };

export type IntervalMs = { startMs: number; endMs: number };

function parseIsoMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function makeIntervalId(taskId: string, startAt: string): string {
  return `${taskId}|${startAt}`;
}

/**
 * Merge overlapping half-open intervals and return total covered duration.
 * Empty / inverted intervals contribute 0.
 */
export function unionIntervalDurationMs(intervals: IntervalMs[]): number {
  const valid = intervals
    .filter((i) => Number.isFinite(i.startMs) && Number.isFinite(i.endMs) && i.endMs > i.startMs)
    .map((i) => ({
      startMs: Math.floor(i.startMs),
      endMs: Math.floor(i.endMs),
    }))
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  if (valid.length === 0) return 0;

  let total = 0;
  let curStart = valid[0]!.startMs;
  let curEnd = valid[0]!.endMs;
  for (let i = 1; i < valid.length; i++) {
    const next = valid[i]!;
    if (next.startMs <= curEnd) {
      curEnd = Math.max(curEnd, next.endMs);
    } else {
      total += curEnd - curStart;
      curStart = next.startMs;
      curEnd = next.endMs;
    }
  }
  total += curEnd - curStart;
  return total > 0 ? total : 0;
}

export function sessionWallClockMs(
  state: Pick<NightShiftSessionState, "sessionStart" | "sessionEnd">,
  nowMs: number = Date.now(),
): number {
  const start = parseIsoMs(state.sessionStart);
  if (start == null) return 0;
  const end = parseIsoMs(state.sessionEnd) ?? nowMs;
  const wall = Math.floor(end - start);
  return wall > 0 ? wall : 0;
}

export function intervalsToMs(
  intervals: ActiveExecutionInterval[],
  nowMs: number,
): IntervalMs[] {
  const out: IntervalMs[] = [];
  for (const iv of intervals) {
    const startMs = parseIsoMs(iv.startAt);
    if (startMs == null) continue;
    const endMs = iv.endAt != null ? parseIsoMs(iv.endAt) : nowMs;
    if (endMs == null) continue;
    const clippedEnd = Math.min(endMs, nowMs);
    if (clippedEnd > startMs) {
      out.push({ startMs, endMs: clippedEnd });
    }
  }
  return out;
}

/**
 * Recompute activeWorkMs from durable intervals (union) capped by wall clock.
 * Hard invariant: ACTIVE_WORK_MS <= SESSION_WALL_CLOCK_MS.
 */
export function recomputeActiveWorkMsFromIntervals(
  state: NightShiftSessionState,
  nowMs: number = Date.now(),
): number {
  const intervals = state.activeExecutionIntervals ?? [];
  const unionMs = unionIntervalDurationMs(intervalsToMs(intervals, nowMs));
  const wall = sessionWallClockMs(state, nowMs);
  return Math.min(unionMs, wall);
}

export function syncActiveWorkMsFromIntervals(
  state: NightShiftSessionState,
  nowMs: number = Date.now(),
): NightShiftSessionState {
  const intervals = state.activeExecutionIntervals ?? [];
  // Legacy sessions with no intervals keep prior activeWorkMs until first
  // interval open/close (historical receipts preserved; new accrual uses intervals).
  if (intervals.length === 0) {
    return {
      ...state,
      activeExecutionIntervals: [],
    };
  }
  return {
    ...state,
    activeExecutionIntervals: intervals,
    activeWorkMs: recomputeActiveWorkMsFromIntervals(
      { ...state, activeExecutionIntervals: intervals },
      nowMs,
    ),
  };
}

export function ensureActiveExecutionIntervals(
  state: NightShiftSessionState,
): NightShiftSessionState {
  if (Array.isArray(state.activeExecutionIntervals)) return state;
  return { ...state, activeExecutionIntervals: [] };
}

/**
 * Open an execution interval for a RUNNING/REPAIRING task.
 * Idempotent: if an open interval already exists for taskId, no-op.
 */
export function openActiveExecutionInterval(
  state: NightShiftSessionState,
  opts: {
    taskId: string;
    workerId?: string | null;
    nowMs?: number;
    startAt?: string;
  },
): NightShiftSessionState {
  let next = ensureActiveExecutionIntervals(state);
  const intervals = [...(next.activeExecutionIntervals ?? [])];
  const open = intervals.find((i) => i.taskId === opts.taskId && i.endAt == null);
  if (open) return next;

  const startAt = opts.startAt || new Date(opts.nowMs ?? Date.now()).toISOString();
  const intervalId = makeIntervalId(opts.taskId, startAt);
  if (intervals.some((i) => i.intervalId === intervalId)) {
    return next;
  }
  intervals.push({
    intervalId,
    taskId: opts.taskId,
    workerId: opts.workerId ?? null,
    startAt,
    endAt: null,
    closedReason: null,
  });
  next = { ...next, activeExecutionIntervals: intervals };
  return syncActiveWorkMsFromIntervals(next, opts.nowMs ?? Date.now());
}

/**
 * Close the open execution interval for a task (complete / park / block / reclaim / exit).
 * Idempotent: no open interval → no-op (does not invent time).
 */
export function closeActiveExecutionInterval(
  state: NightShiftSessionState,
  opts: {
    taskId: string;
    nowMs?: number;
    endAt?: string;
    reason: string;
  },
): NightShiftSessionState {
  let next = ensureActiveExecutionIntervals(state);
  const nowMs = opts.nowMs ?? Date.now();
  const endAt = opts.endAt || new Date(nowMs).toISOString();
  const intervals = (next.activeExecutionIntervals ?? []).map((i) => {
    if (i.taskId !== opts.taskId || i.endAt != null) return i;
    const startMs = parseIsoMs(i.startAt) ?? 0;
    const endMs = parseIsoMs(endAt) ?? nowMs;
    // Clamp end >= start
    const clampedEnd =
      endMs < startMs ? new Date(startMs).toISOString() : endAt;
    return {
      ...i,
      endAt: clampedEnd,
      closedReason: opts.reason,
    };
  });
  next = { ...next, activeExecutionIntervals: intervals };
  return syncActiveWorkMsFromIntervals(next, nowMs);
}

/**
 * Close ALL open intervals (process exit / resume seal).
 * sealMs should be last known progress when sealing crash downtime out.
 */
export function closeAllOpenActiveExecutionIntervals(
  state: NightShiftSessionState,
  opts: { nowMs?: number; endAt?: string; reason: string },
): NightShiftSessionState {
  let next = ensureActiveExecutionIntervals(state);
  const openTasks = [
    ...new Set(
      (next.activeExecutionIntervals ?? [])
        .filter((i) => i.endAt == null)
        .map((i) => i.taskId),
    ),
  ];
  for (const taskId of openTasks) {
    next = closeActiveExecutionInterval(next, {
      taskId,
      nowMs: opts.nowMs,
      endAt: opts.endAt,
      reason: opts.reason,
    });
  }
  return next;
}

/**
 * Assert hard invariant for tests / gate helpers.
 */
export function assertActiveWorkWithinWallClock(
  state: NightShiftSessionState,
  nowMs: number = Date.now(),
): { ok: boolean; activeWorkMs: number; wallClockMs: number } {
  const activeWorkMs = state.activeWorkMs || 0;
  const wallClockMs = sessionWallClockMs(state, nowMs);
  return {
    ok: activeWorkMs <= wallClockMs,
    activeWorkMs,
    wallClockMs,
  };
}

/**
 * Reject fabricated numeric deltas on the live path.
 * Returns true only when an explicit delta is being illegally supplied.
 */
export function isFabricatedActiveWorkDeltaRejected(
  activeWorkMsDelta: number | undefined,
): boolean {
  return activeWorkMsDelta !== undefined;
}
