/**
 * Waiting task states — TASK states, not global controller shutdown.
 * Slice A: prove waiting does not imply ROADMAP_EXHAUSTED.
 */
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import fs from "node:fs/promises";

export type WaitingKind =
  | "WAITING_HUMAN"
  | "WAITING_SUPERVISOR"
  | "WAITING_MERGE"
  | "WAITING_AUTHORIZATION"
  | "WAITING_EXTERNAL_DEPENDENCY";

export type WaitingTask = {
  task_id: string;
  stage_id: string | null;
  run_id: string | null;
  kind: WaitingKind;
  reason: string;
  created_at: string;
  gate_id?: string | null;
};

export type WaitingTaskLedger = {
  schemaVersion: 1;
  kind: "waiting_task_ledger_v1";
  tasks: WaitingTask[];
  /** Explicit: any waiting task ≠ roadmap exhausted */
  roadmap_exhausted: false;
  hourly_unattended_polling: "OFF";
  updated_at: string;
};

const DEFAULT_PATH = path.join(
  process.cwd(),
  ".hermes",
  "development",
  "WAITING_TASKS.json",
);

function ledgerPath(): string {
  if (process.env.RICK_WAITING_TASKS_PATH) {
    return path.resolve(process.env.RICK_WAITING_TASKS_PATH);
  }
  return DEFAULT_PATH;
}

export function emptyWaitingLedger(): WaitingTaskLedger {
  return {
    schemaVersion: 1,
    kind: "waiting_task_ledger_v1",
    tasks: [],
    roadmap_exhausted: false,
    hourly_unattended_polling: "OFF",
    updated_at: new Date().toISOString(),
  };
}

export async function loadWaitingLedger(): Promise<WaitingTaskLedger> {
  try {
    const raw = await fs.readFile(ledgerPath(), "utf8");
    const j = JSON.parse(raw.replace(/^\uFEFF/, "")) as WaitingTaskLedger;
    if (j.kind !== "waiting_task_ledger_v1") return emptyWaitingLedger();
    j.roadmap_exhausted = false;
    j.hourly_unattended_polling = "OFF";
    return j;
  } catch {
    return emptyWaitingLedger();
  }
}

export async function persistWaitingTask(
  task: Omit<WaitingTask, "created_at"> & { created_at?: string },
): Promise<WaitingTaskLedger> {
  const ledger = await loadWaitingLedger();
  const row: WaitingTask = {
    ...task,
    created_at: task.created_at || new Date().toISOString(),
  };
  ledger.tasks = ledger.tasks.filter((t) => t.task_id !== row.task_id);
  ledger.tasks.push(row);
  ledger.roadmap_exhausted = false;
  ledger.hourly_unattended_polling = "OFF";
  ledger.updated_at = new Date().toISOString();
  await writeAtomicJson(ledgerPath(), ledger);
  return ledger;
}

export async function clearWaitingTask(
  taskId: string,
): Promise<WaitingTaskLedger> {
  const ledger = await loadWaitingLedger();
  ledger.tasks = ledger.tasks.filter((t) => t.task_id !== taskId);
  ledger.roadmap_exhausted = false;
  ledger.updated_at = new Date().toISOString();
  await writeAtomicJson(ledgerPath(), ledger);
  return ledger;
}

/** Waiting tasks never mean the roadmap is exhausted. */
export function waitingImpliesRoadmapExhausted(
  ledger: WaitingTaskLedger,
): boolean {
  void ledger;
  return false;
}
