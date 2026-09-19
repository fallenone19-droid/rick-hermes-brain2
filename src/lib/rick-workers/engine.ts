/**
 * Rick Manager orchestrator — Multi-Agent Workers Stage 1.
 * Workers never auto-complete parent authority; Rick accepts/rejects.
 */
import {
  captureExpectationFromValidation,
  ingestOutcome,
  processFeedback,
} from "@/lib/rick-feedback";
import { modelRoute } from "@/lib/rick-models";
import type { TrustedTenantSecurityContext } from "@/lib/rick-tenant-isolation-enforcement";
import {
  refuseDurableTenantPersist,
  requirePropagationContext,
  workerHandoffPropagation,
} from "@/lib/rick-tenant-isolation-propagation";
import {
  canStartTask,
  countChildren,
  countTasksToday,
  dependenciesSatisfied,
  snapshotConcurrency,
} from "./concurrency";
import { emitWorkerEvent } from "./events";
import { dispatchWorkerHandler } from "./handlers";
import { newWorkerId } from "./ids";
import {
  emptyCost,
  getPauseState,
  getRoutingPref,
  getTask,
  listReliability,
  listTasks,
  listWorkers,
  markProcessed,
  recordReliabilityEvent,
  saveResult,
  saveTask,
  saveWorker,
  setPauseState,
  setRoutingPref,
  wasProcessed,
  getResult,
} from "./persistence";
import { assertWorkerCanRun, routeWorkerTask } from "./router";
import { workerMayInvokeTool } from "./tool-scope";
import {
  DEFAULT_CONCURRENCY,
  type ConcurrencyLimits,
  type RickAcceptance,
  type WorkerResult,
  type WorkerTask,
  type WorkerType,
} from "./types";

export type CreateWorkerTaskInput = {
  objective: string;
  workerType?: WorkerType;
  forceType?: WorkerType;
  requiredCapabilities?: string[];
  parentTaskId?: string;
  projectId?: string;
  opportunityId?: string;
  scoutRunId?: string;
  inputs?: WorkerTask["inputs"];
  constraints?: string[];
  acceptanceCriteria?: string[];
  dependsOn?: string[];
  timeoutMs?: number;
  idempotencyKey?: string;
  origin?: WorkerTask["origin"];
  /** Test hooks */
  simulate?: "stall" | "timeout" | "fail_once" | "always_fail";
  assignToWorkerId?: string;
  skipAutoStart?: boolean;
  limits?: ConcurrencyLimits;
  /** C2A: sealed context at handoff boundary only — not persisted. */
  tenantContext?: TrustedTenantSecurityContext;
  /** C2A hard wall: requesting durable tenant bind is blocked. */
  persistTenantIdentity?: boolean;
  /** TI-C3: explicit safe-unbound when context omitted (SO compat / allowed surfaces). */
  allowLegacyUnbound?: boolean;
};

function now() {
  return new Date().toISOString();
}

function taskKind(objective: string, type: WorkerType): string {
  return `${type}:${objective.slice(0, 40).toLowerCase().replace(/\s+/g, "_")}`;
}

export async function createAndAssignWorkerTask(
  input: CreateWorkerTaskInput,
): Promise<{
  task: WorkerTask | null;
  result?: WorkerResult;
  text: string;
  code?: string;
  /** Ephemeral handoff only — not written to durable worker store. */
  tenantHandoffContextId?: string;
}> {
  if (input.persistTenantIdentity) {
    const blocked = refuseDurableTenantPersist({
      surface: ".hermes/memory/workers/store.json",
      requiresMigrationOrBackfill: true,
    });
    return {
      task: null,
      text: `${blocked.code}: ${!blocked.ok ? blocked.detail : "refused"}`,
      code: blocked.code,
    };
  }
  // TI-C3: tenant authorization on create/assign
  {
    const { requireTenantAuthorization, issueTenantAuthzGrant } = await import(
      "@/lib/rick-tenant-isolation-worker-authz"
    );
    const { resolveTenancyMode } = await import(
      "@/lib/rick-tenant-isolation-enforcement"
    );
    const allowUnbound =
      input.allowLegacyUnbound === true ||
      (input.tenantContext == null &&
        resolveTenancyMode() === "SINGLE_OPERATOR");
    const auth = requireTenantAuthorization({
      context: input.tenantContext,
      surface: "worker_create_assign",
      allowLegacyUnbound: allowUnbound,
    });
    if (!auth.ok) {
      return {
        task: null,
        text: `TI_C3:${auth.code}:${auth.detail}`,
        code: auth.code,
      };
    }
    if (input.tenantContext) {
      issueTenantAuthzGrant({
        context: input.tenantContext,
        allowedTools: ["*"],
      });
    }
  }
  if (input.tenantContext !== undefined) {
    const req = requirePropagationContext(input.tenantContext);
    if (!req.ok) {
      return {
        task: null,
        text: `tenant_context:${req.code}`,
        code: req.code,
      };
    }
    const handoff = workerHandoffPropagation(input.tenantContext);
    if (!handoff.ok) {
      return {
        task: null,
        text: `tenant_context:${handoff.code}`,
        code: handoff.code,
      };
    }
    // Propagation only — no tool authority, no durable tenant field write.
  }
  if (input.idempotencyKey && (await wasProcessed(input.idempotencyKey))) {
    const existing = (await listTasks()).find(
      (t) => t.idempotencyKey === input.idempotencyKey,
    );
    if (existing) {
      const result = existing.resultId
        ? ((await getResult(existing.resultId)) ?? undefined)
        : undefined;
      return {
        task: existing,
        result,
        text: `Idempotent skip — ${existing.status} ${existing.acceptance ?? ""}`,
      };
    }
  }

  const pause = await getPauseState();
  if (pause.paused) {
    return {
      task: null,
      text: `WORKER_PAUSE: ${pause.reason ?? "assignments paused"}`,
      code: "WORKER_PAUSE",
    };
  }

  const workers = await listWorkers();
  const allTasks = await listTasks();
  const limits = input.limits ?? DEFAULT_CONCURRENCY;

  if (countTasksToday(allTasks) >= limits.dailyTaskCap) {
    return {
      task: null,
      text: "Daily worker task cap reached",
      code: "DAILY_CAP",
    };
  }

  if (input.parentTaskId) {
    const kids = countChildren(input.parentTaskId, allTasks);
    if (kids >= limits.maxChildTasksPerParent) {
      return {
        task: null,
        text: "maxChildTasksPerParent exceeded",
        code: "CHILD_CAP",
      };
    }
    const parent = await getTask(input.parentTaskId);
    if (parent && parent.depth + 1 > limits.maxWorkerTaskDepth) {
      return {
        task: null,
        text: "maxWorkerTaskDepth exceeded — workers cannot recurse unbounded",
        code: "MAX_DEPTH",
      };
    }
  }

  // Optional model router integration (advisory)
  let modelNote = "";
  try {
    const mr = await modelRoute({
      mode: "cloud",
      intentKind:
        input.forceType === "CODING" || input.workerType === "CODING"
          ? "code"
          : "general",
      taskHint: input.objective,
    });
    modelNote = `modelRoute=${mr.route?.modelId ?? "n/a"}`;
  } catch {
    modelNote = "modelRoute=unavailable";
  }

  const kind = taskKind(
    input.objective,
    input.forceType ?? input.workerType ?? "GENERAL",
  );
  const prefer = (await getRoutingPref(kind)) ?? undefined;

  let route = routeWorkerTask(
    workers,
    {
      objective: input.objective,
      preferredType: input.workerType,
      forceType: input.forceType,
      requiredCapabilities: input.requiredCapabilities,
    },
    { preferWorkerId: prefer },
  );

  if (input.assignToWorkerId) {
    const w = workers.find((x) => x.id === input.assignToWorkerId);
    if (!w) {
      return { task: null, text: "Worker not found", code: "NO_CAPABLE_WORKER" };
    }
    const forcedType =
      input.forceType ??
      input.workerType ??
      (route.ok ? route.workerType : w.type);
    if (w.type !== forcedType) {
      route = {
        ok: false,
        code: "CAPABILITY_MISMATCH",
        detail: `Manual assign ${w.type} ≠ required ${forcedType}`,
      };
    } else {
      route = assertWorkerCanRun(w, forcedType);
    }
  }

  if (!route.ok) {
    await emitWorkerEvent({
      kind: "NO_CAPABLE_WORKER",
      message: `${route.code}: ${route.detail}`,
      significance: "important",
    });
    return {
      task: null,
      text: `${route.code}: ${route.detail}`,
      code: route.code,
    };
  }

  const worker = route.worker;
  const depth = input.parentTaskId
    ? ((await getTask(input.parentTaskId))?.depth ?? 0) + 1
    : 0;

  const task: WorkerTask = {
    id: newWorkerId("wtask"),
    parentTaskId: input.parentTaskId,
    projectId: input.projectId,
    opportunityId: input.opportunityId,
    scoutRunId: input.scoutRunId,
    workerType: route.workerType,
    assignedWorkerId: worker.id,
    objective: input.objective,
    inputs: input.inputs ?? { refs: [] },
    constraints: input.constraints ?? [
      "No production deploy",
      "No autonomous publish",
      "No raw secrets",
    ],
    acceptanceCriteria: input.acceptanceCriteria ?? [
      "Structured WorkerResult returned",
      "Policy path respected",
    ],
    allowedTools: [...worker.allowedTools],
    timeoutMs: input.timeoutMs ?? worker.defaultTimeoutMs,
    status: "QUEUED",
    depth,
    retryCount: 0,
    maxRetries: 2,
    dependsOn: input.dependsOn ?? [],
    cost: emptyCost(),
    acceptance: "PENDING",
    createdAt: now(),
    updatedAt: now(),
    idempotencyKey: input.idempotencyKey,
    origin: input.origin ?? "rick_manager",
  };

  await saveTask(task);
  await emitWorkerEvent({
    kind: "WORKER_TASK_ASSIGNED",
    message: `Rick assigned ${worker.name} to: ${task.objective.slice(0, 80)} (${modelNote})`,
    workerId: worker.id,
    workerTaskId: task.id,
    significance: "notable",
  });

  if (input.idempotencyKey) await markProcessed(input.idempotencyKey);

  const handoffMeta = input.tenantContext
    ? { tenantHandoffContextId: input.tenantContext.contextId }
    : {};

  if (input.skipAutoStart) {
    return {
      task,
      text: `Queued ${task.id} → ${worker.id} (not started)`,
      ...handoffMeta,
    };
  }

  const ran = await runWorkerTask(task.id, {
    simulate: input.simulate,
    limits,
    tenantContext: input.tenantContext,
    allowLegacyUnbound: input.allowLegacyUnbound,
  });
  return { ...ran, ...handoffMeta };
}

export async function runWorkerTask(
  taskId: string,
  opts?: {
    simulate?: CreateWorkerTaskInput["simulate"];
    limits?: ConcurrencyLimits;
    tenantContext?: TrustedTenantSecurityContext;
    allowLegacyUnbound?: boolean;
  },
): Promise<{
  task: WorkerTask | null;
  result?: WorkerResult;
  text: string;
  code?: string;
}> {
  const task = await getTask(taskId);
  if (!task) return { task: null, text: "Task not found" };
  const workers = await listWorkers();
  const worker = workers.find((w) => w.id === task.assignedWorkerId);
  if (!worker) {
    return { task, text: "NO_CAPABLE_WORKER", code: "NO_CAPABLE_WORKER" };
  }

  // TI-C3: tenant auth + workerMayInvokeTool on production run path
  {
    const { requireTenantAuthorization } = await import(
      "@/lib/rick-tenant-isolation-worker-authz"
    );
    const { resolveTenancyMode } = await import(
      "@/lib/rick-tenant-isolation-enforcement"
    );
    const allowUnbound =
      opts?.allowLegacyUnbound === true ||
      (opts?.tenantContext == null &&
        resolveTenancyMode() === "SINGLE_OPERATOR");
    const auth = requireTenantAuthorization({
      context: opts?.tenantContext,
      surface: "worker_run",
      workerId: worker.id,
      allowLegacyUnbound: allowUnbound,
    });
    if (!auth.ok) {
      return {
        task,
        text: `TI_C3:${auth.code}:${auth.detail}`,
        code: auth.code,
      };
    }
    const scopeOk = await workerMayInvokeTool({
      worker,
      toolName: "worker.execute",
      tenantContext: opts?.tenantContext,
      allowLegacyUnbound: allowUnbound,
    });
    if (!scopeOk.allowed) {
      return {
        task,
        text: `TI_C3:WORKER_TOOL_DENIED:${scopeOk.reason}`,
        code: "WORKER_TOOL_DENIED",
      };
    }
  }

  const all = await listTasks();
  if (!dependenciesSatisfied(task, all)) {
    task.status = "WAITING";
    task.updatedAt = now();
    await saveTask(task);
    return { task, text: `Waiting on dependencies: ${task.dependsOn.join(",")}` };
  }

  const gate = canStartTask({
    task,
    worker,
    allTasks: all,
    limits: opts?.limits,
  });
  if (!gate.ok) {
    task.status = "QUEUED";
    task.updatedAt = now();
    await saveTask(task);
    return { task, text: `QUEUED — ${gate.reason}`, code: gate.reason };
  }

  task.status = "RUNNING";
  task.heartbeat = {
    startedAt: now(),
    lastActivityAt: now(),
    phase: "executing",
  };
  worker.status = "BUSY";
  await saveWorker(worker);
  await saveTask(task);
  await emitWorkerEvent({
    kind: "WORKER_TASK_STARTED",
    message: `${worker.name} started: ${task.objective.slice(0, 60)}`,
    workerId: worker.id,
    workerTaskId: task.id,
    significance: "notable",
  });

  const t0 = Date.now();
  let result: WorkerResult;

  try {
    // Timeout boundary
    const work = dispatchWorkerHandler({
      worker,
      task,
      simulate: opts?.simulate,
      tenantContext: opts?.tenantContext,
    });
    const timed = await Promise.race([
      work,
      new Promise<WorkerResult>((resolve) =>
        setTimeout(
          () =>
            resolve({
              id: newWorkerId("wres"),
              workerTaskId: task.id,
              workerId: worker.id,
              status: "FAILED",
              summary: "TIMEOUT",
              outputs: {},
              warnings: ["timeout"],
              confidence: "UNKNOWN",
              completedAt: now(),
            }),
          Math.min(task.timeoutMs, opts?.simulate === "timeout" ? 1 : task.timeoutMs),
        ),
      ),
    ]);
    result = timed;

    if (opts?.simulate === "stall" || result.summary === "WORKER_STALLED") {
      task.status = "STALLED";
      task.failureType = "STALLED";
      await emitWorkerEvent({
        kind: "WORKER_STALLED",
        message: `Worker stalled on ${task.id}`,
        workerId: worker.id,
        workerTaskId: task.id,
        significance: "important",
      });
      await recordReliabilityEvent({
        workerId: worker.id,
        workerType: task.workerType,
        taskKind: taskKind(task.objective, task.workerType),
        outcome: "timeout",
      });
    } else if (result.summary === "TIMEOUT" || opts?.simulate === "timeout") {
      task.status = "TIMEOUT";
      task.failureType = "TIMEOUT";
      await recordReliabilityEvent({
        workerId: worker.id,
        workerType: task.workerType,
        taskKind: taskKind(task.objective, task.workerType),
        outcome: "timeout",
      });
      await emitWorkerEvent({
        kind: "WORKER_TASK_FAILED",
        message: `TIMEOUT ${task.id}`,
        workerId: worker.id,
        workerTaskId: task.id,
        significance: "important",
      });
    } else if (result.status === "FAILED" || result.status === "BLOCKED") {
      task.status = "FAILED";
      task.failureType =
        result.status === "BLOCKED" ? "POLICY_BLOCK" : "WORKER_FAILURE";
      await recordReliabilityEvent({
        workerId: worker.id,
        workerType: task.workerType,
        taskKind: taskKind(task.objective, task.workerType),
        outcome: "failure",
      });
      await emitWorkerEvent({
        kind: "WORKER_TASK_FAILED",
        message: `${task.workerType} failed: ${result.summary}`,
        workerId: worker.id,
        workerTaskId: task.id,
        significance: "important",
      });
    } else {
      task.status = "COMPLETED";
      await recordReliabilityEvent({
        workerId: worker.id,
        workerType: task.workerType,
        taskKind: taskKind(task.objective, task.workerType),
        outcome: "success",
      });
      await emitWorkerEvent({
        kind: "WORKER_TASK_COMPLETED",
        message: `${worker.name} completed: ${result.summary.slice(0, 80)}`,
        workerId: worker.id,
        workerTaskId: task.id,
        significance: "notable",
      });

      // Coding → suggest verification (independent)
      if (
        task.workerType === "CODING" &&
        result.verificationSuggested?.length
      ) {
        task.acceptance = "NEEDS_VERIFICATION";
        await emitWorkerEvent({
          kind: "WORKER_RESULT_VERIFICATION_REQUIRED",
          message: `Coding result ${task.id} requires Verification Worker`,
          workerId: worker.id,
          workerTaskId: task.id,
          significance: "important",
        });
      } else {
        task.acceptance = "PENDING";
      }
    }
  } catch (e) {
    result = {
      id: newWorkerId("wres"),
      workerTaskId: task.id,
      workerId: worker.id,
      status: "FAILED",
      summary: e instanceof Error ? e.message : String(e),
      outputs: {},
      warnings: [],
      confidence: "UNKNOWN",
      completedAt: now(),
    };
    task.status = "FAILED";
    task.failureType = "ENVIRONMENT_FAILURE";
  }

  result.idempotencyKey = task.idempotencyKey
    ? `result:${task.idempotencyKey}`
    : undefined;
  // Idempotent result save
  if (result.idempotencyKey && (await wasProcessed(result.idempotencyKey))) {
    const prior = (await listTasks()).find((t) => t.id === task.id);
    return {
      task: prior ?? null,
      text: "Idempotent result replay — no duplicate",
    };
  }

  await saveResult(result);
  if (result.idempotencyKey) await markProcessed(result.idempotencyKey);

  task.resultId = result.id;
  task.cost = {
    runtimeMs: Date.now() - t0,
    apiCalls: task.workerType === "RESEARCH" ? 0 : 0,
    braveRequests: 0,
    notes: [
      "Measurable runtime only — no invented dollar cost",
      `runtimeMs=${Date.now() - t0}`,
    ],
  };
  task.heartbeat = {
    ...task.heartbeat,
    lastActivityAt: now(),
    phase: "done",
  };
  task.updatedAt = now();
  await saveTask(task);

  worker.status = "AVAILABLE";
  await saveWorker(worker);

  return {
    task,
    result,
    text: formatWorkerTaskReport(task, result),
  };
}

export async function acceptWorkerResult(opts: {
  taskId: string;
  decision: RickAcceptance;
  reason?: string;
}): Promise<{ task: WorkerTask; text: string }> {
  const task = await getTask(opts.taskId);
  if (!task) throw new Error("task not found");
  task.acceptance = opts.decision;
  task.updatedAt = now();

  if (opts.decision === "ACCEPTED") {
    await emitWorkerEvent({
      kind: "WORKER_RESULT_ACCEPTED",
      message: `Rick accepted ${task.id}: ${opts.reason ?? "ok"}`,
      workerId: task.assignedWorkerId,
      workerTaskId: task.id,
      significance: "important",
    });
  } else if (opts.decision === "REJECTED") {
    task.status = "REJECTED";
    await emitWorkerEvent({
      kind: "WORKER_TASK_REJECTED",
      message: `Rick rejected ${task.id}: ${opts.reason ?? ""}`,
      workerId: task.assignedWorkerId,
      workerTaskId: task.id,
      significance: "important",
    });
    if (task.workerType === "VERIFICATION" || opts.reason?.includes("verification")) {
      await recordReliabilityEvent({
        workerId: task.assignedWorkerId ?? "unknown",
        workerType: task.workerType,
        taskKind: taskKind(task.objective, task.workerType),
        outcome: "verificationReject",
      });
      // Feedback — technical, not market
      try {
        const exp = await captureExpectationFromValidation({
          opportunityId: task.opportunityId ?? `worker_${task.id}`,
          opportunityTitle: `Worker verification: ${task.objective.slice(0, 40)}`,
          metricName: "worker_verification_pass",
          successThreshold: 1,
          qualitativeExpectation: "Verification worker PASS",
          rationale: "Independent verification expected",
          confidence: "MEDIUM",
        });
        await new Promise((r) => setTimeout(r, 5));
        const ingested = await ingestOutcome({
          expectationId: exp.id,
          opportunityId: task.opportunityId ?? `worker_${task.id}`,
          metricName: "worker_verification_pass",
          actualValue: 0,
          qualitativeResult: `REJECTED: ${opts.reason ?? "verification failed"}`,
          source: "MANUAL_INPUT",
        });
        await processFeedback({
          expectationId: exp.id,
          outcomeId: ingested.outcome.id,
          opportunityTitle: task.opportunityId ?? `worker_${task.id}`,
        });
      } catch {
        /* feedback optional */
      }
    }
  }

  await saveTask(task);
  return { task, text: `acceptance=${opts.decision} task=${task.id}` };
}

/** Bounded retry with recorded reason — no blind identical resubmit. */
export async function retryWorkerTask(opts: {
  taskId: string;
  reason: string;
  simulate?: CreateWorkerTaskInput["simulate"];
}): Promise<{ task: WorkerTask | null; result?: WorkerResult; text: string }> {
  const task = await getTask(opts.taskId);
  if (!task) return { task: null, text: "not found" };
  if (!opts.reason.trim()) {
    return { task, text: "NO_BLIND_RETRY — reason required" };
  }
  if (task.retryCount >= task.maxRetries) {
    return { task, text: "Retry limit reached" };
  }
  task.retryCount += 1;
  task.retryReason = opts.reason;
  task.status = "QUEUED";
  task.acceptance = "PENDING";
  task.updatedAt = now();
  await saveTask(task);
  return runWorkerTask(task.id, { simulate: opts.simulate });
}

export async function reassignWorkerTask(opts: {
  taskId: string;
  toWorkerId: string;
  reason: string;
}): Promise<{ task: WorkerTask | null; text: string; code?: string }> {
  const task = await getTask(opts.taskId);
  if (!task) return { task: null, text: "not found" };
  const workers = await listWorkers();
  const next = workers.find((w) => w.id === opts.toWorkerId);
  if (!next) return { task, text: "NO_CAPABLE_WORKER", code: "NO_CAPABLE_WORKER" };
  const check = assertWorkerCanRun(next, task.workerType);
  if (!check.ok) {
    return { task, text: `${check.code}: ${check.detail}`, code: check.code };
  }
  const prev = task.assignedWorkerId;
  task.assignedWorkerId = next.id;
  task.retryReason = opts.reason;
  task.status = "QUEUED";
  task.updatedAt = now();
  await saveTask(task);
  await emitWorkerEvent({
    kind: "WORKER_REASSIGNED",
    message: `Reassigned ${task.id} ${prev} → ${next.id}: ${opts.reason}`,
    workerId: next.id,
    workerTaskId: task.id,
    significance: "notable",
  });
  // Prefer this worker for future similar tasks if evidence of prior failures
  await setRoutingPref(taskKind(task.objective, task.workerType), next.id);
  return runWorkerTask(task.id);
}

/**
 * Coding → Verification independent chain.
 */
export async function runCodingThenVerify(opts: {
  objective: string;
  projectId?: string;
  verifyFixture?: string;
  codingFixture?: string;
  idempotencyKey?: string;
}): Promise<{
  coding: WorkerTask;
  verification: WorkerTask | null;
  parentAccepted: boolean;
  text: string;
}> {
  const coding = await createAndAssignWorkerTask({
    objective: `implement ${opts.objective}`,
    forceType: "CODING",
    projectId: opts.projectId,
    inputs: { refs: [], fixture: opts.codingFixture },
    acceptanceCriteria: ["feature file created", "targeted tests pass"],
    idempotencyKey: opts.idempotencyKey
      ? `${opts.idempotencyKey}:coding`
      : undefined,
    origin: "software_factory",
  });
  if (!coding.task || coding.task.status !== "COMPLETED") {
    return {
      coding: coding.task!,
      verification: null,
      parentAccepted: false,
      text: "Coding failed — parent not accepted",
    };
  }

  // Do NOT auto-accept coding
  await acceptWorkerResult({
    taskId: coding.task.id,
    decision: "NEEDS_VERIFICATION",
    reason: "Independent verification required",
  });

  const verification = await createAndAssignWorkerTask({
    objective: `verify ${opts.objective} signup workflow`,
    forceType: "VERIFICATION",
    parentTaskId: coding.task.id,
    projectId: opts.projectId,
    inputs: {
      refs: coding.result?.outputs.fileRefs ?? [],
      fixture: opts.verifyFixture,
      contextSummary: "Verifier does not receive coding internal history",
    },
    acceptanceCriteria: ["SOFTWARE_VERIFIED_LOCAL or WITH_WARNINGS"],
    idempotencyKey: opts.idempotencyKey
      ? `${opts.idempotencyKey}:verify`
      : undefined,
    origin: "software_factory",
  });

  let parentAccepted = false;
  if (
    verification.task?.status === "COMPLETED" &&
    verification.result?.status === "SUCCESS"
  ) {
    await acceptWorkerResult({
      taskId: verification.task.id,
      decision: "ACCEPTED",
      reason: "Verification PASS",
    });
    await acceptWorkerResult({
      taskId: coding.task.id,
      decision: "ACCEPTED",
      reason: "Independent verification PASS",
    });
    parentAccepted = true;
  } else if (verification.task) {
    await acceptWorkerResult({
      taskId: verification.task.id,
      decision: "REJECTED",
      reason: "verification failed",
    });
    await acceptWorkerResult({
      taskId: coding.task.id,
      decision: "NEEDS_REPAIR",
      reason: "Verification rejected coding output",
    });
    parentAccepted = false;
  }

  return {
    coding: coding.task,
    verification: verification.task,
    parentAccepted,
    text: [
      coding.text,
      verification.text,
      `parentAccepted=${parentAccepted}`,
    ].join("\n---\n"),
  };
}

export async function scoutDelegateBounded(opts: {
  scoutRunId: string;
  researchObjective: string;
  analyzeRefs: string[];
}): Promise<{ tasks: WorkerTask[]; text: string }> {
  // Budget: at most 1 research + 1 analyst per scout call
  const research = await createAndAssignWorkerTask({
    objective: opts.researchObjective,
    forceType: "RESEARCH",
    scoutRunId: opts.scoutRunId,
    origin: "scout",
    idempotencyKey: `scout:${opts.scoutRunId}:research`,
  });
  const analyst = await createAndAssignWorkerTask({
    objective: "compare opportunity candidates from scout",
    forceType: "ANALYSIS",
    scoutRunId: opts.scoutRunId,
    inputs: { refs: opts.analyzeRefs.slice(0, 5) },
    origin: "scout",
    idempotencyKey: `scout:${opts.scoutRunId}:analyst`,
  });
  const tasks = [research.task, analyst.task].filter(Boolean) as WorkerTask[];
  return {
    tasks,
    text: `Scout delegated ${tasks.length} bounded worker tasks (cap 2)`,
  };
}

export async function pauseWorkerAssignments(reason: string) {
  const s = await setPauseState(true, reason);
  await emitWorkerEvent({
    kind: "WORKER_PAUSE",
    message: reason,
    significance: "important",
  });
  return s;
}

export async function resumeWorkerAssignments() {
  const s = await setPauseState(false);
  await emitWorkerEvent({
    kind: "WORKER_RESUME",
    message: "Worker assignments resumed",
    significance: "notable",
  });
  return s;
}

export function formatWorkerTaskReport(
  task: WorkerTask,
  result?: WorkerResult,
): string {
  return [
    `## Worker Task ${task.id}`,
    `type=${task.workerType} worker=${task.assignedWorkerId}`,
    `status=${task.status} acceptance=${task.acceptance}`,
    `objective=${task.objective}`,
    result ? `result=${result.status}: ${result.summary}` : "",
    result ? `confidence=${result.confidence}` : "",
    `cost.runtimeMs=${task.cost.runtimeMs}`,
    `TECHNICALLY_DELEGATED=true MARKET_VALIDATED=false`,
    "",
    "REAL MONEY ACTIONS: DISABLED",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "PRODUCTION DEPLOYMENT: DISABLED",
    "EXTERNAL ACCOUNT AUTOMATION: DISABLED",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function getConcurrencySnapshot() {
  return snapshotConcurrency(await listTasks());
}

export { workerMayInvokeTool, listReliability };
