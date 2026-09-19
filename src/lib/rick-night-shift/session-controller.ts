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
import { evaluateSpawnGateWithLeases } from "./spawn-gate";
import { evaluateHashBinding } from "./hash-binding";
import {
  acquireTaskLease,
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
  STAGE_605_STATUS: "PARKED_HUMAN" as const,
  TI_D6C_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6D_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6E_STATUS: "NOT_AUTHORIZED" as const,
  TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D" as const,
  BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
  TENANT_ISOLATION_VERIFIED: "NO" as const,
  AUTHORITY_EXPANSION: "NO" as const,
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
    hourlyPolling: "OFF",
    autonomousDiscovery: "EVENT_DRIVEN",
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
  };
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

  state = {
    ...updateTask(state, opts.taskId, {
      state: "PARKED_HUMAN",
      phase: "PARKED",
      parkReason: opts.reason,
      humanDecisionRequested: opts.humanDecisionRequested,
    }),
    leases,
    parkedHumanTaskIds: state.parkedHumanTaskIds.includes(opts.taskId)
      ? state.parkedHumanTaskIds
      : [...state.parkedHumanTaskIds, opts.taskId],
    status: "PARKED_HUMAN_CONTINUE",
  };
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
  let leases = state.leases;
  const lease = leases.find(
    (l) => l.taskId === opts.taskId && l.ownerWorkerId === opts.workerId,
  );
  if (lease) {
    const hb = heartbeatLease({
      lease,
      ownerWorkerId: opts.workerId,
      phase: "REPAIR",
      event: opts.detail,
    });
    if (hb.ok) {
      leases = leases.map((l) => (l === lease ? hb.lease : l));
    }
  }
  state = {
    ...updateTask(state, opts.taskId, {
      state: "REPAIRING",
      phase: "REPAIR",
      repairCount: task.repairCount + 1,
    }),
    leases,
  };
  return pushEvent(state, "REPAIR_COMPLETED", opts.detail, {
    taskId: opts.taskId,
    workerId: opts.workerId,
  });
}

/**
 * Complete a task → DONE + fingerprint slot. Advances queue via event.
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
    activeWorkMsDelta?: number;
  },
): NightShiftSessionState {
  let leases = state.leases;
  const lease = leases.find(
    (l) => l.taskId === opts.taskId && l.ownerWorkerId === opts.workerId,
  );
  if (lease) {
    const rel = releaseLease({ lease, ownerWorkerId: opts.workerId });
    leases = leases.map((l) => (l === lease ? rel.lease : l));
  }

  state = {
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
      completedAt: nowIso(),
    }),
    leases,
    completedTaskIds: state.completedTaskIds.includes(opts.taskId)
      ? state.completedTaskIds
      : [...state.completedTaskIds, opts.taskId],
    activeWorkMs: state.activeWorkMs + (opts.activeWorkMsDelta || 0),
    status: "ACTIVE",
  };
  state = pushEvent(state, "TASK_COMPLETED", `DONE ${opts.taskId}`, {
    taskId: opts.taskId,
    workerId: opts.workerId,
  });
  return pushEvent(state, "QUEUE_MUTATED", "select next after completion", {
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
  opts?: { taskId?: string; workerId?: string },
): {
  state: NightShiftSessionState;
  nextTask: NightShiftTask | null;
  continued: boolean;
} {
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
 */
export function reclaimAbandonedWorkers(
  state: NightShiftSessionState,
  nowMs?: number,
): {
  state: NightShiftSessionState;
  reclaimed: string[];
} {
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
      next = pushEvent(next, "CRASH_RECLAIM", `reclaimed stale lease for ${taskId}`, {
        taskId,
      });
    }
  }
  return { state: next, reclaimed };
}

/**
 * Session resume: load existing session, reclaim stales, continue.
 */
export function resumeSession(
  state: NightShiftSessionState,
  nowMs?: number,
): NightShiftSessionState {
  const { state: next } = reclaimAbandonedWorkers(state, nowMs);
  let s = pushEvent(next, "SESSION_RESUME", "session resumed", {
    at: nowIso(nowMs),
  });
  s = { ...s, status: "ACTIVE", hourlyPolling: "OFF" };
  return s;
}

export function endSession(
  state: NightShiftSessionState,
  opts: {
    endingMainCommit: string;
    sessionEnd?: string;
    reason?: "SESSION_COMPLETE" | "UNSAFE_STOP";
  },
): NightShiftSessionState {
  let s = {
    ...state,
    sessionEnd: opts.sessionEnd || nowIso(),
    endingMainCommit: opts.endingMainCommit,
    status: opts.reason || ("SESSION_COMPLETE" as const),
    hourlyPolling: "OFF" as const,
  };
  return pushEvent(s, "SESSION_END", opts.reason || "SESSION_COMPLETE");
}

/**
 * Accrue active work time (excludes blocked/waiting). Ordinary bookkeeping only.
 * Negative / non-finite deltas are ignored (no authority change).
 */
export function recordActiveWorkMs(
  state: NightShiftSessionState,
  deltaMs: number,
): NightShiftSessionState {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return state;
  return {
    ...state,
    activeWorkMs: state.activeWorkMs + Math.floor(deltaMs),
  };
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
