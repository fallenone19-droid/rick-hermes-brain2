/**
 * Bounded temporary worker model — Slice A.
 * Reuses collaboration resume-before-spawn; does not create a parallel worker system.
 */
import { createHash } from "node:crypto";
import type { PermanentSpecialistId } from "./roster";
import { getSpecialist } from "./roster";
import { clampAuthority, type AuthorityClass } from "./authority";
import {
  DUPLICATE_WORKER_ALLOWED,
  RESUME_BEFORE_SPAWN,
  WORKER_AUTHORITY_CAN_EXCEED_PARENT,
  WORKER_AUTHORITY_CAN_EXCEED_RICK,
} from "./walls";

export type BoundedWorker = {
  workerId: string;
  parentAgentId: string;
  parentSpecialist: PermanentSpecialistId;
  taskKey: string;
  task: string;
  status: "IDLE" | "RUNNING" | "COMPLETED" | "FAILED";
  tenantId: string | null;
  contextRef: string | null;
  authority: AuthorityClass;
  receiptId: string | null;
  createdAt: string;
};

export type WorkerRegistryState = {
  workers: BoundedWorker[];
  duplicatesAvoided: number;
  resumes: number;
  spawns: number;
};

export function emptyWorkerRegistry(): WorkerRegistryState {
  return { workers: [], duplicatesAvoided: 0, resumes: 0, spawns: 0 };
}

function taskKey(parent: PermanentSpecialistId, task: string): string {
  return createHash("sha256")
    .update([parent, task].join("|"))
    .digest("hex")
    .slice(0, 20);
}

/**
 * Resume matching running/idle worker before spawning a new one.
 */
export function resumeOrSpawnWorker(opts: {
  state: WorkerRegistryState;
  parent: PermanentSpecialistId;
  task: string;
  tenantId?: string | null;
  contextRef?: string | null;
  parentAuthority?: AuthorityClass;
  now?: string;
}): {
  ok: boolean;
  reason: string;
  state: WorkerRegistryState;
  worker: BoundedWorker | null;
  resumed: boolean;
} {
  if (!RESUME_BEFORE_SPAWN) throw new Error("RESUME_BEFORE_SPAWN must be YES");
  if (DUPLICATE_WORKER_ALLOWED) {
    throw new Error("DUPLICATE_WORKER_ALLOWED must be NO");
  }
  if (WORKER_AUTHORITY_CAN_EXCEED_PARENT || WORKER_AUTHORITY_CAN_EXCEED_RICK) {
    throw new Error("worker authority walls violated");
  }

  const def = getSpecialist(opts.parent);
  const key = taskKey(opts.parent, opts.task);
  const existing = opts.state.workers.find(
    (w) =>
      w.taskKey === key &&
      w.parentSpecialist === opts.parent &&
      (w.status === "RUNNING" || w.status === "IDLE"),
  );
  if (existing) {
    return {
      ok: true,
      reason: "resumed_existing",
      resumed: true,
      worker: existing,
      state: {
        ...opts.state,
        resumes: opts.state.resumes + 1,
        duplicatesAvoided: opts.state.duplicatesAvoided + 1,
      },
    };
  }

  const activeForParent = opts.state.workers.filter(
    (w) =>
      w.parentSpecialist === opts.parent &&
      (w.status === "RUNNING" || w.status === "IDLE"),
  ).length;
  if (activeForParent >= def.WORKER_LIMITS.maxConcurrent) {
    return {
      ok: false,
      reason: "worker_limit",
      resumed: false,
      worker: null,
      state: opts.state,
    };
  }

  const parentAuth = opts.parentAuthority ?? "NONE";
  const clamped = clampAuthority({
    parentTier: "PERMANENT_AGENT",
    childTier: "WORKER",
    requested: parentAuth,
    parentGranted: parentAuth,
  });
  const now = opts.now || new Date().toISOString();
  const worker: BoundedWorker = {
    workerId: `wkr_${key}`,
    parentAgentId: def.DURABLE_AGENT_ID,
    parentSpecialist: opts.parent,
    taskKey: key,
    task: opts.task,
    status: "RUNNING",
    tenantId: opts.tenantId ?? null,
    contextRef: opts.contextRef ?? null,
    authority: clamped.effective,
    receiptId: null,
    createdAt: now,
  };
  return {
    ok: true,
    reason: "spawned",
    resumed: false,
    worker,
    state: {
      ...opts.state,
      workers: [...opts.state.workers, worker],
      spawns: opts.state.spawns + 1,
    },
  };
}

export function completeWorkerWithReceipt(opts: {
  state: WorkerRegistryState;
  workerId: string;
  verified: boolean;
}): {
  ok: boolean;
  reason: string;
  state: WorkerRegistryState;
  receiptId: string | null;
} {
  const w = opts.state.workers.find((x) => x.workerId === opts.workerId);
  if (!w) return { ok: false, reason: "not_found", state: opts.state, receiptId: null };
  const receiptId = `wrc_${createHash("sha256")
    .update([w.workerId, w.task, String(opts.verified)].join("|"))
    .digest("hex")
    .slice(0, 16)}`;
  const updated: BoundedWorker = {
    ...w,
    status: "COMPLETED",
    receiptId,
  };
  return {
    ok: true,
    reason: opts.verified ? "verified_complete" : "attempted_with_receipt",
    receiptId,
    state: {
      ...opts.state,
      workers: opts.state.workers.map((x) =>
        x.workerId === updated.workerId ? updated : x,
      ),
    },
  };
}
