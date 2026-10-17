import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import type { WorkerJob, WorkerJobState } from "./types";

import { resolveWorkerJobsDir } from "./hermes-fac-paths";

/** Hard wall for one attempt (Reliability plan Fix 1). The doctor enforces it from outside the job. */
export const WORKER_JOB_MAX_MINUTES = 120;

function jobsDir(): string {
  return resolveWorkerJobsDir();
}

export function mintWorkerJobId(seed: string): string {
  const h = createHash("sha256")
    .update(`${seed}|${randomBytes(4).toString("hex")}`)
    .digest("hex")
    .slice(0, 12);
  return `wj_${h}`;
}

function jobPath(id: string): string {
  return path.join(jobsDir(), `${id}.json`);
}

export async function createWorkerJob(opts: {
  task_id: string;
  roadmap_item: string;
  worker_adapter: string;
  worker_provider: string;
  idempotency_key: string;
  input_hash?: string | null;
  task_bind?: string | null;
  attempt?: number;
  result_metadata?: Record<string, unknown> | null;
}): Promise<WorkerJob> {
  await fs.mkdir(jobsDir(), { recursive: true });
  const existing = await findByIdempotency(opts.idempotency_key);
  if (existing) return existing;
  const now = new Date().toISOString();
  const job: WorkerJob = {
    schemaVersion: 1,
    kind: "worker_job_v1",
    worker_job_id: mintWorkerJobId(opts.task_id),
    task_id: opts.task_id,
    roadmap_item: opts.roadmap_item,
    worker_adapter: opts.worker_adapter,
    worker_provider: opts.worker_provider,
    worker_agent_id: null,
    provider_run_id: null,
    requested_at: now,
    started_at: null,
    finished_at: null,
    state: "QUEUED",
    attempt: opts.attempt ?? 1,
    input_hash: opts.input_hash ?? null,
    task_bind: opts.task_bind ?? null,
    result_metadata: opts.result_metadata ?? null,
    failure_metadata: null,
    created_at: now,
    updated_at: now,
    idempotency_key: opts.idempotency_key,
    deadline_at: new Date(Date.parse(now) + WORKER_JOB_MAX_MINUTES * 60_000).toISOString(),
    last_progress_at: null,
  };
  await writeAtomicJson(jobPath(job.worker_job_id), job);
  return job;
}

export async function loadWorkerJob(id: string): Promise<WorkerJob | null> {
  try {
    const raw = await fs.readFile(jobPath(id), "utf8");
    return JSON.parse(raw) as WorkerJob;
  } catch {
    return null;
  }
}

export async function saveWorkerJob(job: WorkerJob): Promise<WorkerJob> {
  job.updated_at = new Date().toISOString();
  await fs.mkdir(jobsDir(), { recursive: true });
  await writeAtomicJson(jobPath(job.worker_job_id), job);
  return job;
}

export async function updateWorkerJob(
  id: string,
  patch: Partial<WorkerJob>,
): Promise<WorkerJob> {
  const cur = await loadWorkerJob(id);
  if (!cur) throw new Error(`WORKER_JOB_NOT_FOUND:${id}`);
  const next = { ...cur, ...patch, worker_job_id: cur.worker_job_id };
  // The model chosen at launch must survive the end of the job: the finishing patches replace result_metadata, and the
  // ledger used to lose which model did the work (so a usage report could not say).
  if (patch.result_metadata !== undefined && cur.result_metadata?.cursor_model) {
    next.result_metadata = {
      cursor_model: cur.result_metadata.cursor_model,
      cursor_model_reason: cur.result_metadata.cursor_model_reason,
      cursor_job_type: cur.result_metadata.cursor_job_type,
      cursor_est_cost_usd: cur.result_metadata.cursor_est_cost_usd,
      ...(patch.result_metadata || {}),
    };
  }
  if (
    patch.state &&
    ["SUCCEEDED", "FAILED_RETRYABLE", "FAILED_TERMINAL", "CANCELLED"].includes(
      patch.state,
    )
  ) {
    next.finished_at = patch.finished_at || new Date().toISOString();
  }
  return saveWorkerJob(next);
}

export async function findByIdempotency(key: string): Promise<WorkerJob | null> {
  const all = await listWorkerJobs();
  return all.find((j) => j.idempotency_key === key) || null;
}

export async function listWorkerJobs(): Promise<WorkerJob[]> {
  let names: string[] = [];
  try {
    names = (await fs.readdir(jobsDir())).filter(
      (n) => n.startsWith("wj_") && n.endsWith(".json"),
    );
  } catch {
    return [];
  }
  const out: WorkerJob[] = [];
  for (const n of names) {
    try {
      const raw = await fs.readFile(path.join(jobsDir(), n), "utf8");
      out.push(JSON.parse(raw) as WorkerJob);
    } catch {
      /* skip */
    }
  }
  out.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return out;
}

export async function listActiveWorkerJobs(): Promise<WorkerJob[]> {
  const active: WorkerJobState[] = [
    "QUEUED",
    "LAUNCHING",
    "RUNNING",
    "UNKNOWN_RECONCILE_REQUIRED",
  ];
  return (await listWorkerJobs()).filter((j) => active.includes(j.state));
}
