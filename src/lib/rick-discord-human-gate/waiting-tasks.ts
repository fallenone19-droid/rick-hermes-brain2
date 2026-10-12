/**
 * Waiting task states — TASK states, not global controller shutdown.
 * Slice A: prove waiting does not imply ROADMAP_EXHAUSTED.
 * Park/continue: FOREGROUND wait → PARKED_AWAITING_HUMAN → APPROVED_PENDING_RESUME.
 */
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import fs from "node:fs/promises";
import { rickRepoRoot } from "../rick-repo-root";

export type WaitingKind =
  | "WAITING_HUMAN"
  /** Alias preferred in FAC docs — same semantics as WAITING_HUMAN foreground wait. */
  | "WAITING_HUMAN_FOREGROUND"
  | "WAITING_SUPERVISOR"
  | "WAITING_MERGE"
  | "WAITING_AUTHORIZATION"
  | "WAITING_EXTERNAL_DEPENDENCY"
  | "PARKED_AWAITING_HUMAN"
  | "APPROVED_PENDING_RESUME";

export type WaitingTask = {
  task_id: string;
  stage_id: string | null;
  run_id: string | null;
  kind: WaitingKind;
  reason: string;
  created_at: string;
  gate_id?: string | null;
  /** ISO — when Discord gate was dispatched (message bound / PRE_DISPATCH pass). */
  dispatched_at?: string | null;
  /** ISO — dispatched_at + foreground window. Crash-safe. */
  foreground_wait_deadline_at?: string | null;
  parked_at?: string | null;
  /** Wake event that moved this task into APPROVED_PENDING_RESUME. */
  approved_wake_event_id?: string | null;
  approved_at?: string | null;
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

/** Default 10-minute foreground wait. Override via env for tests only. */
export const DEFAULT_FOREGROUND_WAIT_MS = 10 * 60 * 1000;

export function foregroundWaitMs(): number {
  const raw = process.env.RICK_HUMAN_GATE_FOREGROUND_WAIT_MS;
  if (raw && /^\d+$/.test(raw)) {
    const n = Number(raw);
    if (n >= 0 && n <= 24 * 60 * 60 * 1000) return n;
  }
  return DEFAULT_FOREGROUND_WAIT_MS;
}

const DEFAULT_PATH = path.join(
  rickRepoRoot(),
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

async function saveLedger(ledger: WaitingTaskLedger): Promise<WaitingTaskLedger> {
  ledger.roadmap_exhausted = false;
  ledger.hourly_unattended_polling = "OFF";
  ledger.updated_at = new Date().toISOString();
  await writeAtomicJson(ledgerPath(), ledger);
  return ledger;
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
  return saveLedger(ledger);
}

export async function clearWaitingTask(
  taskId: string,
): Promise<WaitingTaskLedger> {
  const ledger = await loadWaitingLedger();
  ledger.tasks = ledger.tasks.filter((t) => t.task_id !== taskId);
  return saveLedger(ledger);
}

export async function findWaitingTaskByGateId(
  gateId: string,
): Promise<WaitingTask | null> {
  const ledger = await loadWaitingLedger();
  return ledger.tasks.find((t) => t.gate_id === gateId) || null;
}

/** Begin task-local foreground human wait — does NOT globally stop the controller. */
export async function beginForegroundHumanWait(opts: {
  task_id: string;
  stage_id: string | null;
  run_id: string | null;
  gate_id: string;
  reason: string;
  dispatched_at?: string;
  now?: Date;
}): Promise<WaitingTask> {
  const now = opts.now || new Date();
  const dispatched = opts.dispatched_at || now.toISOString();
  const deadline = new Date(
    Date.parse(dispatched) + foregroundWaitMs(),
  ).toISOString();
  const row: WaitingTask = {
    task_id: opts.task_id,
    stage_id: opts.stage_id,
    run_id: opts.run_id,
    kind: "WAITING_HUMAN_FOREGROUND",
    reason: opts.reason,
    created_at: now.toISOString(),
    gate_id: opts.gate_id,
    dispatched_at: dispatched,
    foreground_wait_deadline_at: deadline,
    parked_at: null,
    approved_wake_event_id: null,
    approved_at: null,
  };
  await persistWaitingTask(row);
  try {
    const { mirrorForegroundHumanWait } = await import(
      "@/lib/rick-worker-orchestrator/human-gate-bridge"
    );
    await mirrorForegroundHumanWait({
      task_id: row.task_id,
      roadmap_item: row.stage_id || row.task_id,
      title: row.reason,
      gate_id: row.gate_id || opts.gate_id,
    });
  } catch {
    /* FAC mirror best-effort */
  }
  return row;
}

function isForegroundWaitingKind(kind: WaitingKind): boolean {
  return kind === "WAITING_HUMAN" || kind === "WAITING_HUMAN_FOREGROUND";
}

/**
 * Crash-safe: any WAITING_HUMAN(_FOREGROUND) past deadline → PARKED_AWAITING_HUMAN.
 * Gate remains PENDING; task is park-not-forget.
 */
export async function parkExpiredForegroundWaits(opts?: {
  now?: Date;
}): Promise<{ parked: WaitingTask[]; ledger: WaitingTaskLedger }> {
  const now = opts?.now || new Date();
  const nowMs = now.getTime();
  const ledger = await loadWaitingLedger();
  const parked: WaitingTask[] = [];
  for (const t of ledger.tasks) {
    if (!isForegroundWaitingKind(t.kind)) continue;
    const deadline = t.foreground_wait_deadline_at;
    if (!deadline) continue;
    if (Date.parse(deadline) > nowMs) continue;
    t.kind = "PARKED_AWAITING_HUMAN";
    t.parked_at = now.toISOString();
    t.reason = `${t.reason} | PARKED_AFTER_FOREGROUND_WAIT`;
    parked.push(t);
  }
  if (parked.length) await saveLedger(ledger);
  if (parked.length) {
    try {
      const { mirrorParkAwaitingHuman } = await import(
        "@/lib/rick-worker-orchestrator/human-gate-bridge"
      );
      for (const t of parked) {
        await mirrorParkAwaitingHuman(t.task_id);
      }
    } catch {
      /* FAC mirror best-effort */
    }
  }
  return { parked, ledger };
}

/** Late (or on-time) Discord approval → APPROVED_PENDING_RESUME. */
export async function markApprovedPendingResume(opts: {
  gate_id: string;
  wake_event_id: string;
  approved_at?: string;
  now?: Date;
}): Promise<WaitingTask | null> {
  const ledger = await loadWaitingLedger();
  const t = ledger.tasks.find((x) => x.gate_id === opts.gate_id);
  if (!t) return null;
  if (
    !isForegroundWaitingKind(t.kind) &&
    t.kind !== "PARKED_AWAITING_HUMAN" &&
    t.kind !== "APPROVED_PENDING_RESUME"
  ) {
    return t;
  }
  // Idempotent if already resume-pending for same wake
  if (
    t.kind === "APPROVED_PENDING_RESUME" &&
    t.approved_wake_event_id === opts.wake_event_id
  ) {
    return t;
  }
  t.kind = "APPROVED_PENDING_RESUME";
  t.approved_wake_event_id = opts.wake_event_id;
  t.approved_at = opts.approved_at || (opts.now || new Date()).toISOString();
  t.reason = `${t.reason} | APPROVED_PENDING_RESUME`;
  await saveLedger(ledger);
  try {
    const { mirrorApprovedPendingResume } = await import(
      "@/lib/rick-worker-orchestrator/human-gate-bridge"
    );
    await mirrorApprovedPendingResume({
      task_id: t.task_id,
      gate_id: opts.gate_id,
    });
  } catch {
    /* FAC mirror best-effort */
  }
  return t;
}

/** Waiting tasks never mean the roadmap is exhausted. */
export function waitingImpliesRoadmapExhausted(
  ledger: WaitingTaskLedger,
): boolean {
  void ledger;
  return false;
}

export function listByKind(
  ledger: WaitingTaskLedger,
  kind: WaitingKind,
): WaitingTask[] {
  return ledger.tasks.filter((t) => t.kind === kind);
}
