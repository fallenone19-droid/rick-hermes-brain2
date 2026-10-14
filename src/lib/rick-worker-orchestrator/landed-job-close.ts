/**
 * A landed pull request closes the worker job that produced it.
 * Match only the pull request number or branch the Cursor API recorded
 * on that job. A shared task id or roadmap name is not a match.
 */
import type { ObserveResult, WorkerJob } from "./types";
import fs from "node:fs/promises";
import path from "node:path";
import { resolveHermesHome } from "./hermes-fac-paths";
import { listWorkerJobs } from "./worker-job-store";
import { ingestWorkerObservation } from "./result-ingest";
import { recordCleanLand } from "./income-manager-launcher";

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
  if (job.result_metadata?.source !== "cursor_api") return null;
  const jobPr = recordedPr(job);
  const jobBranch = recordedBranch(job);
  if (jobPr == null && !jobBranch) return null;
  const consumed = gates.filter(consumedMerge);
  for (const gate of consumed) {
    if (jobPr != null && gate.pr_number != null && jobPr === Number(gate.pr_number)) return gate;
    if (jobBranch && gate.branch && jobBranch === gate.branch) return gate;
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
  if (closed.length > 0) {
    await recordCleanLand();
  }
  return closed;
}
