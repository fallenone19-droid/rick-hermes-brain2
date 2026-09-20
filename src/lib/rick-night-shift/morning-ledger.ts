/**
 * Night Shift morning / session closeout ledger (no-stale-work counters).
 */
import type { NightShiftSessionState } from "./task-types";
import { countOpenOrdinaryMutationUnits } from "./mutation-unit";
import type { OwnershipRegistry } from "./ownership-registry";

export type NightShiftMorningLedger = {
  schema: "rick.night-shift.morning-ledger.v1";
  SESSION_ID: string;
  SESSION_START: string;
  SESSION_END: string | null;
  REAL_ACTIVE_WORK_TIME_MS: number;
  WALL_CLOCK_TIME_MS: number | null;
  TASKS_COMPLETED: number;
  PRS_MERGED: number;
  PRS_POSTMERGE_VERIFIED: number;
  PARKED_HUMAN_TASKS: string[];
  BLOCKED_TASKS: string[];
  RECONCILE_REQUIRED_TASKS: string[];
  OPEN_MUTATION_UNITS: number;
  OPEN_UNDISPOSITIONED_PRS: number;
  ORPHAN_BRANCH_WORKTREES: number;
  STALE_OWNERS: number;
  STALE_LEASES: number;
  COMPLETION_FINGERPRINTS_WRITTEN: number;
  CONTINUATION_TIMER_ARMED: "YES" | "NO";
  HOURLY_POLLING: "OFF";
  BUSINESS_OPERATIONS_GATE: "CLOSED" | string;
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" | string;
  MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO" | string;
  CLEAN_CLOSEOUT: boolean;
};

export function buildMorningLedger(opts: {
  session: NightShiftSessionState;
  ownership?: OwnershipRegistry | null;
  /** Explicit count of open NS PRs lacking durable disposition. */
  openUndispositionedPrCount?: number;
  timerArmed?: boolean;
  liveAuthorityDecisionD?: string;
  multiAgentStarted?: string;
  nowMs?: number;
}): NightShiftMorningLedger {
  const s = opts.session;
  const now = opts.nowMs ?? Date.now();
  const startMs = Date.parse(s.sessionStart);
  const endMs = s.sessionEnd ? Date.parse(s.sessionEnd) : now;
  const wall =
    Number.isFinite(startMs) && Number.isFinite(endMs)
      ? Math.max(0, endMs - startMs)
      : null;

  const parked = [
    ...new Set([
      ...s.parkedHumanTaskIds,
      ...s.tasks.filter((t) => t.state === "PARKED_HUMAN").map((t) => t.taskId),
    ]),
  ];
  const blocked = s.tasks
    .filter(
      (t) =>
        t.state === "BLOCKED_DEPENDENCY" ||
        t.state === "BLOCKED_EXTERNAL" ||
        t.state === "FAILED_REQUIRES_HUMAN",
    )
    .map((t) => t.taskId);
  const reconcile = s.tasks
    .filter(
      (t) =>
        /RECONCILE/i.test(t.blockReason || "") ||
        /RECONCILE/i.test(t.parkReason || ""),
    )
    .map((t) => t.taskId);

  const postmergeVerified = s.tasks.filter(
    (t) =>
      (t.state === "DONE" || t.state === "COMPLETED") &&
      t.completionFingerprint &&
      t.mergeCommit,
  ).length;
  const prsMerged = s.tasks.filter((t) => Boolean(t.mergeCommit)).length;
  const fingerprints = s.tasks.filter((t) => Boolean(t.completionFingerprint))
    .length;

  const openMutationUnits = countOpenOrdinaryMutationUnits(s);
  const activeLeases = s.leases.filter((l) => l.leaseState === "ACTIVE");
  const staleLeases = activeLeases.filter((l) => {
    const task = s.tasks.find((t) => t.taskId === l.taskId);
    return !task || task.state === "DONE" || task.state === "COMPLETED";
  });
  const staleOwners = s.tasks.filter(
    (t) =>
      t.ownerWorkerId &&
      (t.state === "DONE" || t.state === "COMPLETED" || t.state === "PARKED_HUMAN"),
  );

  const ownership = opts.ownership;
  const openUndisp =
    opts.openUndispositionedPrCount ??
    ownership?.openPrDispositions.filter(
      (d) => d.disposition === "RECONCILE_REQUIRED",
    ).length ??
    0;
  const orphans =
    ownership?.branchWorktrees.filter((b) => b.disposition === "UNKNOWN")
      .length ?? 0;

  const clean =
    openMutationUnits === 0 &&
    openUndisp === 0 &&
    staleLeases.length === 0 &&
    staleOwners.length === 0 &&
    orphans === 0;

  return {
    schema: "rick.night-shift.morning-ledger.v1",
    SESSION_ID: s.sessionId,
    SESSION_START: s.sessionStart,
    SESSION_END: s.sessionEnd,
    REAL_ACTIVE_WORK_TIME_MS: s.activeWorkMs,
    WALL_CLOCK_TIME_MS: wall,
    TASKS_COMPLETED: s.completedTaskIds.length,
    PRS_MERGED: prsMerged,
    PRS_POSTMERGE_VERIFIED: postmergeVerified,
    PARKED_HUMAN_TASKS: parked,
    BLOCKED_TASKS: blocked,
    RECONCILE_REQUIRED_TASKS: reconcile,
    OPEN_MUTATION_UNITS: openMutationUnits,
    OPEN_UNDISPOSITIONED_PRS: openUndisp,
    ORPHAN_BRANCH_WORKTREES: orphans,
    STALE_OWNERS: staleOwners.length,
    STALE_LEASES: staleLeases.length,
    COMPLETION_FINGERPRINTS_WRITTEN: fingerprints,
    CONTINUATION_TIMER_ARMED: opts.timerArmed ? "YES" : "NO",
    HOURLY_POLLING: "OFF",
    BUSINESS_OPERATIONS_GATE: s.walls.BUSINESS_OPERATIONS_GATE,
    LIVE_AUTHORITY_DECISION_D:
      opts.liveAuthorityDecisionD || "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED:
      opts.multiAgentStarted || "NO",
    CLEAN_CLOSEOUT: clean,
  };
}
