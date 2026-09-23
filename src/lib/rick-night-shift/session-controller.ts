/**
 * Night Shift session controller — event-driven ordinary engineering loop.
 *
 * Hardens: task selection, queue advancement, park-human-and-continue,
 * stale-task detection, abandoned worker recovery, duplicate prevention,
 * session resume/end, failure transitions.
 *
 * HOURLY_POLLING remains OFF. No authority expansion.
 */
import { createHash, randomBytes } from "node:crypto";
import {
  assertActiveWorkWithinWallClock,
  closeActiveExecutionInterval,
  closeAllOpenActiveExecutionIntervals,
  openActiveExecutionInterval,
  recomputeActiveWorkMsFromIntervals,
  syncActiveWorkMsFromIntervals,
} from "./active-work-accounting";
import { evaluateSpawnGateWithLeases } from "./spawn-gate";
import {
  evaluateHashBinding,
  validateHashBindingAgainstTip,
} from "./hash-binding";
import {
  acquireTaskLease,
  findActiveLeaseForTask,
  heartbeatLease,
  makeWorkerId,
  reclaimStaleLease,
  releaseLease,
} from "./worker-lease";
import type {
  NightShiftPhase,
  NightShiftSessionEvent,
  NightShiftSessionEventKind,
  NightShiftSessionState,
  NightShiftTask,
  NightShiftTaskState,
  SpawnGateInput,
} from "./task-types";
import type { TrustedTenantSecurityContext } from "@/lib/rick-tenant-isolation-enforcement";
import { resolveTenancyMode } from "@/lib/rick-tenant-isolation-enforcement";
import { requireTenantAuthorization } from "@/lib/rick-tenant-isolation-worker-authz";
import {
  assertTaskCloseoutRequiresFingerprint,
  evaluateMutationSerializationGate,
  makeMutationUnitId,
} from "./mutation-unit";
import {
  evaluatePreMutationOwnershipGates,
  type OwnershipRegistry,
} from "./ownership-registry";
import { buildMorningLedger, type NightShiftMorningLedger } from "./morning-ledger";

function id(prefix: string): string {
  return `${prefix}_${createHash("sha256")
    .update(randomBytes(12))
    .digest("hex")
    .slice(0, 12)}`;
}

function nowIso(ms?: number): string {
  return new Date(ms ?? Date.now()).toISOString();
}

const WALLS = {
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
  DISCORD_RUNTIME_STATUS: "UNKNOWN" as const,
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
  MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO" as const,
};

export function createNightShiftSession(opts: {
  sessionId?: string;
  sessionStart?: string;
  startingMainCommit: string;
}): NightShiftSessionState {
  return {
    schema: "rick.night-shift.session.v1",
    sessionId: opts.sessionId || id("ns"),
    sessionStart: opts.sessionStart || nowIso(),
    sessionEnd: null,
    status: "ACTIVE",
    startingMainCommit: opts.startingMainCommit,
    endingMainCommit: null,
    activeWorkMs: 0,
    activeExecutionIntervals: [],
    hourlyPolling: "OFF",
    autonomousDiscovery: "EVENT_DRIVEN",
    currentTaskId: null,
    openMutationUnitId: null,
    tasks: [],
    leases: [],
    events: [],
    parkedHumanTaskIds: [],
    completedTaskIds: [],
    skippedAlreadyDone: [],
    duplicatePreventionEvents: [],
    walls: { ...WALLS },
  };
}

function pushEvent(
  state: NightShiftSessionState,
  kind: NightShiftSessionEventKind,
  detail: string,
  extra?: { taskId?: string; workerId?: string; at?: string; dedupeKey?: string },
): NightShiftSessionState {
  const key =
    extra?.dedupeKey ||
    `${kind}|${extra?.taskId || ""}|${extra?.workerId || ""}|${detail}`;
  const recent = state.events.slice(-80);
  if (recent.some((e) => {
    const ek = `${e.kind}|${e.taskId || ""}|${e.workerId || ""}|${e.detail}`;
    return ek === key;
  })) {
    // Duplicate callback / queue event — idempotent ignore
    return {
      ...state,
      duplicatePreventionEvents: [
        ...state.duplicatePreventionEvents,
        {
          at: extra?.at || nowIso(),
          detail: `duplicate_event_ignored:${key}`,
        },
      ],
    };
  }
  const event: NightShiftSessionEvent = {
    eventId: id("evt"),
    kind,
    at: extra?.at || nowIso(),
    taskId: extra?.taskId,
    workerId: extra?.workerId,
    detail,
  };
  return { ...state, events: [...state.events, event].slice(-500) };
}

function updateTask(
  state: NightShiftSessionState,
  taskId: string,
  patch: Partial<NightShiftTask>,
): NightShiftSessionState {
  return {
    ...state,
    tasks: state.tasks.map((t) =>
      t.taskId === taskId
        ? { ...t, ...patch, updatedAt: nowIso() }
        : t,
    ),
  };
}

/**
 * Admit a candidate into the queue after discovery-guard / resume-before-spawn.
 * HUMAN_REQUIRED → PARKED_HUMAN and continue (does not stop session).
 */
export function admitCandidate(
  state: NightShiftSessionState,
  candidate: SpawnGateInput & {
    description: string;
    humanDecisionRequested?: string | null;
  },
): {
  state: NightShiftSessionState;
  admitted: boolean;
  action: string;
  task: NightShiftTask | null;
} {
  // Reclaim time-expired ACTIVE leases BEFORE spawn-gate evaluation.
  // Without this, findActiveLeaseForTask returns null (expired) while the
  // lease row stays ACTIVE → SPAWN can create a second mutation owner.
  {
    const reclaimed = reclaimAbandonedWorkers(state, candidate.nowMs);
    state = reclaimed.state;
    if (reclaimed.reclaimed.length > 0) {
      state = {
        ...state,
        duplicatePreventionEvents: [
          ...state.duplicatePreventionEvents,
          {
            at: nowIso(candidate.nowMs),
            detail: `reclaim_before_admit: ${reclaimed.reclaimed.join(",")}`,
          },
        ],
      };
    }
  }

  const existing = state.tasks.find((t) => t.taskId === candidate.taskId);
  if (existing && existing.state !== "DONE" && existing.state !== "COMPLETED") {
    state = {
      ...state,
      duplicatePreventionEvents: [
        ...state.duplicatePreventionEvents,
        {
          at: nowIso(),
          detail: `duplicate task admission blocked for ${candidate.taskId}`,
        },
      ],
    };
    state = pushEvent(
      state,
      "QUEUE_MUTATED",
      `duplicate task ${candidate.taskId} prevented`,
      { taskId: candidate.taskId },
    );
    return {
      state,
      admitted: false,
      action: "RESUME",
      task: existing,
    };
  }

  const gate = evaluateSpawnGateWithLeases({
    ...candidate,
    leases: state.leases,
    nowMs: candidate.nowMs,
  });

  if (gate.action === "SKIP_ALREADY_DONE") {
    state = {
      ...state,
      skippedAlreadyDone: [
        ...state.skippedAlreadyDone,
        {
          taskId: candidate.taskId,
          fingerprintId: gate.matchedFingerprintId || "unknown",
          reason: gate.reason,
        },
      ],
      duplicatePreventionEvents: [
        ...state.duplicatePreventionEvents,
        {
          at: nowIso(),
          detail: `SKIP_ALREADY_DONE ${candidate.taskId}: ${gate.reason}`,
        },
      ],
    };
    state = pushEvent(state, "QUEUE_MUTATED", gate.reason, {
      taskId: candidate.taskId,
    });
    return { state, admitted: false, action: gate.action, task: null };
  }

  if (gate.action === "PARK_HUMAN") {
    const task = makeTask({
      candidate,
      state: "PARKED_HUMAN",
      phase: "PARKED",
      disposition: gate.disposition,
      parkReason: gate.reason,
      humanDecisionRequested:
        candidate.humanDecisionRequested || gate.reason,
    });
    state = {
      ...state,
      tasks: [...state.tasks, task],
      parkedHumanTaskIds: [...state.parkedHumanTaskIds, task.taskId],
      status: "PARKED_HUMAN_CONTINUE",
    };
    state = pushEvent(
      state,
      "QUEUE_MUTATED",
      `parked human ${task.taskId}; continue`,
      { taskId: task.taskId },
    );
    return { state, admitted: true, action: "PARK_HUMAN", task };
  }

  if (gate.action === "BLOCK") {
    const task = makeTask({
      candidate,
      state: "BLOCKED_DEPENDENCY",
      phase: "SELECT",
      disposition: gate.disposition,
      blockReason: gate.reason,
    });
    state = { ...state, tasks: [...state.tasks, task] };
    state = pushEvent(state, "QUEUE_MUTATED", gate.reason, {
      taskId: task.taskId,
    });
    return { state, admitted: true, action: "BLOCK", task };
  }

  // SPAWN or RESUME → READY (resume reuses worker id when known)
  const task = makeTask({
    candidate,
    state: "READY",
    phase: "SELECT",
    disposition: gate.disposition,
    ownerWorkerId: gate.resumeWorkerId,
  });
  state = { ...state, tasks: [...state.tasks, task], status: "ACTIVE" };
  state = pushEvent(
    state,
    "QUEUE_MUTATED",
    `${gate.action} admitted ${task.taskId}`,
    { taskId: task.taskId, workerId: gate.resumeWorkerId || undefined },
  );
  return { state, admitted: true, action: gate.action, task };
}

function makeTask(opts: {
  candidate: SpawnGateInput & { description: string; humanDecisionRequested?: string | null };
  state: NightShiftTaskState;
  phase: NightShiftPhase;
  disposition: NightShiftTask["discoveryDisposition"];
  parkReason?: string | null;
  blockReason?: string | null;
  ownerWorkerId?: string | null;
  humanDecisionRequested?: string | null;
}): NightShiftTask {
  const at = nowIso();
  return {
    taskId: opts.candidate.taskId,
    description: opts.candidate.description,
    state: opts.state,
    phase: opts.phase,
    problemSignature: opts.candidate.problemSignature,
    rootCauseSignature: opts.candidate.rootCauseSignature,
    affectedFiles: opts.candidate.affectedFiles,
    diagnostics: opts.candidate.diagnostics,
    ownerWorkerId: opts.ownerWorkerId ?? null,
    currentBranch: opts.candidate.existingBranch ?? null,
    currentPr: opts.candidate.existingPr ?? null,
    headCommit: null,
    openaiReviewId: opts.candidate.existingReviewId ?? null,
    openaiDecision: null,
    reviewedDiffHash: null,
    finalDiffHash: null,
    mergeCommit: null,
    completionFingerprint: opts.candidate.existingFingerprintId ?? null,
    parkReason: opts.parkReason ?? null,
    blockReason: opts.blockReason ?? null,
    discoveryDisposition: opts.disposition,
    createdAt: at,
    updatedAt: at,
    startedAt: null,
    completedAt: null,
    repairCount: 0,
    humanDecisionRequested: opts.humanDecisionRequested ?? null,
  };
}

/**
 * Select next READY ordinary task. Skips PARKED/BLOCKED/DONE.
 * Never selects Stage 605 migration tasks.
 */
export function selectNextTask(state: NightShiftSessionState): {
  task: NightShiftTask | null;
  reason: string;
} {
  const forbidden = [
    "TI-D6C",
    "TI-D6D",
    "TI-D6E",
    "TI-C2B",
    "BOG",
    "DECISION-C",
    "DECISION-D",
  ];
  const ready = state.tasks.filter((t) => {
    if (t.state !== "READY") return false;
    if (forbidden.some((f) => t.taskId.includes(f) || (t.description || "").includes(f))) {
      return false;
    }
    return true;
  });
  if (ready.length === 0) {
    return { task: null, reason: "no_ready_tasks" };
  }
  return { task: ready[0], reason: "selected_oldest_ready" };
}

/**
 * Claim and start a READY task under a single worker lease.
 */
export function startTask(
  state: NightShiftSessionState,
  opts: {
    taskId: string;
    workerId?: string;
    branch?: string;
    nowMs?: number;
    leaseMs?: number;
    /** When set, open-PR + branch/worktree ownership gates apply before admit. */
    ownership?: {
      registry: OwnershipRegistry;
      relevantOpenPrs?: number[];
      candidateRefs?: string[];
    };
  },
): {
  state: NightShiftSessionState;
  ok: boolean;
  reason: string;
  workerId: string | null;
} {
  const task = state.tasks.find((t) => t.taskId === opts.taskId);
  if (!task) return { state, ok: false, reason: "task_not_found", workerId: null };
  if (task.state === "PARKED_HUMAN") {
    return { state, ok: false, reason: "task_parked_human", workerId: null };
  }
  if (
    task.state !== "READY" &&
    task.state !== "REPAIRING" &&
    task.state !== "RUNNING"
  ) {
    return { state, ok: false, reason: `task_not_startable:${task.state}`, workerId: null };
  }

  // Global ordinary mutation-unit serialization (no-stale-work).
  // PARKED_HUMAN tasks are not counted as open mutation units.
  const serialize = evaluateMutationSerializationGate(state, {
    candidateTaskId: opts.taskId,
  });
  if (!serialize.ok) {
    return {
      state,
      ok: false,
      reason: serialize.reason,
      workerId: null,
    };
  }

  if (opts.ownership) {
    const own = evaluatePreMutationOwnershipGates({
      registry: opts.ownership.registry,
      relevantOpenPrs: opts.ownership.relevantOpenPrs ?? [],
      candidateRefs: opts.ownership.candidateRefs ?? [],
    });
    if (!own.ok) {
      return {
        state,
        ok: false,
        reason: own.reason,
        workerId: null,
      };
    }
  }

  // Reclaim stale leases first
  let leases = state.leases.map((l) => {
    if (l.taskId !== opts.taskId) return l;
    const r = reclaimStaleLease({ lease: l, nowMs: opts.nowMs });
    return r.lease;
  });
  const existingActive = leases.find(
    (l) =>
      l.taskId === opts.taskId &&
      l.leaseState === "ACTIVE" &&
      Date.parse(l.expiresAt) > (opts.nowMs ?? Date.now()),
  );

  const workerId =
    opts.workerId ||
    task.ownerWorkerId ||
    existingActive?.ownerWorkerId ||
    makeWorkerId(`${opts.taskId}:${opts.nowMs || Date.now()}`);

  // Collision: another worker holds an active lease on a RUNNING task
  if (
    task.state === "RUNNING" &&
    existingActive &&
    existingActive.ownerWorkerId !== workerId
  ) {
    return {
      state,
      ok: false,
      reason: "lease_held_by_other_worker",
      workerId: null,
    };
  }

  const acq = acquireTaskLease({
    taskId: opts.taskId,
    ownerWorkerId: workerId,
    phase: task.state === "REPAIRING" ? "REPAIR" : "IMPLEMENT",
    branch: opts.branch || task.currentBranch,
    pr: task.currentPr,
    nowMs: opts.nowMs,
    leaseMs: opts.leaseMs,
    existing: existingActive || null,
  });
  if (!acq.ok || !acq.lease) {
    return { state, ok: false, reason: acq.reason, workerId: null };
  }

  leases = [
    ...leases.filter((l) => !(l.taskId === opts.taskId && l.leaseState === "ACTIVE")),
    acq.lease,
  ];

  state = {
    ...updateTask(state, opts.taskId, {
      state: "RUNNING",
      phase: "IMPLEMENT",
      ownerWorkerId: workerId,
      currentBranch: opts.branch || task.currentBranch,
      startedAt: task.startedAt || nowIso(opts.nowMs),
    }),
    leases,
    currentTaskId: opts.taskId,
    openMutationUnitId: makeMutationUnitId(opts.taskId, state.sessionId),
  };
  // Open a NEW execution interval at start/resume time (not original startedAt)
  // so process-boundary resume cannot re-count prior persisted spans.
  state = openActiveExecutionInterval(state, {
    taskId: opts.taskId,
    workerId,
    nowMs: opts.nowMs,
  });
  state = pushEvent(state, "WORKER_COMPLETED", `started ${opts.taskId}`, {
    taskId: opts.taskId,
    workerId,
  });
  return { state, ok: true, reason: acq.reason, workerId };
}

/**
 * Park a running/ready task for human decision and CONTINUE the session.
 * Does NOT stop Night Shift.
 *
 * Prefer {@link parkHumanAndContinueWithFallback} when SOURCE_PR_CREATION /
 * merge capability is blocked so the controller never idles waiting for the
 * parked merge-dependent task.
 */
export function parkHumanAndContinue(
  state: NightShiftSessionState,
  opts: {
    taskId: string;
    reason: string;
    humanDecisionRequested: string;
    workerId?: string;
    nowMs?: number;
  },
): NightShiftSessionState {
  return parkHumanAndContinueWithFallback(state, opts).state;
}

/**
 * Park merge-/human-blocked work then **immediately** select the next safe
 * non-parked READY task in the same tick (idleGapMs = 0).
 *
 * Required Night Shift behavior when merge capability is unavailable or
 * SOURCE_PR_CREATION is PARKED_MERGE_CAPABILITY:
 * park merge-dependent task → select non-stack fallback → no idle gap.
 */
export function parkHumanAndContinueWithFallback(
  state: NightShiftSessionState,
  opts: {
    taskId: string;
    reason: string;
    humanDecisionRequested: string;
    workerId?: string;
    nowMs?: number;
    /** When true, skip tasks whose signatures look like stacked SOURCE_PR deepeners. */
    sourcePrCreationParked?: boolean;
  },
): {
  state: NightShiftSessionState;
  nextTask: NightShiftTask | null;
  idleGapMs: 0;
  needsNonStackDiscovery: boolean;
  reason: string;
} {
  const task = state.tasks.find((t) => t.taskId === opts.taskId);
  if (!task) {
    return {
      state,
      nextTask: null,
      idleGapMs: 0,
      needsNonStackDiscovery: false,
      reason: "task_not_found",
    };
  }

  let leases = state.leases;
  if (opts.workerId) {
    const lease = leases.find(
      (l) => l.taskId === opts.taskId && l.ownerWorkerId === opts.workerId,
    );
    if (lease) {
      const rel = releaseLease({ lease, ownerWorkerId: opts.workerId });
      leases = leases.map((l) => (l === lease ? rel.lease : l));
    }
  }

  const parkedMuId = makeMutationUnitId(opts.taskId, state.sessionId);
  state = {
    ...updateTask(state, opts.taskId, {
      state: "PARKED_HUMAN",
      phase: "PARKED",
      parkReason: opts.reason,
      humanDecisionRequested: opts.humanDecisionRequested,
      ownerWorkerId: null,
    }),
    leases,
    parkedHumanTaskIds: state.parkedHumanTaskIds.includes(opts.taskId)
      ? state.parkedHumanTaskIds
      : [...state.parkedHumanTaskIds, opts.taskId],
    status: "PARKED_HUMAN_CONTINUE",
    currentTaskId:
      state.currentTaskId === opts.taskId ? null : state.currentTaskId ?? null,
    // PARKED_HUMAN is not an active ordinary mutation unit.
    openMutationUnitId:
      state.openMutationUnitId === parkedMuId
        ? null
        : state.openMutationUnitId ?? null,
  };
  // PARKED_HUMAN waiting must not accrue active work.
  state = closeActiveExecutionInterval(state, {
    taskId: opts.taskId,
    nowMs: opts.nowMs,
    reason: "parked_human",
  });
  state = pushEvent(
    state,
    "QUEUE_MUTATED",
    `PARKED_HUMAN ${opts.taskId}; session continues`,
    { taskId: opts.taskId, workerId: opts.workerId },
  );

  const selected = opts.sourcePrCreationParked
    ? selectNonStackFallbackTask(state)
    : selectNextTask(state);

  state = pushEvent(
    state,
    "QUEUE_MUTATED",
    selected.task
      ? `fallback_selected ${selected.task.taskId} idleGapMs=0`
      : `fallback_none needs_non_stack_discovery idleGapMs=0`,
    { taskId: selected.task?.taskId },
  );

  return {
    state,
    nextTask: selected.task,
    idleGapMs: 0,
    needsNonStackDiscovery: !selected.task,
    reason: selected.reason,
  };
}

/** Heuristic: stacked SOURCE_PR / tip-deepening work — skip while merge parked. */
function looksLikeStackedSourcePrTask(task: NightShiftTask): boolean {
  const blob = `${task.taskId} ${task.description || ""} ${task.problemSignature || ""}`.toLowerCase();
  return (
    blob.includes("tip-stack") ||
    blob.includes("tip_stack") ||
    blob.includes("stack deepen") ||
    blob.includes("source_pr") ||
    /ns-p5[0-9]/.test(blob) // late stacked tip tasks NS-P50+
  );
}

/**
 * Like selectNextTask, but when merge/SOURCE_PR is parked, prefer READY tasks
 * that are not stacked tip-deepening work.
 */
export function selectNonStackFallbackTask(state: NightShiftSessionState): {
  task: NightShiftTask | null;
  reason: string;
} {
  const { task: first } = selectNextTask(state);
  if (!first) return { task: null, reason: "no_ready_tasks" };
  if (!looksLikeStackedSourcePrTask(first)) {
    return { task: first, reason: "selected_non_stack_ready" };
  }
  const forbidden = [
    "TI-D6C",
    "TI-D6D",
    "TI-D6E",
    "TI-C2B",
    "BOG",
    "DECISION-C",
    "DECISION-D",
  ];
  const ready = state.tasks.filter((t) => {
    if (t.state !== "READY") return false;
    if (forbidden.some((f) => t.taskId.includes(f) || (t.description || "").includes(f))) {
      return false;
    }
    if (looksLikeStackedSourcePrTask(t)) return false;
    return true;
  });
  if (ready.length === 0) {
    return { task: null, reason: "no_non_stack_ready_needs_discovery" };
  }
  return { task: ready[0], reason: "selected_non_stack_ready" };
}

/**
 * Mark ordinary failure as REPAIRING (same candidate — no duplicate spawn).
 */
export function beginRepair(
  state: NightShiftSessionState,
  opts: { taskId: string; detail: string; workerId: string },
): NightShiftSessionState {
  const task = state.tasks.find((t) => t.taskId === opts.taskId);
  if (!task) return state;
  // NS-P80: heartbeat via shared progress path before REPAIR transition.
  const progressed = recordTaskProgress(state, {
    taskId: opts.taskId,
    workerId: opts.workerId,
    phase: "REPAIR",
    event: opts.detail,
  });
  state = progressed.ok ? progressed.state : state;
  state = {
    ...updateTask(state, opts.taskId, {
      state: "REPAIRING",
      phase: "REPAIR",
      repairCount: task.repairCount + 1,
    }),
  };
  // Repair is still active execution — ensure an open interval exists.
  state = openActiveExecutionInterval(state, {
    taskId: opts.taskId,
    workerId: opts.workerId,
  });
  return pushEvent(state, "REPAIR_COMPLETED", opts.detail, {
    taskId: opts.taskId,
    workerId: opts.workerId,
  });
}

/**
 * NS-P80: heartbeat the ACTIVE lease for a RUNNING/REPAIRING task.
 * Extends expiresAt so long IMPLEMENT work does not get reclaimed mid-task.
 * Idempotent for wrong owner / missing lease (returns ok:false, state unchanged).
 * Does not expand authority. HOURLY_POLLING remains OFF.
 */
export function recordTaskProgress(
  state: NightShiftSessionState,
  opts: {
    taskId: string;
    workerId: string;
    phase?: NightShiftPhase;
    event?: string;
    nowMs?: number;
    leaseMs?: number;
  },
): {
  state: NightShiftSessionState;
  ok: boolean;
  reason: string;
  expiresAt: string | null;
} {
  const task = state.tasks.find((t) => t.taskId === opts.taskId);
  if (!task) {
    return { state, ok: false, reason: "task_not_found", expiresAt: null };
  }
  if (task.state !== "RUNNING" && task.state !== "REPAIRING") {
    return {
      state,
      ok: false,
      reason: `task_not_progressable:${task.state}`,
      expiresAt: null,
    };
  }
  const lease = state.leases.find(
    (l) =>
      l.taskId === opts.taskId &&
      l.ownerWorkerId === opts.workerId &&
      l.leaseState === "ACTIVE",
  );
  if (!lease) {
    return { state, ok: false, reason: "no_active_lease", expiresAt: null };
  }
  const hb = heartbeatLease({
    lease,
    ownerWorkerId: opts.workerId,
    phase: opts.phase ?? (task.state === "REPAIRING" ? "REPAIR" : task.phase),
    nowMs: opts.nowMs,
    leaseMs: opts.leaseMs,
    event: opts.event || `progress:${opts.taskId}`,
  });
  if (!hb.ok) {
    return { state, ok: false, reason: hb.reason, expiresAt: null };
  }
  let next: NightShiftSessionState = {
    ...state,
    leases: state.leases.map((l) => (l === lease ? hb.lease : l)),
  };
  if (opts.phase && opts.phase !== task.phase) {
    next = updateTask(next, opts.taskId, { phase: opts.phase });
  } else {
    next = updateTask(next, opts.taskId, {});
  }
  next = pushEvent(
    next,
    "QUEUE_MUTATED",
    opts.event || `progress ${opts.taskId}`,
    {
      taskId: opts.taskId,
      workerId: opts.workerId,
      dedupeKey: `progress|${opts.taskId}|${opts.workerId}|${hb.lease.expiresAt}`,
    },
  );
  return {
    state: next,
    ok: true,
    reason: "progress_heartbeat_ok",
    expiresAt: hb.lease.expiresAt,
  };
}

/**
 * Active-work delta from task.startedAt → now.
 * @deprecated Prefer durable activeExecutionIntervals + union recompute.
 * Kept for diagnostics / migration helpers only — live complete path ignores this
 * when intervals are present.
 */
export function computeActiveWorkMsDeltaFromStartedAt(
  task: { startedAt: string | null } | null | undefined,
  nowMs: number = Date.now(),
): number {
  if (!task?.startedAt) return 0;
  const start = Date.parse(task.startedAt);
  if (!Number.isFinite(start)) return 0;
  const delta = Math.floor(nowMs - start);
  return delta > 0 ? delta : 0;
}

/**
 * Resolve how much active work to accrue on completion.
 *
 * LIVE PATH (default): fabricated `activeWorkMsDelta` is REJECTED.
 * Accrual comes solely from closing the durable execution interval and
 * recomputing the interval-union (capped by wall clock).
 *
 * Legacy `accrueFromStartedAt` is ignored when intervals exist.
 */
export function resolveCompleteTaskActiveWorkMsDelta(
  state: NightShiftSessionState,
  opts: {
    taskId: string;
    activeWorkMsDelta?: number;
    accrueFromStartedAt?: boolean;
    nowMs?: number;
  },
): number {
  // Fabricated / guessed explicit deltas are never applied on the live path.
  void opts.activeWorkMsDelta;
  void opts.accrueFromStartedAt;
  const before = state.activeWorkMs || 0;
  // Caller closes interval then syncs; this helper reports projected union delta
  // for observability only when intervals already closed.
  const projected = recomputeActiveWorkMsFromIntervals(
    state,
    opts.nowMs ?? Date.now(),
  );
  const delta = projected - before;
  return delta > 0 ? delta : 0;
}

/**
 * Complete a task → DONE + fingerprint slot. Advances queue via event.
 *
 * Active-work accounting (interval-union):
 * - Closes the open execution interval for this task at nowMs.
 * - Recomputes activeWorkMs as union(intervals) capped by wall clock.
 * - Explicit `activeWorkMsDelta` is REJECTED (fabricated deltas removed).
 * - Duplicate completion is idempotent (no additional active time).
 */
export function completeTask(
  state: NightShiftSessionState,
  opts: {
    taskId: string;
    workerId: string;
    mergeCommit?: string | null;
    fingerprintId?: string | null;
    reviewedDiffHash?: string | null;
    finalDiffHash?: string | null;
    openaiReviewId?: string | null;
    openaiDecision?: string | null;
    pr?: number | null;
    /** When true, refuse DONE without completionFingerprint. */
    requireFingerprint?: boolean;
    /** @deprecated Rejected — fabricated deltas no longer accrue. */
    activeWorkMsDelta?: number;
    /** @deprecated Prefer durable intervals; ignored when intervals present. */
    accrueFromStartedAt?: boolean;
    nowMs?: number;
  },
): NightShiftSessionState {
  const task = state.tasks.find((t) => t.taskId === opts.taskId);
  if (!task) return state;

  // Duplicate completion / replayed continuation — no additional active time.
  if (
    task.state === "DONE" ||
    task.state === "COMPLETED" ||
    state.completedTaskIds.includes(opts.taskId)
  ) {
    return state;
  }

  const needsFingerprint =
    Boolean(opts.mergeCommit) || opts.requireFingerprint === true;
  if (needsFingerprint) {
    const fpGate = assertTaskCloseoutRequiresFingerprint({
      fingerprintId: opts.fingerprintId,
    });
    if (!fpGate.ok) {
      return pushEvent(
        state,
        "QUEUE_MUTATED",
        `complete_blocked:${fpGate.reason}:${opts.taskId}`,
        { taskId: opts.taskId, workerId: opts.workerId },
      );
    }
  }
  let leases = state.leases;
  const lease = leases.find(
    (l) => l.taskId === opts.taskId && l.ownerWorkerId === opts.workerId,
  );
  if (lease) {
    const rel = releaseLease({ lease, ownerWorkerId: opts.workerId });
    leases = leases.map((l) => (l === lease ? rel.lease : l));
  }

  // Reject fabricated deltas — close interval and recompute union instead.
  void opts.activeWorkMsDelta;
  void opts.accrueFromStartedAt;

  let next: NightShiftSessionState = {
    ...updateTask(state, opts.taskId, {
      state: "DONE",
      phase: "DONE",
      mergeCommit: opts.mergeCommit ?? null,
      completionFingerprint: opts.fingerprintId ?? null,
      reviewedDiffHash: opts.reviewedDiffHash ?? null,
      finalDiffHash: opts.finalDiffHash ?? null,
      openaiReviewId: opts.openaiReviewId ?? null,
      openaiDecision: opts.openaiDecision ?? null,
      currentPr: opts.pr ?? null,
      completedAt: nowIso(opts.nowMs),
      ownerWorkerId: null,
    }),
    leases,
    completedTaskIds: state.completedTaskIds.includes(opts.taskId)
      ? state.completedTaskIds
      : [...state.completedTaskIds, opts.taskId],
    status: "ACTIVE",
    currentTaskId:
      state.currentTaskId === opts.taskId ? null : state.currentTaskId ?? null,
    openMutationUnitId:
      state.openMutationUnitId &&
      state.openMutationUnitId ===
        makeMutationUnitId(opts.taskId, state.sessionId)
        ? null
        : state.openMutationUnitId ?? null,
  };

  next = closeActiveExecutionInterval(next, {
    taskId: opts.taskId,
    nowMs: opts.nowMs,
    reason: "task_completed",
  });
  // If no interval was open (legacy path), open+close from startedAt→now once
  // so real elapsed task time still counts without accepting fabricated deltas.
  const hadInterval = (state.activeExecutionIntervals ?? []).some(
    (i) => i.taskId === opts.taskId,
  );
  if (!hadInterval && task.startedAt) {
    next = openActiveExecutionInterval(next, {
      taskId: opts.taskId,
      workerId: opts.workerId,
      startAt: task.startedAt,
      nowMs: opts.nowMs,
    });
    next = closeActiveExecutionInterval(next, {
      taskId: opts.taskId,
      nowMs: opts.nowMs,
      reason: "task_completed_legacy_startedAt",
    });
  }
  next = syncActiveWorkMsFromIntervals(next, opts.nowMs ?? Date.now());

  next = pushEvent(next, "TASK_COMPLETED", `DONE ${opts.taskId}`, {
    taskId: opts.taskId,
    workerId: opts.workerId,
  });
  return pushEvent(next, "QUEUE_MUTATED", "select next after completion", {
    taskId: opts.taskId,
  });
}

/**
 * Event-driven continuation: process one session event and optionally select next.
 * No timers / hourly polling.
 */
export function advanceOnEvent(
  state: NightShiftSessionState,
  kind: NightShiftSessionEventKind,
  detail: string,
  opts?: { taskId?: string; workerId?: string; nowMs?: number },
): {
  state: NightShiftSessionState;
  nextTask: NightShiftTask | null;
  continued: boolean;
} {
  // NS-P80: live progress heartbeats when a worker reports an event on its task.
  if (opts?.taskId && opts?.workerId) {
    const progressed = recordTaskProgress(state, {
      taskId: opts.taskId,
      workerId: opts.workerId,
      event: `${kind}:${detail}`,
      nowMs: opts.nowMs,
    });
    if (progressed.ok) state = progressed.state;
  }
  state = pushEvent(state, kind, detail, opts);
  const { task } = selectNextTask(state);
  return {
    state,
    nextTask: task,
    continued: true,
  };
}

/**
 * Detect stale RUNNING tasks whose lease expired → reclaim + READY for retry.
 * TI-C3: tenant auth required under MULTI_TENANT; SO uses explicit LEGACY_UNBOUND.
 */
export function reclaimAbandonedWorkers(
  state: NightShiftSessionState,
  nowMs?: number,
  opts?: {
    tenantContext?: TrustedTenantSecurityContext | null;
    allowLegacyUnbound?: boolean;
  },
): {
  state: NightShiftSessionState;
  reclaimed: string[];
  tenantAuthDenied?: string;
} {
  const allowUnbound =
    opts?.allowLegacyUnbound === true ||
    (opts?.tenantContext == null &&
      resolveTenancyMode() === "SINGLE_OPERATOR");
  const auth = requireTenantAuthorization({
    context: opts?.tenantContext ?? null,
    surface: "night_shift_reclaim",
    allowLegacyUnbound: allowUnbound,
  });
  if (!auth.ok) {
    return {
      state,
      reclaimed: [],
      tenantAuthDenied: `TI_C3:${auth.code}:${auth.detail}`,
    };
  }

  const reclaimed: string[] = [];
  let leases = state.leases.map((l) => {
    const r = reclaimStaleLease({ lease: l, nowMs });
    if (r.reclaimed) reclaimed.push(l.taskId);
    return r.lease;
  });

  let next = { ...state, leases };
  for (const taskId of reclaimed) {
    const t = next.tasks.find((x) => x.taskId === taskId);
    if (t && (t.state === "RUNNING" || t.state === "REPAIRING")) {
      next = updateTask(next, taskId, {
        state: "READY",
        phase: "SELECT",
        ownerWorkerId: null,
      });
      // Seal active interval at reclaim time — crash downtime does not accrue.
      next = closeActiveExecutionInterval(next, {
        taskId,
        nowMs,
        reason: "lease_reclaim",
      });
      next = pushEvent(next, "CRASH_RECLAIM", `reclaimed stale lease for ${taskId}`, {
        taskId,
      });
    }
  }
  return { state: next, reclaimed };
}

/**
 * Session resume: load existing session, seal open intervals at last progress,
 * reclaim stales, continue. Prevents restart double-count of open spans.
 * TI-C3: same tenant policy as reclaim (SO unbound / MT fail-closed).
 */
export function resumeSession(
  state: NightShiftSessionState,
  nowMs?: number,
  opts?: {
    tenantContext?: TrustedTenantSecurityContext | null;
    allowLegacyUnbound?: boolean;
  },
): NightShiftSessionState {
  const t = nowMs ?? Date.now();
  // Seal any open intervals BEFORE reclaim so a fresh process cannot re-count
  // the same open span from the original start through crash downtime.
  let sealed = closeAllOpenActiveExecutionIntervals(state, {
    nowMs: t,
    reason: "process_resume_seal",
  });
  const { state: next, tenantAuthDenied } = reclaimAbandonedWorkers(
    sealed,
    t,
    opts,
  );
  if (tenantAuthDenied) {
    // Fail closed: do not resume workers under denied tenant policy.
    return pushEvent(
      sealed,
      "SESSION_RESUME",
      `TI_C3_DENIED:${tenantAuthDenied}`,
      {
        at: nowIso(t),
      },
    );
  }
  let s = pushEvent(next, "SESSION_RESUME", "session resumed", {
    at: nowIso(t),
  });
  s = { ...s, status: "ACTIVE", hourlyPolling: "OFF" };
  // Re-open intervals for tasks that remain RUNNING/REPAIRING after reclaim —
  // fresh segment only (prior sealed span already counted).
  for (const task of s.tasks) {
    if (task.state === "RUNNING" || task.state === "REPAIRING") {
      s = openActiveExecutionInterval(s, {
        taskId: task.taskId,
        workerId: task.ownerWorkerId,
        nowMs: t,
      });
    }
  }
  s = syncActiveWorkMsFromIntervals(s, t);
  return s;
}

export function endSession(
  state: NightShiftSessionState,
  opts: {
    endingMainCommit: string;
    sessionEnd?: string;
    reason?: "SESSION_COMPLETE" | "UNSAFE_STOP";
    /** Explicit early-stop justification when below minimum active work. */
    earlyStopReason?: EarlyStopReason;
    /** When true, skip minimum-active gate (tests only). */
    force?: boolean;
    ownership?: OwnershipRegistry | null;
    timerArmed?: boolean;
  },
): {
  state: NightShiftSessionState;
  ok: boolean;
  reason: string;
  gate: SessionCompletionGate;
  morningLedger: NightShiftMorningLedger | null;
} {
  const gate = evaluateSessionCompletionGate(state, {
    earlyStopReason: opts.earlyStopReason,
  });
  if (!opts.force && !gate.mayComplete) {
    const blocked = pushEvent(
      state,
      "MINIMUM_ACTIVE_WORK_CHECK",
      `endSession_refused: ${gate.reason}`,
    );
    return {
      state: blocked,
      ok: false,
      reason: gate.reason,
      gate,
      morningLedger: null,
    };
  }
  let s = {
    ...state,
    sessionEnd: opts.sessionEnd || nowIso(),
    endingMainCommit: opts.endingMainCommit,
    status: opts.reason || ("SESSION_COMPLETE" as const),
    hourlyPolling: "OFF" as const,
  };
  s = pushEvent(s, "SESSION_END", opts.reason || "SESSION_COMPLETE");
  const morningLedger = buildMorningLedger({
    session: s,
    ownership: opts.ownership ?? null,
    timerArmed: opts.timerArmed === true,
    liveAuthorityDecisionD: s.walls.LIVE_AUTHORITY_DECISION_D || "NOT_AUTHORIZED",
    multiAgentStarted:
      s.walls.MULTI_AGENT_SYSTEM_COMPLETION_STARTED || "NO",
  });
  return { state: s, ok: true, reason: "ended", gate, morningLedger };
}

/**
 * After an ordinary mutation reaches DONE: require zero unresolved residue
 * before the next eligible ordinary task may auto-start.
 */
export function evaluateNextMutationAutoStartGate(opts: {
  session: NightShiftSessionState;
  ownership?: OwnershipRegistry | null;
  relevantOpenPrs?: number[];
  candidateRefs?: string[];
}): {
  ok: boolean;
  reason: string;
  OPEN_MUTATION_UNITS: number;
  OPEN_UNDISPOSITIONED_PRS: number;
  ORPHAN_BRANCH_WORKTREES: number;
  STALE_OWNERS: number;
  STALE_LEASES: number;
} {
  const serialize = evaluateMutationSerializationGate(opts.session, {
    candidateTaskId: "__next__",
  });
  const openMu = serialize.openMutationUnits;
  let openUndisp = 0;
  let orphans = 0;
  if (opts.ownership) {
    const own = evaluatePreMutationOwnershipGates({
      registry: opts.ownership,
      relevantOpenPrs: opts.relevantOpenPrs ?? [],
      candidateRefs: opts.candidateRefs ?? [],
    });
    openUndisp = own.openPr.undispositioned.length;
    orphans = own.branch.orphans.length;
    if (!own.ok) {
      return {
        ok: false,
        reason: own.reason,
        OPEN_MUTATION_UNITS: openMu,
        OPEN_UNDISPOSITIONED_PRS: openUndisp,
        ORPHAN_BRANCH_WORKTREES: orphans,
        STALE_OWNERS: 0,
        STALE_LEASES: 0,
      };
    }
  }
  const staleOwners = opts.session.tasks.filter(
    (t) =>
      t.ownerWorkerId &&
      (t.state === "DONE" ||
        t.state === "COMPLETED" ||
        t.state === "PARKED_HUMAN"),
  ).length;
  const staleLeases = opts.session.leases.filter((l) => {
    if (l.leaseState !== "ACTIVE") return false;
    const task = opts.session.tasks.find((t) => t.taskId === l.taskId);
    return !task || task.state === "DONE" || task.state === "COMPLETED";
  }).length;
  if (openMu > 0) {
    return {
      ok: false,
      reason: "open_mutation_units",
      OPEN_MUTATION_UNITS: openMu,
      OPEN_UNDISPOSITIONED_PRS: openUndisp,
      ORPHAN_BRANCH_WORKTREES: orphans,
      STALE_OWNERS: staleOwners,
      STALE_LEASES: staleLeases,
    };
  }
  if (staleOwners > 0 || staleLeases > 0) {
    return {
      ok: false,
      reason: "stale_owner_or_lease",
      OPEN_MUTATION_UNITS: openMu,
      OPEN_UNDISPOSITIONED_PRS: openUndisp,
      ORPHAN_BRANCH_WORKTREES: orphans,
      STALE_OWNERS: staleOwners,
      STALE_LEASES: staleLeases,
    };
  }
  return {
    ok: true,
    reason: "next_eligible_task_auto_start_ok",
    OPEN_MUTATION_UNITS: openMu,
    OPEN_UNDISPOSITIONED_PRS: openUndisp,
    ORPHAN_BRANCH_WORKTREES: orphans,
    STALE_OWNERS: staleOwners,
    STALE_LEASES: staleLeases,
  };
}

/**
 * Accrue active work time — FABRICATED NUMERIC DELTAS ARE REJECTED.
 *
 * Use startTask / completeTask / park / reclaim interval open-close instead.
 * Passing a positive deltaMs is a no-op (returns state unchanged) so guessed
 * round-number values cannot satisfy the 10h gate.
 */
export function recordActiveWorkMs(
  state: NightShiftSessionState,
  deltaMs: number,
): NightShiftSessionState {
  void deltaMs;
  return state;
}

/**
 * Checkpoint open intervals at process exit (persist before dying).
 * Call from live process-exit hooks so resume does not invent time.
 */
export function checkpointActiveWorkOnProcessExit(
  state: NightShiftSessionState,
  opts?: { nowMs?: number },
): NightShiftSessionState {
  return closeAllOpenActiveExecutionIntervals(state, {
    nowMs: opts?.nowMs,
    reason: "process_exit_checkpoint",
  });
}

/** Exact-hash gate used before merge eligibility (delegates to evaluateHashBinding). */
export function hashesMatch(opts: {
  reviewedDiffHash: string | null | undefined;
  finalDiffHash: string | null | undefined;
  currentPrDiffHash: string | null | undefined;
  openaiDecision?: string | null;
}): { ok: boolean; reason: string } {
  const bind = evaluateHashBinding({
    reviewedDiffHash: opts.reviewedDiffHash,
    finalDiffHash: opts.finalDiffHash,
    currentPrDiffHash: opts.currentPrDiffHash,
    openaiDecision: opts.openaiDecision ?? "APPROVE",
  });
  return { ok: bind.ok, reason: bind.reason };
}

/**
 * Exact-hash gate that computes CURRENT_PR_DIFF_HASH from live tip (NS-P69).
 * Prefer this over injecting tip hashes by hand when a git workspace is available.
 */
export function hashesMatchAgainstTip(opts: {
  reviewedDiffHash: string | null | undefined;
  finalDiffHash: string | null | undefined;
  openaiDecision?: string | null;
  baseRef?: string;
  cwd?: string;
  exactDiff?: string;
  sourceChangedAfterReview?: boolean;
  priorApprovedHash?: string | null;
}): {
  ok: boolean;
  reason: string;
  CURRENT_PR_DIFF_HASH: string | null;
  tipOk: boolean;
} {
  const { binding, tip } = validateHashBindingAgainstTip({
    reviewedDiffHash: opts.reviewedDiffHash,
    finalDiffHash: opts.finalDiffHash,
    openaiDecision: opts.openaiDecision ?? "APPROVE",
    baseRef: opts.baseRef,
    cwd: opts.cwd,
    exactDiff: opts.exactDiff,
    sourceChangedAfterReview: opts.sourceChangedAfterReview,
    priorApprovedHash: opts.priorApprovedHash,
  });
  if (!tip.ok) {
    return {
      ok: false,
      reason: `tip_compute_failed:${tip.reason}`,
      CURRENT_PR_DIFF_HASH: null,
      tipOk: false,
    };
  }
  return {
    ok: binding.ok,
    reason: binding.reason,
    CURRENT_PR_DIFF_HASH: tip.CURRENT_PR_DIFF_HASH,
    tipOk: true,
  };
}

/**
 * Sensitive / Stage 605 classes must never be auto-started by Night Shift.
 */
export function isForbiddenNightShiftMutation(taskId: string, description = ""): boolean {
  const blob = `${taskId} ${description}`.toUpperCase();
  const needles = [
    "TI-D6C",
    "TI-D6D",
    "TI-D6E",
    "TI-C2B",
    "BUSINESS_OPERATIONS_GATE",
    "DECISION_C",
    "DECISION_D",
    "LIVE_AUTHORITY",
    "MULTI-AGENT SYSTEM COMPLETION",
    "MULTI_AGENT_SYSTEM_COMPLETION",
  ];
  return needles.some((n) => blob.includes(n));
}

/** 10-hour minimum active work (excludes blocked/idle). Not wall-clock. */
export const MINIMUM_ACTIVE_WORK_MS = 10 * 60 * 60 * 1000;

export type EarlyStopReason =
  | "NO_SAFE_USEFUL_WORK_REMAINS"
  | "UNSAFE_SYSTEM_STATE_REQUIRES_HUMAN"
  /** Explicit human end-of-session (e.g. morning stop). Not a controller failure. */
  | "HUMAN_ENDED_FOR_MORNING";

export type SessionCompletionGate = {
  mayComplete: boolean;
  reason: string;
  activeWorkMs: number;
  minimumActiveWorkMs: number;
  minimumMet: boolean;
  earlyStopReason: EarlyStopReason | null;
  hasRunningOrRepairing: boolean;
  hasReadyEligible: boolean;
};

export type FallbackCandidate = {
  taskId: string;
  description: string;
  problemSignature: string;
  affectedFiles?: string[];
};

/**
 * Enforce: cannot SESSION_COMPLETE below 10h active unless explicitly
 * NO_SAFE_USEFUL_WORK_REMAINS or UNSAFE_SYSTEM_STATE_REQUIRES_HUMAN.
 */
export function evaluateSessionCompletionGate(
  state: NightShiftSessionState,
  opts?: { earlyStopReason?: EarlyStopReason | null; nowMs?: number },
): SessionCompletionGate {
  const nowMs = opts?.nowMs ?? Date.now();
  // Prefer interval-union recompute when intervals exist (never trust inflated legacy alone).
  const intervals = state.activeExecutionIntervals ?? [];
  const activeWorkMs =
    intervals.length > 0
      ? recomputeActiveWorkMsFromIntervals(state, nowMs)
      : state.activeWorkMs || 0;
  const wall = assertActiveWorkWithinWallClock(
    { ...state, activeWorkMs },
    nowMs,
  );
  // Hard invariant: never allow active > wall for gate decisions.
  const gatedActive = wall.ok ? activeWorkMs : Math.min(activeWorkMs, wall.wallClockMs);
  const minimumMet = gatedActive >= MINIMUM_ACTIVE_WORK_MS;
  const hasRunningOrRepairing = state.tasks.some(
    (t) => t.state === "RUNNING" || t.state === "REPAIRING",
  );
  const { task: ready } = selectNextTask(state);
  const hasReadyEligible = Boolean(ready);
  const early = opts?.earlyStopReason ?? null;

  if (minimumMet) {
    return {
      mayComplete: true,
      reason: "minimum_active_work_met",
      activeWorkMs: gatedActive,
      minimumActiveWorkMs: MINIMUM_ACTIVE_WORK_MS,
      minimumMet: true,
      earlyStopReason: null,
      hasRunningOrRepairing,
      hasReadyEligible,
    };
  }
  if (early === "NO_SAFE_USEFUL_WORK_REMAINS" && !hasReadyEligible && !hasRunningOrRepairing) {
    return {
      mayComplete: true,
      reason: "early_stop_no_safe_useful_work",
      activeWorkMs: gatedActive,
      minimumActiveWorkMs: MINIMUM_ACTIVE_WORK_MS,
      minimumMet: false,
      earlyStopReason: early,
      hasRunningOrRepairing,
      hasReadyEligible,
    };
  }
  if (early === "UNSAFE_SYSTEM_STATE_REQUIRES_HUMAN") {
    return {
      mayComplete: true,
      reason: "early_stop_unsafe_requires_human",
      activeWorkMs: gatedActive,
      minimumActiveWorkMs: MINIMUM_ACTIVE_WORK_MS,
      minimumMet: false,
      earlyStopReason: early,
      hasRunningOrRepairing,
      hasReadyEligible,
    };
  }
  // Explicit human morning stop: allowed below 10h once no RUNNING/REPAIRING remains.
  if (early === "HUMAN_ENDED_FOR_MORNING" && !hasRunningOrRepairing) {
    return {
      mayComplete: true,
      reason: "early_stop_human_ended_for_morning",
      activeWorkMs: gatedActive,
      minimumActiveWorkMs: MINIMUM_ACTIVE_WORK_MS,
      minimumMet: false,
      earlyStopReason: early,
      hasRunningOrRepairing,
      hasReadyEligible,
    };
  }
  return {
    mayComplete: false,
    reason: "below_minimum_active_work_must_continue",
    activeWorkMs: gatedActive,
    minimumActiveWorkMs: MINIMUM_ACTIVE_WORK_MS,
    minimumMet: false,
    earlyStopReason: null,
    hasRunningOrRepairing,
    hasReadyEligible,
  };
}

/**
 * Invariant: ACTIVE session with eligible work cannot have no active task.
 */
export function assertActiveSessionHasTaskOrEligibleWork(
  state: NightShiftSessionState,
): {
  ok: boolean;
  violation: string | null;
  hasActiveTask: boolean;
  hasEligibleReady: boolean;
} {
  if (state.status !== "ACTIVE" && state.status !== "PARKED_HUMAN_CONTINUE") {
    return { ok: true, violation: null, hasActiveTask: false, hasEligibleReady: false };
  }
  const hasActiveTask = state.tasks.some(
    (t) => t.state === "RUNNING" || t.state === "REPAIRING",
  );
  const { task } = selectNextTask(state);
  const hasEligibleReady = Boolean(task);
  if (hasActiveTask) {
    return { ok: true, violation: null, hasActiveTask: true, hasEligibleReady };
  }
  if (hasEligibleReady) {
    return {
      ok: false,
      violation: "ACTIVE_SESSION_WITH_ELIGIBLE_WORK_CANNOT_HAVE_NO_ACTIVE_TASK",
      hasActiveTask: false,
      hasEligibleReady: true,
    };
  }
  return { ok: true, violation: null, hasActiveTask: false, hasEligibleReady: false };
}

export type ResolveBlockKind =
  | "PARKED_HUMAN_CONTINUE"
  | "BLOCKED_DEPENDENCY"
  | "BLOCKED_EXTERNAL"
  | "MERGE_CAPABILITY_BLOCKED";

/**
 * ANY resolution of park/block/merge-capability MUST emit BLOCK_RESOLVED and
 * immediately reevaluate → select → resume-before-spawn → admit/start path.
 * No human message required.
 */
export function resolveBlockAndContinue(
  state: NightShiftSessionState,
  opts: {
    blockKind: ResolveBlockKind;
    detail: string;
    /** Optional merge-parked task ids to leave PARKED_HUMAN (walls) untouched. */
    nowMs?: number;
    fallbackCandidates?: FallbackCandidate[];
    workerId?: string;
  },
): {
  state: NightShiftSessionState;
  nextTask: NightShiftTask | null;
  started: boolean;
  workerId: string | null;
  needsNonStackDiscovery: boolean;
  noSafeWorkRemains: boolean;
  reason: string;
} {
  let s = pushEvent(state, "BLOCK_RESOLVED", `${opts.blockKind}: ${opts.detail}`, {
    at: nowIso(opts.nowMs),
  });
  s = { ...s, status: "ACTIVE", hourlyPolling: "OFF" };

  return continueAfterBlockResolved(s, {
    nowMs: opts.nowMs,
    fallbackCandidates: opts.fallbackCandidates,
    workerId: opts.workerId,
    trigger: "BLOCK_RESOLVED",
  });
}

/**
 * Session hygiene (NS-P78):
 * - DONE/COMPLETED tasks must have phase=DONE; release stray ACTIVE leases on them
 * - RUNNING/REPAIRING without a non-expired ACTIVE lease get a repaired lease
 * - currentTaskId restored from RUNNING when null
 *
 * Idempotent. Does not expand authority. HOURLY_POLLING remains OFF.
 */
export function normalizeSessionHygiene(
  state: NightShiftSessionState,
  opts?: { nowMs?: number },
): {
  state: NightShiftSessionState;
  donePhaseFixed: string[];
  leasesRepaired: string[];
  staleLeasesOnDoneReleased: string[];
  reason: string;
} {
  const nowMs = opts?.nowMs ?? Date.now();
  let s = state;
  const donePhaseFixed: string[] = [];
  const leasesRepaired: string[] = [];
  const staleLeasesOnDoneReleased: string[] = [];

  for (const t of s.tasks) {
    if (t.state !== "DONE" && t.state !== "COMPLETED") continue;
    if (t.phase !== "DONE") {
      s = updateTask(s, t.taskId, { phase: "DONE" });
      donePhaseFixed.push(t.taskId);
    }
    const active = s.leases.find(
      (l) => l.taskId === t.taskId && l.leaseState === "ACTIVE",
    );
    if (active) {
      const rel = releaseLease({
        lease: active,
        ownerWorkerId: active.ownerWorkerId,
      });
      s = {
        ...s,
        leases: s.leases.map((l) => (l === active ? rel.lease : l)),
      };
      staleLeasesOnDoneReleased.push(t.taskId);
    }
  }

  for (const t of s.tasks) {
    if (t.state !== "RUNNING" && t.state !== "REPAIRING") continue;
    if (findActiveLeaseForTask(s.leases, t.taskId, nowMs)) continue;

    const workerId =
      t.ownerWorkerId || makeWorkerId(`${t.taskId}:hygiene:${nowMs}`);
    const workPhase: NightShiftPhase =
      t.state === "REPAIRING"
        ? "REPAIR"
        : t.phase === "DONE" ||
            t.phase === "PARKED" ||
            t.phase === "SELECT" ||
            !t.phase
          ? "IMPLEMENT"
          : t.phase;

    const acq = acquireTaskLease({
      taskId: t.taskId,
      ownerWorkerId: workerId,
      phase: workPhase,
      branch: t.currentBranch,
      pr: t.currentPr,
      nowMs,
    });
    if (!acq.ok || !acq.lease) continue;

    s = {
      ...updateTask(s, t.taskId, {
        ownerWorkerId: workerId,
        phase: workPhase,
      }),
      leases: [
        ...s.leases.filter(
          (l) => !(l.taskId === t.taskId && l.leaseState === "ACTIVE"),
        ),
        acq.lease,
      ],
    };
    leasesRepaired.push(t.taskId);
  }

  if (!s.currentTaskId) {
    const running = s.tasks.find(
      (t) => t.state === "RUNNING" || t.state === "REPAIRING",
    );
    if (running) {
      s = { ...s, currentTaskId: running.taskId };
    }
  }

  const changed =
    donePhaseFixed.length +
      leasesRepaired.length +
      staleLeasesOnDoneReleased.length >
    0;
  if (changed) {
    s = pushEvent(
      s,
      "QUEUE_MUTATED",
      `normalizeSessionHygiene phase=${donePhaseFixed.length} lease=${leasesRepaired.length} doneLease=${staleLeasesOnDoneReleased.length}`,
      {
        dedupeKey: `hygiene|${nowMs}|${donePhaseFixed.join(",")}|${leasesRepaired.join(",")}`,
      },
    );
  }

  return {
    state: s,
    donePhaseFixed,
    leasesRepaired,
    staleLeasesOnDoneReleased,
    reason: changed ? "hygiene_applied" : "hygiene_clean",
  };
}

/**
 * Event-driven reconcile (not hourly polling): if ACTIVE/PARKED_HUMAN_CONTINUE
 * and below 10h with no running task, must select/start or admit fallback or
 * record NO_SAFE_WORK_REMAINS.
 */
export function reconcileActiveSession(
  state: NightShiftSessionState,
  opts?: {
    nowMs?: number;
    fallbackCandidates?: FallbackCandidate[];
    workerId?: string;
  },
): {
  state: NightShiftSessionState;
  nextTask: NightShiftTask | null;
  started: boolean;
  workerId: string | null;
  idleViolationFixed: boolean;
  noSafeWorkRemains: boolean;
  reason: string;
} {
  const { state: reclaimed } = reclaimAbandonedWorkers(state, opts?.nowMs);
  let s = reclaimed;
  const hyg = normalizeSessionHygiene(s, { nowMs: opts?.nowMs });
  s = hyg.state;
  s = pushEvent(s, "IDLE_RECONCILED", "reconcileActiveSession", {
    at: nowIso(opts?.nowMs),
  });

  const inv = assertActiveSessionHasTaskOrEligibleWork(s);
  if (inv.hasActiveTask) {
    const running = s.tasks.find((t) => t.state === "RUNNING" || t.state === "REPAIRING")!;
    return {
      state: s,
      nextTask: running,
      started: true,
      workerId: running.ownerWorkerId,
      idleViolationFixed: hyg.reason === "hygiene_applied",
      noSafeWorkRemains: false,
      reason:
        hyg.reason === "hygiene_applied"
          ? "already_has_active_task_hygiene_repaired"
          : "already_has_active_task",
    };
  }

  const continued = continueAfterBlockResolved(s, {
    nowMs: opts?.nowMs,
    fallbackCandidates: opts?.fallbackCandidates,
    workerId: opts?.workerId,
    trigger: "IDLE_RECONCILED",
  });
  return {
    ...continued,
    idleViolationFixed: inv.violation !== null || continued.started,
  };
}

function continueAfterBlockResolved(
  state: NightShiftSessionState,
  opts: {
    nowMs?: number;
    fallbackCandidates?: FallbackCandidate[];
    workerId?: string;
    trigger: string;
  },
): {
  state: NightShiftSessionState;
  nextTask: NightShiftTask | null;
  started: boolean;
  workerId: string | null;
  needsNonStackDiscovery: boolean;
  noSafeWorkRemains: boolean;
  reason: string;
} {
  let s = state;

  // 1) Prefer existing READY (resume-before-spawn via select)
  let selected = selectNonStackFallbackTask(s);
  if (!selected.task) {
    selected = selectNextTask(s);
  }

  // 2) If empty, admit fallback ladder candidates (ordinary only)
  if (!selected.task && opts.fallbackCandidates && opts.fallbackCandidates.length > 0) {
    for (const c of opts.fallbackCandidates) {
      if (isForbiddenNightShiftMutation(c.taskId, c.description)) continue;
      const adm = admitCandidate(s, {
        taskId: c.taskId,
        description: c.description,
        problemSignature: c.problemSignature,
        affectedFiles: c.affectedFiles,
        nowMs: opts.nowMs,
      });
      s = adm.state;
      if (adm.admitted || (adm.task && adm.task.state === "READY")) {
        selected = { task: adm.task, reason: "fallback_ladder_admitted" };
        if (selected.task?.state === "READY") break;
      }
    }
    if (!selected.task || selected.task.state !== "READY") {
      selected = selectNextTask(s);
    }
  }

  if (!selected.task || selected.task.state !== "READY") {
    const gate = evaluateSessionCompletionGate(s);
    if (!gate.minimumMet) {
      s = pushEvent(
        s,
        "NO_SAFE_WORK_REMAINS",
        `${opts.trigger}: no eligible READY after fallback; below minimum`,
        { at: nowIso(opts.nowMs) },
      );
      return {
        state: s,
        nextTask: null,
        started: false,
        workerId: null,
        needsNonStackDiscovery: true,
        noSafeWorkRemains: true,
        reason: "no_safe_work_remains_below_minimum",
      };
    }
    s = pushEvent(
      s,
      "NO_SAFE_WORK_REMAINS",
      `${opts.trigger}: no eligible READY; minimum already met`,
      { at: nowIso(opts.nowMs) },
    );
    return {
      state: s,
      nextTask: null,
      started: false,
      workerId: null,
      needsNonStackDiscovery: false,
      noSafeWorkRemains: true,
      reason: "no_safe_work_remains",
    };
  }

  // 3) Start selected READY task (single-owner lease)
  const started = startTask(s, {
    taskId: selected.task.taskId,
    workerId: opts.workerId,
    nowMs: opts.nowMs,
  });
  s = started.state;
  s = pushEvent(
    s,
    "QUEUE_MUTATED",
    `${opts.trigger}: started ${selected.task.taskId}`,
    { taskId: selected.task.taskId, workerId: started.workerId || undefined },
  );

  return {
    state: s,
    nextTask: s.tasks.find((t) => t.taskId === selected.task!.taskId) || null,
    started: started.ok,
    workerId: started.workerId,
    needsNonStackDiscovery: false,
    noSafeWorkRemains: false,
    reason: started.ok ? "started_next_eligible" : started.reason,
  };
}
