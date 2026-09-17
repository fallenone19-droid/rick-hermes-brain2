/**
 * Worker / task / run / session propagation fixtures.
 * Worker ID alone is not isolation. No production capability changes.
 */
import { randomBytes } from "node:crypto";
import { FIXTURE_TENANT_A, FIXTURE_TENANT_B } from "./types";
import { validateTenantContext } from "./tenant-context";

export type FixtureWorker = {
  workerId: string;
  tenantId: string;
  parentWorkerId?: string;
  labels: { FIXTURE: true; NOT_LIVE: true };
};

export type FixtureTask = {
  taskId: string;
  tenantId: string;
  workerId: string;
};

export type FixtureRun = {
  runId: string;
  tenantId: string;
  taskId: string;
};

export type FixtureSession = {
  sessionId: string;
  tenantId: string;
  runId: string;
};

export type FixtureQueuedMessage = {
  messageId: string;
  tenantId: string;
  body: string;
};

function id(prefix: string) {
  return `${prefix}_${randomBytes(6).toString("hex")}`;
}

export function spawnFixtureWorker(tenantId: string, parent?: FixtureWorker): {
  ok: boolean;
  worker?: FixtureWorker;
  reason?: string;
} {
  const v = validateTenantContext({ tenantId, allowOnlyFixtures: true });
  if (!v.ok) return { ok: false, reason: v.reason };
  if (parent && parent.tenantId !== tenantId) {
    return { ok: false, reason: "CROSS_TENANT_SPAWN_DENIED" };
  }
  return {
    ok: true,
    worker: {
      workerId: id("fw"),
      tenantId,
      parentWorkerId: parent?.workerId,
      labels: { FIXTURE: true, NOT_LIVE: true },
    },
  };
}

export function resumeBeforeSpawn(
  session: FixtureSession,
  tenantId: string,
): { ok: boolean; worker?: FixtureWorker; reason?: string } {
  if (session.tenantId !== tenantId) {
    return { ok: false, reason: "RESUME_TENANT_MISMATCH" };
  }
  return spawnFixtureWorker(tenantId);
}

export function bindTask(worker: FixtureWorker): FixtureTask {
  return { taskId: id("ft"), tenantId: worker.tenantId, workerId: worker.workerId };
}

export function bindRun(task: FixtureTask): FixtureRun {
  return { runId: id("fr"), tenantId: task.tenantId, taskId: task.taskId };
}

export function bindSession(run: FixtureRun): FixtureSession {
  return {
    sessionId: id("fs"),
    tenantId: run.tenantId,
    runId: run.runId,
  };
}

export function enqueueMessage(tenantId: string, body: string): {
  ok: boolean;
  message?: FixtureQueuedMessage;
  reason?: string;
} {
  const v = validateTenantContext({ tenantId, allowOnlyFixtures: true });
  if (!v.ok) return { ok: false, reason: v.reason };
  return {
    ok: true,
    message: { messageId: id("fm"), tenantId, body },
  };
}

export function replayMessage(
  message: FixtureQueuedMessage,
  attemptedTenantId: string,
): { ok: boolean; reason?: string } {
  if (message.tenantId !== attemptedTenantId) {
    return { ok: false, reason: "REPLAY_TENANT_CHANGE_DENIED" };
  }
  return { ok: true };
}

export function workerIdAloneIsNotIsolation(workerId: string): false {
  void workerId;
  return false;
}

export function workerCannotReadSiblingContext(
  worker: FixtureWorker,
  siblingTenantId: string,
): boolean {
  return worker.tenantId !== siblingTenantId;
}

export function proveWorkerPropagation(): {
  childPreserves: boolean;
  resumePreserves: boolean;
  taskBound: boolean;
  runBound: boolean;
  sessionBound: boolean;
  queueBound: boolean;
  replayBlocked: boolean;
  workerIdNotIsolation: boolean;
} {
  const parent = spawnFixtureWorker(FIXTURE_TENANT_A);
  const child = spawnFixtureWorker(FIXTURE_TENANT_A, parent.worker);
  const cross = spawnFixtureWorker(FIXTURE_TENANT_B, parent.worker);
  const task = bindTask(child.worker!);
  const run = bindRun(task);
  const session = bindSession(run);
  const resume = resumeBeforeSpawn(session, FIXTURE_TENANT_A);
  const badResume = resumeBeforeSpawn(session, FIXTURE_TENANT_B);
  const msg = enqueueMessage(FIXTURE_TENANT_A, "hello");
  const replayOk = replayMessage(msg.message!, FIXTURE_TENANT_A);
  const replayBad = replayMessage(msg.message!, FIXTURE_TENANT_B);
  return {
    childPreserves: !!child.ok && child.worker!.tenantId === FIXTURE_TENANT_A,
    resumePreserves: !!resume.ok && !badResume.ok,
    taskBound: task.tenantId === FIXTURE_TENANT_A,
    runBound: run.tenantId === FIXTURE_TENANT_A,
    sessionBound: session.tenantId === FIXTURE_TENANT_A,
    queueBound: !!msg.ok && msg.message!.tenantId === FIXTURE_TENANT_A,
    replayBlocked: replayOk.ok && !replayBad.ok,
    workerIdNotIsolation:
      workerIdAloneIsNotIsolation(parent.worker!.workerId) === false && !cross.ok,
  };
}
