/**
 * A landed pull request closes the worker job that produced it.
 * Match the consumed gate by pull request number, branch, or task id.
 * The post-land hook is not the only path.
 */
import type { ObserveResult, WorkerJob } from "./types";
import fs from "node:fs/promises";
import path from "node:path";
import { resolveHermesHome } from "./hermes-fac-paths";
import { listWorkerJobs } from "./worker-job-store";
import { ingestWorkerObservation } from "./result-ingest";

const ACTIVE = new Set(["QUEUED", "LAUNCHING", "RUNNING", "UNKNOWN_RECONCILE_REQUIRED"]);

export type LandedGateRef = {
  status?: string | null;
  gate_type?: string | null;
  pr_number?: number | null;
  branch?: string | null;
  roadmap_item?: string | null;
  task_id?: string | null;
  gate_id?: string | null;
};

function consumedMerge(gate: LandedGateRef): boolean {
  if (String(gate.status || "") !== "CONSUMED") return false;
  if (gate.gate_type && gate.gate_type !== "PR_MERGE") return false;
  return true;
}

function recordedPr(job: WorkerJob): number | null {
  const raw = job.result_metadata?.pr_number;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function recordedBranch(job: WorkerJob): string {
  const raw = job.result_metadata?.branch;
  return typeof raw === "string" ? raw : "";
}

export function matchLandedGate(job: WorkerJob, gates: LandedGateRef[]): LandedGateRef | null {
  if (!ACTIVE.has(job.state)) return null;
  const consumed = gates.filter(consumedMerge);
  const jobPr = recordedPr(job);
  const jobBranch = recordedBranch(job);
  for (const gate of consumed) {
    if (jobPr != null && gate.pr_number != null && jobPr === Number(gate.pr_number)) return gate;
    if (jobBranch && gate.branch && jobBranch === gate.branch) return gate;
  }
  for (const gate of consumed) {
    if (gate.task_id && gate.task_id === job.task_id) return gate;
  }
  for (const gate of consumed) {
    if (!gate.task_id && gate.roadmap_item && gate.roadmap_item === job.roadmap_item) return gate;
  }
  return null;
}

export function landedObserve(job: WorkerJob, gate: LandedGateRef): ObserveResult {
  return {
    ok: true,
    worker_agent_id: job.worker_agent_id,
    provider_run_id: job.provider_run_id,
    provider_status: "SUCCEEDED",
    terminal: true,
    succeeded: true,
    error_type: null,
    error_message: null,
    metadata: {
      source: "landed_gate",
      pr_number: gate.pr_number ?? null,
      branch: gate.branch ?? null,
      gate_id: gate.gate_id ?? null,
    },
  };
}

export async function loadHumanGates(env: NodeJS.ProcessEnv = process.env): Promise<LandedGateRef[]> {
  const home = resolveHermesHome();
  const dir =
    env.RICK_DISCORD_HUMAN_GATE_DIR ||
    (home ? path.join(home, "rick-discord-human-gates") : "");
  if (!dir) return [];
  let names: string[] = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const gates: LandedGateRef[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    try {
      gates.push(JSON.parse(await fs.readFile(path.join(dir, name), "utf8")) as LandedGateRef);
    } catch {
      /* skip */
    }
  }
  return gates;
}

export async function closeJobsForLandedGates(gates?: LandedGateRef[]): Promise<string[]> {
  const rows = gates || (await loadHumanGates());
  const closed: string[] = [];
  for (const job of await listWorkerJobs()) {
    const gate = matchLandedGate(job, rows);
    if (!gate) continue;
    const result = await ingestWorkerObservation({
      worker_job_id: job.worker_job_id,
      observe: landedObserve(job, gate),
    });
    if (result.ok) closed.push(job.worker_job_id);
  }
  return closed;
}
