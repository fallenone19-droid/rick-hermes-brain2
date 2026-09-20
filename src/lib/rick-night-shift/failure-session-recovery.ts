/**
 * Map failure-mode fixtures onto real Night Shift session/lease recovery.
 * Never blind-retries unknown effects. No live remote mutation.
 */
import fs from "node:fs";
import {
  applyFailureRecovery,
  buildFailureFixture,
  type FailureModeFixture,
  type FailureModeKind,
} from "./failure-fixtures";
import { evaluateHashBinding } from "./hash-binding";
import {
  acquireTaskLease,
  markLeaseExpired,
  reclaimStaleLease,
} from "./worker-lease";
import {
  admitCandidate,
  advanceOnEvent,
  beginRepair,
  startTask,
} from "./session-controller";
import type { NightShiftSessionState, NightShiftTask } from "./task-types";

export type SessionRecoveryResult = {
  state: NightShiftSessionState;
  action: string;
  blindRetry: boolean;
  ok: boolean;
  detail: string;
  reconcileRequired: boolean;
};

function findTask(
  state: NightShiftSessionState,
  taskId: string,
): NightShiftTask | undefined {
  return state.tasks.find((t) => t.taskId === taskId);
}

/**
 * Seed a RUNNING task with an ACTIVE lease for recovery exercises.
 */
export function seedRunningTaskForRecovery(
  state: NightShiftSessionState,
  opts: {
    taskId: string;
    workerId: string;
    nowMs: number;
    leaseMs?: number;
    problemSignature?: string;
  },
): NightShiftSessionState {
  let s = state;
  const admitted = admitCandidate(s, {
    taskId: opts.taskId,
    description: `recovery fixture ${opts.taskId}`,
    problemSignature:
      opts.problemSignature || `night_shift:failure_recovery:${opts.taskId}`,
  });
  s = admitted.state;
  if (!admitted.admitted && admitted.action !== "RESUME") {
    return s;
  }
  const started = startTask(s, {
    taskId: opts.taskId,
    workerId: opts.workerId,
    nowMs: opts.nowMs,
    leaseMs: opts.leaseMs ?? 60_000,
  });
  return started.state;
}

/**
 * Apply a failure fixture against a live session object (in-memory).
 * Returns updated session + recovery disposition.
 */
export function applyFailureFixtureToSession(
  state: NightShiftSessionState,
  fixture: FailureModeFixture,
  opts?: { nowMs?: number },
): SessionRecoveryResult {
  const policy = applyFailureRecovery(fixture);
  const nowMs = opts?.nowMs ?? Date.now();

  if (policy.action === "RECONCILE_REQUIRED") {
    const task = findTask(state, fixture.taskId);
    let tasks = state.tasks;
    if (task) {
      tasks = state.tasks.map((t) =>
        t.taskId === fixture.taskId
          ? {
              ...t,
              state: "FAILED_REQUIRES_HUMAN" as const,
              phase: "PARKED" as const,
              parkReason: `RECONCILE_REQUIRED:${fixture.kind}`,
              humanDecisionRequested: fixture.detail,
              updatedAt: new Date(nowMs).toISOString(),
            }
          : t,
      );
    }
    const parked = state.parkedHumanTaskIds.includes(fixture.taskId)
      ? state.parkedHumanTaskIds
      : [...state.parkedHumanTaskIds, fixture.taskId];
    return {
      state: {
        ...state,
        tasks,
        parkedHumanTaskIds: parked,
        status: "PARKED_HUMAN_CONTINUE",
      },
      action: "RECONCILE_REQUIRED",
      blindRetry: false,
      ok: true,
      detail: fixture.detail,
      reconcileRequired: true,
    };
  }

  if (policy.action === "HALT_RETRY") {
    if (fixture.kind === "stale_hash") {
      const bind = evaluateHashBinding({
        reviewedDiffHash: String(fixture.checkpoint.reviewedDiffHash || ""),
        finalDiffHash: String(fixture.checkpoint.finalDiffHash || ""),
        currentPrDiffHash: String(fixture.checkpoint.currentPrDiffHash || ""),
        openaiDecision: "APPROVE",
      });
      return {
        state,
        action: "HALT_RETRY",
        blindRetry: false,
        ok: !bind.allowMerge,
        detail: `hash_gate:${bind.reason}`,
        reconcileRequired: false,
      };
    }
    if (fixture.kind === "duplicate_event") {
      const first = advanceOnEvent(
        state,
        "QUEUE_MUTATED",
        "fixture_duplicate_callback",
        { taskId: fixture.taskId },
      );
      const second = advanceOnEvent(
        first.state,
        "QUEUE_MUTATED",
        "fixture_duplicate_callback",
        { taskId: fixture.taskId },
      );
      const ignored = second.state.duplicatePreventionEvents.some((e) =>
        e.detail.includes("duplicate_event_ignored"),
      );
      return {
        state: second.state,
        action: "HALT_RETRY",
        blindRetry: false,
        ok: ignored,
        detail: ignored
          ? "duplicate callback ignored"
          : "duplicate not ignored",
        reconcileRequired: false,
      };
    }
    if (fixture.kind === "invalid_receipt") {
      const task = findTask(state, fixture.taskId);
      let tasks = state.tasks;
      if (task) {
        tasks = state.tasks.map((t) =>
          t.taskId === fixture.taskId
            ? {
                ...t,
                diagnostics: [
                  ...(Array.isArray(t.diagnostics) ? t.diagnostics : []),
                  `invalid_receipt:${String(fixture.checkpoint.receiptId || "unknown")}`,
                ],
                openaiDecision:
                  t.openaiDecision === "APPROVE" ? null : t.openaiDecision,
                updatedAt: new Date(nowMs).toISOString(),
              }
            : t,
        );
      }
      const notPass =
        !tasks.find((t) => t.taskId === fixture.taskId) ||
        tasks.find((t) => t.taskId === fixture.taskId)?.state !== "COMPLETED";
      return {
        state: { ...state, tasks },
        action: "HALT_RETRY",
        blindRetry: false,
        ok: notPass && fixture.checkpoint.verified === false,
        detail: "invalid_receipt_rejected_not_pass",
        reconcileRequired: false,
      };
    }
    return {
      state,
      action: "HALT_RETRY",
      blindRetry: false,
      ok: true,
      detail: fixture.detail,
      reconcileRequired: false,
    };
  }

  if (policy.action === "REPAIR") {
    const task = findTask(state, fixture.taskId);
    const workerId = task?.ownerWorkerId || "nsw_repair";
    if (!task) {
      return {
        state,
        action: "REPAIR",
        blindRetry: false,
        ok: false,
        detail: "task_missing_for_repair",
        reconcileRequired: false,
      };
    }
    if (fixture.kind === "partial_write") {
      const tempPath = String(fixture.checkpoint.tempPath || "");
      if (tempPath && fs.existsSync(tempPath)) {
        try {
          fs.unlinkSync(tempPath);
        } catch {
          /* best-effort discard */
        }
      }
    }
    const repaired = beginRepair(state, {
      taskId: fixture.taskId,
      workerId,
      detail: fixture.detail,
    });
    return {
      state: repaired,
      action: "REPAIR",
      blindRetry: false,
      ok:
        repaired.tasks.find((t) => t.taskId === fixture.taskId)?.state ===
        "REPAIRING",
      detail:
        fixture.kind === "partial_write"
          ? "discarded partial temp; same-candidate repair"
          : fixture.detail,
      reconcileRequired: false,
    };
  }

  if (policy.action === "RESUME") {
    if (
      fixture.kind === "lost_worker" ||
      fixture.kind === "crash_after_claim" ||
      fixture.kind === "crash_after_approve" ||
      fixture.kind === "crash_before_fingerprint"
    ) {
      const lease = state.leases.find((l) => l.taskId === fixture.taskId);
      if (!lease) {
        return {
          state,
          action: "RESUME",
          blindRetry: false,
          ok: false,
          detail: "lease_missing",
          reconcileRequired: false,
        };
      }
      // Force expiry then reclaim for lost_worker; crash_* resumes same lease if still valid
      if (fixture.kind === "lost_worker") {
        const expired = markLeaseExpired({
          lease: {
            ...lease,
            expiresAt: new Date(nowMs - 1).toISOString(),
          },
          nowMs,
        });
        const reclaimed = reclaimStaleLease({
          lease: expired.changed ? expired.lease : { ...lease, leaseState: "EXPIRED" },
          nowMs,
        });
        const leases = state.leases.map((l) =>
          l.taskId === fixture.taskId ? reclaimed.lease : l,
        );
        const tasks = state.tasks.map((t) =>
          t.taskId === fixture.taskId
            ? {
                ...t,
                state: "READY" as const,
                ownerWorkerId: null,
                phase: "SELECT" as const,
                updatedAt: new Date(nowMs).toISOString(),
              }
            : t,
        );
        return {
          state: { ...state, leases, tasks, status: "ACTIVE" },
          action: "RESUME",
          blindRetry: false,
          ok: reclaimed.reclaimed,
          detail: "reclaimed stale lease; task READY for single new owner",
          reconcileRequired: false,
        };
      }
      // crash_* resume: same owner without duplicate spawn
      const resumePhase =
        fixture.kind === "crash_after_approve"
          ? ("AUTO_MERGE" as const)
          : fixture.kind === "crash_before_fingerprint"
            ? ("FINGERPRINT" as const)
            : ("IMPLEMENT" as const);
      const same = acquireTaskLease({
        taskId: fixture.taskId,
        ownerWorkerId: lease.ownerWorkerId,
        phase: resumePhase,
        existing: lease,
        nowMs,
        leaseMs: 60_000,
      });
      const leases = state.leases.map((l) =>
        l.taskId === fixture.taskId && same.lease ? same.lease : l,
      );
      const tasks = state.tasks.map((t) =>
        t.taskId === fixture.taskId
          ? {
              ...t,
              phase: resumePhase,
              updatedAt: new Date(nowMs).toISOString(),
            }
          : t,
      );
      return {
        state: { ...state, leases, tasks, status: "ACTIVE" },
        action: "RESUME",
        blindRetry: false,
        ok: same.ok,
        detail: `${fixture.kind}:${same.reason}`,
        reconcileRequired: false,
      };
    }
    // openai_timeout / api_timeout — resume from durable checkpoint; no new spawn
    const resumed = advanceOnEvent(
      { ...state, status: "ACTIVE" },
      fixture.kind === "openai_timeout"
        ? "OPENAI_REVIEW_COMPLETED"
        : "TEST_COMPLETED",
      `resume_after_${fixture.kind}`,
      { taskId: fixture.taskId },
    );
    return {
      state: resumed.state,
      action: "RESUME",
      blindRetry: false,
      ok: true,
      detail: fixture.detail,
      reconcileRequired: false,
    };
  }

  return {
    state,
    action: policy.action,
    blindRetry: policy.blindRetry,
    ok: policy.ok,
    detail: fixture.detail,
    reconcileRequired: false,
  };
}

export function runFailureRecoveryMatrix(
  state: NightShiftSessionState,
  kinds: FailureModeKind[],
  opts: { taskIdPrefix: string; nowMs: number },
): {
  results: Array<{ kind: FailureModeKind; result: SessionRecoveryResult }>;
  allOk: boolean;
  anyReconcile: boolean;
} {
  const results: Array<{
    kind: FailureModeKind;
    result: SessionRecoveryResult;
  }> = [];
  for (const kind of kinds) {
    const taskId = `${opts.taskIdPrefix}-${kind}`;
    // Fresh session per kind so ordinary mutation serialization (max 1 open)
    // does not block matrix coverage of independent recovery paths.
    let s: NightShiftSessionState = {
      ...state,
      sessionId: `${state.sessionId}_${kind}`,
      tasks: [],
      leases: [],
      events: [],
      parkedHumanTaskIds: [],
      completedTaskIds: [],
      currentTaskId: null,
      openMutationUnitId: null,
      duplicatePreventionEvents: [],
      skippedAlreadyDone: [],
      activeExecutionIntervals: [],
      activeWorkMs: 0,
    };
    s = seedRunningTaskForRecovery(s, {
      taskId,
      workerId: `nsw_${kind.slice(0, 8)}`,
      nowMs: opts.nowMs,
      leaseMs: 60_000,
    });
    const fixture = buildFailureFixture(kind, taskId);
    const result = applyFailureFixtureToSession(s, fixture, {
      nowMs: opts.nowMs + 120_000,
    });
    results.push({ kind, result });
  }
  return {
    results,
    allOk: results.every((r) => r.result.ok && !r.result.blindRetry),
    anyReconcile: results.some((r) => r.result.reconcileRequired),
  };
}
