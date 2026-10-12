/**
 * Durable coding-worker run log + Rick-side run counter for /workers UI.
 * Machine evidence under Hermes or .hermes/development — not human handoffs.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { resolveHermesHome, useHermesFacState } from "./hermes-fac-paths";
import type { FallbackReason } from "./provider-chain";
import { rickRepoRoot } from "../rick-repo-root";

export const WORKER_RUN_LOG_SCHEMA = "worker_run_log_v1" as const;

export type WorkerRunLogEntry = {
  schemaVersion: 1;
  kind: typeof WORKER_RUN_LOG_SCHEMA;
  run_log_id: string;
  run_number: number;
  task_id: string;
  roadmap_item: string | null;
  worker_job_id: string | null;
  provider: string;
  adapter_id: string;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  outcome:
    | "LAUNCHED"
    | "SUCCEEDED"
    | "FAILED"
    | "FALLBACK"
    | "ESCALATED"
    | "LAUNCH_FAILED";
  fallback_reason: FallbackReason | null;
  error_type: string | null;
  summary: string;
  created_at: string;
};

export type WorkerRunCounter = {
  schemaVersion: 1;
  kind: "worker_run_counter_v1";
  total_runs: number;
  updated_at: string;
};

function resolveRunLogDir(): string {
  if (process.env.RICK_WORKER_RUN_LOG_DIR) {
    return path.resolve(process.env.RICK_WORKER_RUN_LOG_DIR);
  }
  if (useHermesFacState()) {
    const home = resolveHermesHome();
    if (home) return path.join(home, "rick-worker-run-log");
  }
  return path.join(rickRepoRoot(), ".hermes", "development", "worker-run-log");
}

function counterPath(): string {
  return path.join(resolveRunLogDir(), "RUN_COUNTER.json");
}

async function loadCounter(): Promise<WorkerRunCounter> {
  try {
    const raw = await fs.readFile(counterPath(), "utf8");
    const j = JSON.parse(raw.replace(/^\uFEFF/, "")) as WorkerRunCounter;
    if (j.kind === "worker_run_counter_v1" && typeof j.total_runs === "number") {
      return j;
    }
  } catch {
    /* create */
  }
  return {
    schemaVersion: 1,
    kind: "worker_run_counter_v1",
    total_runs: 0,
    updated_at: new Date().toISOString(),
  };
}

async function saveCounter(c: WorkerRunCounter): Promise<void> {
  await fs.mkdir(resolveRunLogDir(), { recursive: true });
  await writeAtomicJson(counterPath(), c);
}

function newRunLogId(): string {
  const stamp = randomBytes(4).toString("hex");
  const h = createHash("sha256")
    .update(`${stamp}|${Date.now()}`)
    .digest("hex")
    .slice(0, 12);
  return `wrl_${h}`;
}

export async function appendWorkerRunLog(
  partial: Omit<
    WorkerRunLogEntry,
    "schemaVersion" | "kind" | "run_log_id" | "run_number" | "created_at"
  >,
): Promise<WorkerRunLogEntry> {
  const counter = await loadCounter();
  counter.total_runs += 1;
  counter.updated_at = new Date().toISOString();
  await saveCounter(counter);

  const entry: WorkerRunLogEntry = {
    schemaVersion: 1,
    kind: WORKER_RUN_LOG_SCHEMA,
    run_log_id: newRunLogId(),
    run_number: counter.total_runs,
    ...partial,
    created_at: new Date().toISOString(),
  };
  const dir = resolveRunLogDir();
  await fs.mkdir(dir, { recursive: true });
  await writeAtomicJson(path.join(dir, `${entry.run_log_id}.json`), entry);
  return entry;
}

export async function listWorkerRunLogs(limit = 50): Promise<WorkerRunLogEntry[]> {
  const dir = resolveRunLogDir();
  let names: string[] = [];
  try {
    names = (await fs.readdir(dir)).filter(
      (n) => n.startsWith("wrl_") && n.endsWith(".json"),
    );
  } catch {
    return [];
  }
  const entries: WorkerRunLogEntry[] = [];
  for (const n of names) {
    try {
      const raw = await fs.readFile(path.join(dir, n), "utf8");
      const j = JSON.parse(raw.replace(/^\uFEFF/, "")) as WorkerRunLogEntry;
      if (j.kind === WORKER_RUN_LOG_SCHEMA) entries.push(j);
    } catch {
      /* skip */
    }
  }
  entries.sort((a, b) => b.run_number - a.run_number);
  return entries.slice(0, limit);
}

export async function getWorkerRunCounter(): Promise<WorkerRunCounter> {
  return loadCounter();
}
