/**
 * Night Shift observability read model (Phase 11) — read-only.
 * No authority / tenant / security policy changes.
 */
import fs from "node:fs";
import path from "node:path";
import type { NightShiftSessionState } from "./task-types";
import { COMPLETED_FINGERPRINT_REGISTRY } from "./completed-fingerprints";
import {
  completeTask,
  normalizeSessionHygiene,
  reclaimAbandonedWorkers,
  reconcileActiveSession,
  recordTaskProgress,
  type FallbackCandidate,
} from "./session-controller";
import { persistTaskCompletedContinuation } from "./continuation-trigger";
import { countOpenOrdinaryMutationUnits } from "./mutation-unit";
import {
  DEFAULT_OWNERSHIP_REGISTRY_PATH,
  loadOwnershipRegistry,
} from "./ownership-registry";

export type NightShiftStatusSnapshot = {
  schema: "rick.night-shift.status.v1";
  generatedAt: string;
  sessionId: string | null;
  sessionStatus: string | null;
  sessionStart: string | null;
  activeWorkMs: number | null;
  hourlyPolling: "OFF";
  currentTaskId: string | null;
  currentPhase: string | null;
  currentBranch: string | null;
  currentPr: number | null;
  activeWorkerId: string | null;
  openaiReviewId: string | null;
  openaiDecision: string | null;
  queueDepthReady: number;
  queueDepthParkedHuman: number;
  queueDepthBlocked: number;
  completedTaskCount: number;
  parkedHumanTaskIds: string[];
  blockReasons: string[];
  nextSelectedTaskId: string | null;
  completedFingerprintCount: number;
  completedPrRange: [number, number] | null;
  tipStackPr: number | null;
  tipStackHead: string | null;
  mergeStackParked: string | null;
  parkedHumanRefs: string[];
  walls: NightShiftSessionState["walls"] | null;
  handoffPath: string | null;
  backlogPath: string | null;
  /** No-stale-work observability (read-only). */
  openMutationUnitId: string | null;
  openMutationUnits: number;
  undispositionedPrCount: number;
  orphanBranchWorktreeCount: number;
  staleOwnerCount: number;
  staleLeaseCount: number;
  postmergeVerifiedPrCount: number;
  reconcileRequiredCount: number;
};

const DEFAULT_WALLS = {
  STAGE_605_STATUS: "COMPLETE" as const,
  TI_D6C_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6D_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6E_STATUS: "NOT_AUTHORIZED" as const,
  TI_C2B_STATUS: "CLOSED" as const,
  BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
  TENANT_ISOLATION_VERIFIED: "YES" as const,
  AUTHORITY_EXPANSION: "NO" as const,
  CANONICAL_REPO_RUNTIME_INTEGRATION_STAGE_COMPLETE: "YES" as const,
  STAGE_1_STATUS: "PASS" as const,
  DISCORD_RUNTIME_STATUS: "CURRENT" as const,
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
  MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO" as const,
};

export function buildStatusFromSession(
  session: NightShiftSessionState | null,
  opts?: {
    handoffPath?: string | null;
    backlogPath?: string | null;
    tipStackPr?: number | null;
    tipStackHead?: string | null;
    mergeStackParked?: string | null;
  },
): NightShiftStatusSnapshot {
  const running = session?.tasks.find(
    (t) => t.state === "RUNNING" || t.state === "REPAIRING",
  );
  // Prefer live RUNNING/REPAIRING task; fall back to durable session.currentTaskId
  // when present (NS-P75) so process-boundary STATUS matches SESSION/STATE.
  const currentTaskId =
    running?.taskId ??
    (session?.currentTaskId &&
    session.tasks.some(
      (t) =>
        t.taskId === session.currentTaskId &&
        (t.state === "RUNNING" ||
          t.state === "REPAIRING" ||
          t.state === "READY"),
    )
      ? session.currentTaskId
      : null);
  const ready = session?.tasks.filter((t) => t.state === "READY") || [];
  const parkedFromTasks =
    session?.tasks.filter((t) => t.state === "PARKED_HUMAN").map((t) => t.taskId) ||
    [];
  const parkedIds = session?.parkedHumanTaskIds ?? [];
  const parkedUnion = [...new Set([...parkedFromTasks, ...parkedIds])];
  const blocked =
    session?.tasks.filter(
      (t) =>
        t.state === "BLOCKED_DEPENDENCY" || t.state === "BLOCKED_EXTERNAL",
    ) || [];

  const ownership = loadOwnershipRegistry(DEFAULT_OWNERSHIP_REGISTRY_PATH);
  const openMutationUnits = session
    ? countOpenOrdinaryMutationUnits(session)
    : 0;
  const staleOwners =
    session?.tasks.filter(
      (t) =>
        t.ownerWorkerId &&
        (t.state === "DONE" ||
          t.state === "COMPLETED" ||
          t.state === "PARKED_HUMAN"),
    ).length ?? 0;
  const staleLeases =
    session?.leases.filter((l) => {
      if (l.leaseState !== "ACTIVE") return false;
      const task = session.tasks.find((t) => t.taskId === l.taskId);
      return !task || task.state === "DONE" || task.state === "COMPLETED";
    }).length ?? 0;
  const postmergeVerifiedPrCount =
    session?.tasks.filter(
      (t) =>
        (t.state === "DONE" || t.state === "COMPLETED") &&
        t.completionFingerprint &&
        t.mergeCommit,
    ).length ?? 0;
  const reconcileRequiredCount =
    session?.tasks.filter(
      (t) =>
        /RECONCILE/i.test(t.blockReason || "") ||
        /RECONCILE/i.test(t.parkReason || ""),
    ).length ?? 0;
  const orphanBranchWorktreeCount = ownership.branchWorktrees.filter(
    (b) => b.disposition === "UNKNOWN",
  ).length;
  // Undispositioned = relevant ACTIVE_OWNED without registry row is computed
  // at mutation gate time; surface RECONCILE + ACTIVE owned as residue count.
  const undispositionedPrCount = ownership.openPrDispositions.filter(
    (d) =>
      d.disposition === "RECONCILE_REQUIRED" ||
      d.disposition === "ACTIVE_OWNED_MUTATION",
  ).length;

  return {
    schema: "rick.night-shift.status.v1",
    generatedAt: new Date().toISOString(),
    sessionId: session?.sessionId ?? null,
    sessionStatus: session?.status ?? null,
    sessionStart: session?.sessionStart ?? null,
    activeWorkMs: session?.activeWorkMs ?? null,
    hourlyPolling: "OFF",
    currentTaskId,
    currentPhase: running?.phase ?? null,
    currentBranch: running?.currentBranch ?? null,
    currentPr: running?.currentPr ?? null,
    activeWorkerId: running?.ownerWorkerId ?? null,
    openaiReviewId: running?.openaiReviewId ?? null,
    openaiDecision: running?.openaiDecision ?? null,
    queueDepthReady: ready.length,
    queueDepthParkedHuman: parkedUnion.length,
    queueDepthBlocked: blocked.length,
    completedTaskCount: session?.completedTaskIds.length ?? 0,
    parkedHumanTaskIds: parkedIds,
    blockReasons: blocked
      .map((t) => t.blockReason)
      .filter((x): x is string => Boolean(x)),
    nextSelectedTaskId: ready[0]?.taskId ?? null,
    completedFingerprintCount:
      COMPLETED_FINGERPRINT_REGISTRY.fingerprints.length,
    completedPrRange: COMPLETED_FINGERPRINT_REGISTRY.completedPrRange ?? null,
    tipStackPr: opts?.tipStackPr ?? null,
    tipStackHead: opts?.tipStackHead ?? null,
    mergeStackParked: opts?.mergeStackParked ?? null,
    parkedHumanRefs: [
      ...(COMPLETED_FINGERPRINT_REGISTRY.parkedHumanRefs || []),
    ],
    walls: session?.walls ?? { ...DEFAULT_WALLS },
    handoffPath: opts?.handoffPath ?? null,
    backlogPath: opts?.backlogPath ?? null,
    openMutationUnitId: session?.openMutationUnitId ?? null,
    openMutationUnits,
    undispositionedPrCount,
    orphanBranchWorktreeCount,
    staleOwnerCount: staleOwners,
    staleLeaseCount: staleLeases,
    postmergeVerifiedPrCount,
    reconcileRequiredCount,
  };
}

/** Load optional persisted session JSON if present (read-only). */
export function loadSessionFile(
  filePath: string,
): NightShiftSessionState | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (data?.schema !== "rick.night-shift.session.v1") return null;
    // NS-P75: older sessions may omit currentTaskId — normalize to null.
    if (data.currentTaskId === undefined) data.currentTaskId = null;
    // Active-work intervals: older sessions omit the array — normalize empty.
    if (!Array.isArray(data.activeExecutionIntervals)) {
      data.activeExecutionIntervals = [];
    }
    // NS-P78: DONE phase + RUNNING↔lease hygiene (in-memory; caller may persist).
    return normalizeSessionHygiene(data as NightShiftSessionState).state;
  } catch {
    return null;
  }
}

/**
 * Persist session JSON atomically (temp + rename). Ordinary durable checkpoint.
 * Does not expand authority.
 *
 * When writing the canonical rick session path, also mirrors to
 * `.hermes/development/night-shift/RICK_NIGHT_SHIFT_SESSION.json` (NS-P67).
 */
export function saveSessionFile(
  filePath: string,
  session: NightShiftSessionState,
): { ok: boolean; path: string; reason: string; hermesMirror?: string | null } {
  if (session.schema !== "rick.night-shift.session.v1") {
    return { ok: false, path: filePath, reason: "invalid_schema" };
  }
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(session, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, filePath);
    const hermesMirror = maybeMirrorSessionToHermes(filePath, session);
    return {
      ok: true,
      path: filePath,
      reason: hermesMirror ? "saved_with_hermes_mirror" : "saved",
      hermesMirror,
    };
  } catch (e) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      path: filePath,
      reason: e instanceof Error ? e.message : "save_failed",
    };
  }
}

/**
 * Canonical Night Shift session lives under rick/reviews/night-shift/.
 * Hermes gets a byte-equivalent mirror for Windows sync visibility (NS-P67).
 * No second source of truth — rick path remains authoritative.
 */
export function hermesSessionMirrorPath(repoRoot: string): string {
  return path.join(
    repoRoot,
    ".hermes/development/night-shift/RICK_NIGHT_SHIFT_SESSION.json",
  );
}

export function isCanonicalNightShiftSessionPath(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, "/");
  return (
    norm.endsWith("rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json") ||
    norm.endsWith("rick\\reviews\\night-shift\\RICK_NIGHT_SHIFT_SESSION.json")
  );
}

function maybeMirrorSessionToHermes(
  filePath: string,
  session: NightShiftSessionState,
): string | null {
  if (!isCanonicalNightShiftSessionPath(filePath)) return null;
  // Resolve repo root as two levels above rick/reviews/night-shift
  const abs = path.resolve(filePath);
  const repoRoot = path.resolve(path.dirname(abs), "../../..");
  const mirrorPath = hermesSessionMirrorPath(repoRoot);
  const mirrored = saveSessionFileRaw(mirrorPath, session);
  return mirrored.ok ? mirrorPath : null;
}

/** Internal write without re-entering hermes mirror recursion. */
function saveSessionFileRaw(
  filePath: string,
  session: NightShiftSessionState,
): { ok: boolean; path: string; reason: string } {
  if (session.schema !== "rick.night-shift.session.v1") {
    return { ok: false, path: filePath, reason: "invalid_schema" };
  }
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(session, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, filePath);
    return { ok: true, path: filePath, reason: "saved" };
  } catch (e) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      path: filePath,
      reason: e instanceof Error ? e.message : "save_failed",
    };
  }
}

/** Explicit sync helper for operators / Windows sync scripts. */
export function syncHermesSessionMirror(opts: {
  repoRoot?: string;
  session?: NightShiftSessionState | null;
}): { ok: boolean; path: string; reason: string } {
  const root = opts.repoRoot || process.cwd();
  const canonical = path.join(
    root,
    "rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json",
  );
  const session = opts.session ?? loadSessionFile(canonical);
  if (!session) {
    return {
      ok: false,
      path: hermesSessionMirrorPath(root),
      reason: "canonical_session_missing",
    };
  }
  const mirrorPath = hermesSessionMirrorPath(root);
  const saved = saveSessionFileRaw(mirrorPath, session);
  return {
    ok: saved.ok,
    path: mirrorPath,
    reason: saved.ok ? "hermes_session_mirrored" : saved.reason,
  };
}

/**
 * Crash recovery across process boundary:
 * load durable session → reclaim abandoned leases → save.
 */
export function reloadSessionAndReclaim(opts: {
  filePath: string;
  nowMs?: number;
}): {
  ok: boolean;
  session: NightShiftSessionState | null;
  reclaimed: string[];
  reason: string;
} {
  const loaded = loadSessionFile(opts.filePath);
  if (!loaded) {
    return {
      ok: false,
      session: null,
      reclaimed: [],
      reason: "session_missing_or_corrupt",
    };
  }
  const { state, reclaimed } = reclaimAbandonedWorkers(
    loaded,
    opts.nowMs ?? Date.now(),
  );
  const saved = saveSessionFile(opts.filePath, state);
  if (!saved.ok) {
    return {
      ok: false,
      session: state,
      reclaimed,
      reason: `reclaim_ok_save_failed:${saved.reason}`,
    };
  }
  return {
    ok: true,
    session: state,
    reclaimed,
    reason: reclaimed.length ? "reclaimed_and_saved" : "loaded_no_stale",
  };
}

/**
 * Fresh-process Night Shift boot resume (event-driven — NOT hourly polling).
 *
 * Contract for a NEW OS process / agent execution context:
 *   load durable session → reclaim → reconcileActiveSession → persist.
 *
 * This is the library entrypoint a restarting controller MUST call.
 * It does NOT itself schedule or relaunch processes — see runbook
 * CONTINUATION_MECHANISM / PROCESS_RESTART_TRIGGER.
 */
export function bootResumeNightShiftFromDurableState(opts: {
  filePath: string;
  nowMs?: number;
  fallbackCandidates?: FallbackCandidate[];
  workerId?: string;
}): {
  ok: boolean;
  session: NightShiftSessionState | null;
  reclaimed: string[];
  nextTaskId: string | null;
  started: boolean;
  workerId: string | null;
  idleViolationFixed: boolean;
  noSafeWorkRemains: boolean;
  reason: string;
} {
  const reloaded = reloadSessionAndReclaim({
    filePath: opts.filePath,
    nowMs: opts.nowMs,
  });
  if (!reloaded.ok || !reloaded.session) {
    return {
      ok: false,
      session: reloaded.session,
      reclaimed: reloaded.reclaimed,
      nextTaskId: null,
      started: false,
      workerId: null,
      idleViolationFixed: false,
      noSafeWorkRemains: false,
      reason: reloaded.reason,
    };
  }

  const status = reloaded.session.status;
  if (status !== "ACTIVE" && status !== "PARKED_HUMAN_CONTINUE") {
    return {
      ok: true,
      session: reloaded.session,
      reclaimed: reloaded.reclaimed,
      nextTaskId: null,
      started: false,
      workerId: null,
      idleViolationFixed: false,
      noSafeWorkRemains: false,
      reason: `session_not_active:${status}`,
    };
  }

  const reconciled = reconcileActiveSession(reloaded.session, {
    nowMs: opts.nowMs,
    fallbackCandidates: opts.fallbackCandidates,
    workerId: opts.workerId,
  });
  const saved = saveSessionFile(opts.filePath, reconciled.state);
  if (!saved.ok) {
    return {
      ok: false,
      session: reconciled.state,
      reclaimed: reloaded.reclaimed,
      nextTaskId: reconciled.nextTask?.taskId ?? null,
      started: reconciled.started,
      workerId: reconciled.workerId,
      idleViolationFixed: reconciled.idleViolationFixed,
      noSafeWorkRemains: reconciled.noSafeWorkRemains,
      reason: `reconcile_ok_save_failed:${saved.reason}`,
    };
  }
  return {
    ok: true,
    session: reconciled.state,
    reclaimed: reloaded.reclaimed,
    nextTaskId: reconciled.nextTask?.taskId ?? null,
    started: reconciled.started,
    workerId: reconciled.workerId,
    idleViolationFixed: reconciled.idleViolationFixed,
    noSafeWorkRemains: reconciled.noSafeWorkRemains,
    reason: reconciled.reason,
  };
}

/**
 * In-memory reclaim then optional durable persist (for crash-restart hooks).
 */
export function reclaimAbandonedWorkersAndPersist(opts: {
  session: NightShiftSessionState;
  filePath?: string | null;
  nowMs?: number;
}): {
  session: NightShiftSessionState;
  reclaimed: string[];
  saved: boolean;
  reason: string;
} {
  const { state, reclaimed } = reclaimAbandonedWorkers(
    opts.session,
    opts.nowMs,
  );
  if (!opts.filePath) {
    return {
      session: state,
      reclaimed,
      saved: false,
      reason: reclaimed.length ? "reclaimed_memory_only" : "no_stale_memory_only",
    };
  }
  const saved = saveSessionFile(opts.filePath, state);
  return {
    session: state,
    reclaimed,
    saved: saved.ok,
    reason: saved.ok
      ? reclaimed.length
        ? "reclaimed_and_saved"
        : "saved_no_stale"
      : `reclaim_ok_save_failed:${saved.reason}`,
  };
}

/**
 * Live agent write path: complete a RUNNING/REPAIRING task, accrue activeWorkMs
 * via durable interval-union (never fabricated deltas), and persist session JSON.
 *
 * Explicit `activeWorkMsDelta` is accepted for API compat but REJECTED for accrual.
 */
export function completeTaskAndPersist(opts: {
  filePath: string;
  session: NightShiftSessionState;
  taskId: string;
  workerId: string;
  mergeCommit?: string | null;
  fingerprintId?: string | null;
  reviewedDiffHash?: string | null;
  finalDiffHash?: string | null;
  openaiReviewId?: string | null;
  openaiDecision?: string | null;
  pr?: number | null;
  /** @deprecated Rejected — fabricated deltas do not accrue. */
  activeWorkMsDelta?: number;
  nowMs?: number;
  /** Skip durable continuation commit (tests). Default: commit. */
  skipContinuationCommit?: boolean;
  continuationStorePath?: string;
}): {
  session: NightShiftSessionState;
  saved: boolean;
  activeWorkMsDelta: number;
  reason: string;
  continuationEventId: string | null;
  continuationCommitReason: string | null;
} {
  const before = opts.session.activeWorkMs;
  const next = completeTask(opts.session, {
    taskId: opts.taskId,
    workerId: opts.workerId,
    mergeCommit: opts.mergeCommit,
    fingerprintId: opts.fingerprintId,
    reviewedDiffHash: opts.reviewedDiffHash,
    finalDiffHash: opts.finalDiffHash,
    openaiReviewId: opts.openaiReviewId,
    openaiDecision: opts.openaiDecision,
    pr: opts.pr,
    // Fabricated deltas intentionally omitted — interval-union only.
    nowMs: opts.nowMs,
  });
  const delta = next.activeWorkMs - before;
  const saved = saveSessionFile(opts.filePath, next);

  let continuationEventId: string | null = null;
  let continuationCommitReason: string | null = null;
  if (!opts.skipContinuationCommit) {
    const cont = persistTaskCompletedContinuation({
      session: next,
      taskId: opts.taskId,
      workerId: opts.workerId,
      storePath: opts.continuationStorePath,
      repoRoot: process.cwd(),
    });
    continuationEventId = cont.eventId;
    continuationCommitReason = cont.reason;
  }

  return {
    session: next,
    saved: saved.ok,
    activeWorkMsDelta: delta,
    reason: saved.ok
      ? delta > 0
        ? "completed_accrued_persisted"
        : "completed_zero_delta_persisted"
      : `completed_save_failed:${saved.reason}`,
    continuationEventId,
    continuationCommitReason,
  };
}

/**
 * Live agent write path: heartbeat ACTIVE lease during long IMPLEMENT/REPAIR.
 * Persists session so process-boundary resume keeps a fresh expiresAt.
 */
export function recordTaskProgressAndPersist(opts: {
  filePath: string;
  session: NightShiftSessionState;
  taskId: string;
  workerId: string;
  phase?: import("./task-types").NightShiftPhase;
  event?: string;
  nowMs?: number;
  leaseMs?: number;
}): {
  session: NightShiftSessionState;
  saved: boolean;
  ok: boolean;
  reason: string;
  expiresAt: string | null;
} {
  const progressed = recordTaskProgress(opts.session, {
    taskId: opts.taskId,
    workerId: opts.workerId,
    phase: opts.phase,
    event: opts.event,
    nowMs: opts.nowMs,
    leaseMs: opts.leaseMs,
  });
  if (!progressed.ok) {
    return {
      session: opts.session,
      saved: false,
      ok: false,
      reason: progressed.reason,
      expiresAt: null,
    };
  }
  const saved = saveSessionFile(opts.filePath, progressed.state);
  return {
    session: progressed.state,
    saved: saved.ok,
    ok: true,
    reason: saved.ok ? "progress_persisted" : `progress_save_failed:${saved.reason}`,
    expiresAt: progressed.expiresAt,
  };
}

export function findCanonicalHandoff(repoRoot: string): string | null {
  const dir = path.join(repoRoot, "rick/reviews/night-shift");
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter(
      (n) =>
        n.startsWith("RICK_NIGHT_SHIFT_HANDOFF__") &&
        (n.includes("IN_PROGRESS") || n.endsWith(".md")),
    )
    .sort();
  const active = files.find((f) => f.includes("IN_PROGRESS"));
  if (active) return path.join(dir, active);
  return files.length ? path.join(dir, files[files.length - 1]) : null;
}

export function loadNightShiftStatus(repoRoot = process.cwd()): NightShiftStatusSnapshot {
  const sessionPath = path.join(
    repoRoot,
    "rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json",
  );
  const session = loadSessionFile(sessionPath);
  const handoffPath = findCanonicalHandoff(repoRoot);
  const backlogPath = path.join(
    repoRoot,
    "rick/reviews/night-shift/NIGHT_SHIFT_ACTIVE_BACKLOG.md",
  );
  const statePath = path.join(
    repoRoot,
    "rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json",
  );
  let tipStackPr: number | null = null;
  let tipStackHead: string | null = null;
  let mergeStackParked: string | null = null;
  if (fs.existsSync(statePath)) {
    try {
      const st = JSON.parse(fs.readFileSync(statePath, "utf8"));
      if (typeof st.TIP_STACK_PR === "number") tipStackPr = st.TIP_STACK_PR;
      if (typeof st.TIP_STACK_HEAD === "string") tipStackHead = st.TIP_STACK_HEAD;
      if (typeof st.MERGE_STACK_PARKED === "string") {
        mergeStackParked = st.MERGE_STACK_PARKED;
      }
    } catch {
      /* ignore corrupt state — status remains read-only best-effort */
    }
  }
  return buildStatusFromSession(session, {
    handoffPath,
    backlogPath: fs.existsSync(backlogPath) ? backlogPath : null,
    tipStackPr,
    tipStackHead,
    mergeStackParked,
  });
}
