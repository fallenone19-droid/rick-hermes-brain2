/**
 * Night Shift ordinary mutation-unit serialization (no-stale-work).
 * ONE open ordinary mutation unit at a time. PARKED_HUMAN is not a mutation unit.
 */
import type {
  NightShiftPhase,
  NightShiftSessionState,
  NightShiftTask,
} from "./task-types";

export type MutationUnitLifecycle =
  | "ADMITTED"
  | "IMPLEMENT"
  | "TEST"
  | "REVIEW"
  | "REPAIR"
  | "RE_TEST"
  | "RE_REVIEW"
  | "HASH_BIND"
  | "AUTO_MERGE"
  | "POST_MERGE_VERIFY"
  | "FINGERPRINT"
  | "CLOSE"
  | "RELEASE_OWNER"
  | "RECONCILE"
  | "DEQUEUE"
  | "DONE";

export type MutationUnitRecord = {
  mutationUnitId: string;
  taskId: string;
  sessionId: string;
  lifecycle: MutationUnitLifecycle;
  openedAt: string;
  closedAt: string | null;
  mergeCommit: string | null;
  postmergeVerified: boolean;
  durablePassFingerprint: string | null;
  ownerWorkerId: string | null;
  currentBranch: string | null;
  currentPr: number | null;
};

export const ONE_OPEN_ORDINARY_MUTATION_UNIT_MAX = 1 as const;

const ACTIVE_MUTATION_STATES = new Set([
  "RUNNING",
  "REPAIRING",
]);

const ACTIVE_MUTATION_PHASES = new Set<NightShiftPhase>([
  "IMPLEMENT",
  "TEST",
  "REVIEW",
  "REPAIR",
  "RETEST",
  "RE_REVIEW",
  "HASH_VALIDATE",
  "AUTO_MERGE",
  "POST_MERGE_VERIFY",
  "FINGERPRINT",
]);

export function isActiveOrdinaryMutationTask(task: NightShiftTask): boolean {
  if (task.state === "PARKED_HUMAN") return false;
  if (task.state === "DONE" || task.state === "COMPLETED") return false;
  if (task.state === "FAILED_REQUIRES_HUMAN") return false;
  if (task.state === "DEFERRED") return false;
  if (task.state === "BLOCKED_DEPENDENCY" || task.state === "BLOCKED_EXTERNAL") {
    return false;
  }
  if (ACTIVE_MUTATION_STATES.has(task.state)) return true;
  if (task.state === "READY") return false;
  return ACTIVE_MUTATION_PHASES.has(task.phase);
}

export function listOpenOrdinaryMutationTasks(
  session: NightShiftSessionState,
): NightShiftTask[] {
  return session.tasks.filter(isActiveOrdinaryMutationTask);
}

export function countOpenOrdinaryMutationUnits(
  session: NightShiftSessionState,
): number {
  return listOpenOrdinaryMutationTasks(session).length;
}

export function evaluateMutationSerializationGate(
  session: NightShiftSessionState,
  opts: { candidateTaskId: string },
): {
  ok: boolean;
  reason: string;
  openMutationUnits: number;
  openTaskIds: string[];
} {
  const open = listOpenOrdinaryMutationTasks(session);
  const others = open.filter((t) => t.taskId !== opts.candidateTaskId);
  if (others.length >= ONE_OPEN_ORDINARY_MUTATION_UNIT_MAX) {
    return {
      ok: false,
      reason: "ordinary_mutation_unit_busy",
      openMutationUnits: open.length,
      openTaskIds: open.map((t) => t.taskId),
    };
  }
  // Candidate may resume itself if it is the open unit.
  return {
    ok: true,
    reason: "mutation_slot_available",
    openMutationUnits: open.length,
    openTaskIds: open.map((t) => t.taskId),
  };
}

export function makeMutationUnitId(taskId: string, sessionId: string): string {
  return `mu__${sessionId}__${taskId}`;
}

export function openMutationUnit(opts: {
  session: NightShiftSessionState;
  taskId: string;
  workerId: string;
  branch?: string | null;
  pr?: number | null;
  nowIso: string;
}): MutationUnitRecord {
  return {
    mutationUnitId: makeMutationUnitId(opts.taskId, opts.session.sessionId),
    taskId: opts.taskId,
    sessionId: opts.session.sessionId,
    lifecycle: "IMPLEMENT",
    openedAt: opts.nowIso,
    closedAt: null,
    mergeCommit: null,
    postmergeVerified: false,
    durablePassFingerprint: null,
    ownerWorkerId: opts.workerId,
    currentBranch: opts.branch ?? null,
    currentPr: opts.pr ?? null,
  };
}

export function closeMutationUnit(
  unit: MutationUnitRecord,
  opts: {
    mergeCommit?: string | null;
    fingerprintId?: string | null;
    nowIso: string;
  },
): MutationUnitRecord {
  return {
    ...unit,
    lifecycle: "DONE",
    closedAt: opts.nowIso,
    mergeCommit: opts.mergeCommit ?? unit.mergeCommit,
    postmergeVerified: true,
    durablePassFingerprint: opts.fingerprintId ?? unit.durablePassFingerprint,
    ownerWorkerId: null,
  };
}

/** Merged without postmerge durable pass is NOT DONE. */
export function isMergedButNotPostmergeVerified(opts: {
  mergeCommit: string | null | undefined;
  postmergeVerified: boolean;
  fingerprintId: string | null | undefined;
}): boolean {
  return Boolean(opts.mergeCommit) && (!opts.postmergeVerified || !opts.fingerprintId);
}

export function assertTaskCloseoutRequiresFingerprint(opts: {
  fingerprintId: string | null | undefined;
}): { ok: boolean; reason: string } {
  if (!opts.fingerprintId || !String(opts.fingerprintId).trim()) {
    return { ok: false, reason: "completion_fingerprint_required" };
  }
  return { ok: true, reason: "fingerprint_present" };
}
