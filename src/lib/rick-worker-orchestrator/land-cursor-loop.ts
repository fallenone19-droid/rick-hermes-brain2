/**
 * After a land, pick the next roadmap item and launch one Cursor worker.
 * One worker at a time. Daily launch cap. Stop a task after two failures.
 * Secrets never enter the note or the status file.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { resolveHermesHome } from "./hermes-fac-paths";
import {
  countWaitingGates,
  selectOvernightTask,
  type WaitingGateRow,
} from "./overnight";
import { tickWorkerOrchestratorScheduler } from "./scheduler";
import { createRoadmapTask, loadTaskLedger, transitionTask } from "./task-state";
import { listWorkerJobs } from "./worker-job-store";
import { cursorLiveLaunchEnabled, globalSafetyStop } from "./walls";
import { rickRepoRoot } from "../rick-repo-root";

export const LAND_CURSOR_SLICE = "cc-followups-v1";
export const LAND_LOOP_DAILY_LAUNCH_CAP = 10;
export const LAND_LOOP_MAX_FAILURES = 2;
export const LAND_LOOP_SPEND_CAP_USD = 20;
export const LAND_LOOP_WAITING_GATE_CAP = 3;

export const LAND_CURSOR_QUEUE = [
  {
    idempotency_key: `${LAND_CURSOR_SLICE}:nav-coming-soon`,
    roadmap_item: "cc-nav-coming-soon",
    title: "Nav: add a Coming soon section for empty pages",
    priority: 1,
  },
  {
    idempotency_key: `${LAND_CURSOR_SLICE}:roadmap-view`,
    roadmap_item: "cc-roadmap-view",
    title: "Roadmap view",
    priority: 2,
  },
  {
    idempotency_key: `${LAND_CURSOR_SLICE}:bak-cleanup`,
    roadmap_item: "cc-bak-cleanup",
    title: "Stop .bak piles",
    priority: 3,
  },
  {
    idempotency_key: `${LAND_CURSOR_SLICE}:poll-status-log-tail`,
    roadmap_item: "cc-poll-status-log-tail",
    title: "Poll status and log tail on Health",
    priority: 4,
  },
] as const;

export function landCursorStatusPath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.RICK_CURSOR_LOOP_STATUS) return path.resolve(env.RICK_CURSOR_LOOP_STATUS);
  const home = resolveHermesHome();
  if (home) return path.join(home, "rick-cursor-loop", "STATUS.json");
  return path.join(rickRepoRoot(), ".hermes", "development", "rick-cursor-loop-STATUS.json");
}

function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export async function seedLandCursorQueue(): Promise<string> {
  const first = await createRoadmapTask({
    roadmap_item: LAND_CURSOR_QUEUE[0].roadmap_item,
    title: LAND_CURSOR_QUEUE[0].title,
    priority: LAND_CURSOR_QUEUE[0].priority,
    idempotency_key: LAND_CURSOR_QUEUE[0].idempotency_key,
    state: "READY",
  });
  let prev = first.task_id;
  for (const spec of LAND_CURSOR_QUEUE.slice(1)) {
    const task = await createRoadmapTask({
      roadmap_item: spec.roadmap_item,
      title: spec.title,
      priority: spec.priority,
      idempotency_key: spec.idempotency_key,
      depends_on: [prev],
    });
    prev = task.task_id;
  }
  return first.task_id;
}

async function stopTasksAfterFailureCap(): Promise<number> {
  const ledger = await loadTaskLedger();
  let stopped = 0;
  for (const task of ledger.tasks) {
    if (!task.idempotency_key?.startsWith(`${LAND_CURSOR_SLICE}:`)) continue;
    if (task.repair_cycles < LAND_LOOP_MAX_FAILURES) continue;
    if (task.state !== "FAILED_RETRYABLE" && task.state !== "READY") continue;
    await transitionTask(task.task_id, "ESCALATED", {
      last_error: `stopped after ${task.repair_cycles} failures`,
    });
    stopped += 1;
  }
  return stopped;
}

const ACTIVE_JOB = new Set(["QUEUED", "LAUNCHING", "RUNNING", "UNKNOWN_RECONCILE_REQUIRED"]);

export async function readWaitingGates(env: NodeJS.ProcessEnv): Promise<WaitingGateRow[]> {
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
  const gates: WaitingGateRow[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    try {
      gates.push(JSON.parse(await fs.readFile(path.join(dir, name), "utf8")) as WaitingGateRow);
    } catch {
      /* skip */
    }
  }
  return gates;
}

export async function runLandCursorLoop(opts?: {
  env?: NodeJS.ProcessEnv;
  now?: Date;
  proveWithMock?: boolean;
  waitingGates?: WaitingGateRow[];
}): Promise<{ note: string; launched: boolean; roadmap_item: string | null }> {
  const env = opts?.env || process.env;
  const now = opts?.now || new Date();
  const keyPresent = Boolean(env.CURSOR_API_KEY);
  await seedLandCursorQueue();
  const stopped = await stopTasksAfterFailureCap();
  const jobs = await listWorkerJobs();
  const day = utcDay(now);
  const launchesToday = jobs.filter((job) => {
    if (!String(job.created_at || "").startsWith(day)) return false;
    return (
      job.worker_adapter === "cursor-cloud" ||
      (opts?.proveWithMock === true && job.worker_adapter === "local-mock")
    );
  }).length;
  const ledger = await loadTaskLedger();
  const next = ledger.tasks.find(
    (task) =>
      task.idempotency_key?.startsWith(`${LAND_CURSOR_SLICE}:`) &&
      (task.state === "READY" || task.state === "FAILED_RETRYABLE"),
  );
  let note = "SKIP_NO_KEY";
  let launched = false;
  if (globalSafetyStop(env)) {
    note = "SKIP_SAFETY";
  } else if (launchesToday >= LAND_LOOP_DAILY_LAUNCH_CAP) {
    note = "SKIP_DAILY_CAP";
  } else if (countWaitingGates(opts?.waitingGates || (await readWaitingGates(env))) >= LAND_LOOP_WAITING_GATE_CAP) {
    note = "SKIP_WAITING_GATE_CAP";
  } else if (!opts?.proveWithMock && !keyPresent) {
    note = "SKIP_NO_KEY";
  } else if (!opts?.proveWithMock && !cursorLiveLaunchEnabled(env)) {
    note = "SKIP_DISABLED";
  } else {
    const waiting = opts?.waitingGates || (await readWaitingGates(env));
    const active = jobs.some((job) => ACTIVE_JOB.has(job.state));
    if (!active && waiting.length > 0) {
      const open = [
        ...ledger.tasks.filter((task) => task.state === "RUNNING").map((task) => task.roadmap_item),
        ...waiting.map((gate) => String(gate.roadmap_item || "")),
      ].filter(Boolean);
      const pick = selectOvernightTask({
        tasks: ledger.tasks,
        openRoadmapItems: open,
        waitingGateCount: countWaitingGates(waiting),
      });
      const chosen = ledger.tasks.find((task) => task.task_id === pick.task_id);
      if (chosen?.state === "BLOCKED_DEPENDENCY") {
        await transitionTask(chosen.task_id, "READY", { blocked_reason: null });
      }
    }
    const outcome = await tickWorkerOrchestratorScheduler(
      opts?.proveWithMock
        ? { preferMock: true, allowLocalProcess: false }
        : { onlyCursor: true, allowMockFallback: false, allowLocalProcess: false },
    );
    launched = Boolean(outcome.launched_job_id);
    note = outcome.next_action;
  }
  const status = {
    updated_at: now.toISOString(),
    launches_today: launchesToday + (launched ? 1 : 0),
    daily_launch_cap: LAND_LOOP_DAILY_LAUNCH_CAP,
    waiting_gate_cap: LAND_LOOP_WAITING_GATE_CAP,
    spend_cap_usd: LAND_LOOP_SPEND_CAP_USD,
    one_worker: true,
    stop_after_failures: LAND_LOOP_MAX_FAILURES,
    stopped_tasks: stopped,
    key_present: keyPresent ? "YES" : "NO",
    next_roadmap_item: next?.roadmap_item || null,
    last_note: note,
  };
  const statusPath = landCursorStatusPath(env);
  await fs.mkdir(path.dirname(statusPath), { recursive: true });
  await fs.writeFile(statusPath, `${JSON.stringify(status, null, 2)}\n`, "utf8");
  return {
    note,
    launched,
    roadmap_item: launched ? next?.roadmap_item || null : next?.roadmap_item || null,
  };
}
