/**
 * Safe scheduler — research/planning jobs only.
 * Never initiates spend/publish/deploy.
 */
import {
  cadenceToMs,
  loadScoutConfig,
  saveScoutConfig,
} from "./config";
import {
  createWorkTask,
  listWorkTasks,
  recoverOrphanedTasks,
  updateWorkTask,
} from "./work-tasks";
import { emitScoutEvent } from "./events";
import { runOpportunityScout } from "./engine";
import type { OpportunityScoutConfig } from "./types";

export type SafeSchedulerState = {
  running: boolean;
  lastTickAt?: string;
  lastScoutAt?: string;
  startedAt?: string;
};

let timer: ReturnType<typeof setInterval> | null = null;
let state: SafeSchedulerState = { running: false };
let tickInFlight = false;

const ALLOWED_SCHEDULED_TYPES = new Set([
  "OPPORTUNITY_SCOUT",
  "TREND_REFRESH",
  "OPPORTUNITY_REVIEW",
  "DATA_CLEANUP",
  "DUPLICATE_DETECTION",
  "REPORT_GENERATION",
]);

export function getSafeSchedulerState(): SafeSchedulerState {
  return { ...state };
}

export async function ensureScoutSchedule(
  cfg?: OpportunityScoutConfig,
): Promise<void> {
  const config = cfg ?? (await loadScoutConfig());
  if (!config.enabled) return;
  const ms = cadenceToMs(config.cadence);
  if (ms == null) return;

  const existing = await listWorkTasks({
    type: "OPPORTUNITY_SCOUT",
    status: ["SCHEDULED", "QUEUED", "PLANNED"],
  });
  if (existing.some((t) => t.origin === "scheduled")) return;

  await createWorkTask({
    title: "Recurring opportunity scout",
    description:
      "Safe research/planning scout — no spend/publish. Cadence-driven.",
    type: "OPPORTUNITY_SCOUT",
    priority: "NORMAL",
    origin: "scheduled",
    status: "SCHEDULED",
    scheduledFor: new Date(Date.now() + ms).toISOString(),
  });
}

/**
 * One scheduler tick — recoverable, non-reentrant.
 * Executes due safe tasks only.
 */
export async function schedulerTick(opts?: {
  now?: number;
  forceScout?: boolean;
  mode?: "live" | "fixture" | "mixed";
}): Promise<{
  recovered: number;
  dueProcessed: number;
  scoutRunId?: string;
  skipped?: string;
}> {
  if (tickInFlight) return { recovered: 0, dueProcessed: 0, skipped: "TICK_IN_FLIGHT" };
  tickInFlight = true;
  try {
    const recovered = await recoverOrphanedTasks();
    for (const t of recovered) {
      await emitScoutEvent({
        kind: "TASK_RECOVERED",
        message: `Recovered orphaned task ${t.taskId} → ${t.status}`,
        taskId: t.taskId,
        significance: "notable",
      });
    }

    const config = await loadScoutConfig();
    const now = opts?.now ?? Date.now();
    state.lastTickAt = new Date(now).toISOString();

    if (!config.enabled && !opts?.forceScout) {
      return { recovered: recovered.length, dueProcessed: 0, skipped: "SCOUT_DISABLED" };
    }

    await ensureScoutSchedule(config);

    const due = (await listWorkTasks()).filter((t) => {
      if (!ALLOWED_SCHEDULED_TYPES.has(t.type)) return false;
      if (t.status !== "SCHEDULED" && t.status !== "QUEUED" && t.status !== "RETRYING")
        return false;
      if (t.scheduledFor && Date.parse(t.scheduledFor) > now) return false;
      return true;
    });

    let dueProcessed = 0;
    let scoutRunId: string | undefined;

    for (const task of due.slice(0, 3)) {
      if (task.type === "OPPORTUNITY_SCOUT") {
        const result = await runOpportunityScout({
          trigger: task.origin === "scheduled" ? "scheduled" : "manual",
          mode: opts?.mode ?? "fixture",
          workTaskId: task.taskId,
        });
        scoutRunId = result.run.id;
        dueProcessed += 1;

        // Reschedule next occurrence
        const ms = cadenceToMs(config.cadence);
        if (ms != null && config.enabled) {
          await updateWorkTask(task.taskId, {
            status: "SCHEDULED",
            scheduledFor: new Date(now + ms).toISOString(),
            completedAt: undefined,
            resultRef: result.run.id,
          });
        }
        state.lastScoutAt = new Date().toISOString();
      } else {
        // Other safe jobs: mark completed placeholder (Stage 1)
        await updateWorkTask(task.taskId, {
          status: "COMPLETED",
          completedAt: new Date().toISOString(),
          resultRef: "safe-noop-stage1",
        });
        dueProcessed += 1;
      }
    }

    return { recovered: recovered.length, dueProcessed, scoutRunId };
  } finally {
    tickInFlight = false;
  }
}

export async function startSafeScheduler(opts?: {
  tickMs?: number;
  mode?: "live" | "fixture" | "mixed";
}): Promise<SafeSchedulerState> {
  if (timer) return state;
  const config = await loadScoutConfig();
  const tickMs = opts?.tickMs ?? config.schedulerTickMs;
  state = {
    running: true,
    startedAt: new Date().toISOString(),
  };
  timer = setInterval(() => {
    void schedulerTick({ mode: opts?.mode ?? "live" });
  }, tickMs);
  // Don't keep process alive solely for scheduler in tests
  if (typeof timer === "object" && "unref" in timer) {
    (timer as NodeJS.Timeout).unref?.();
  }
  return state;
}

export function stopSafeScheduler(): SafeSchedulerState {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  state = { ...state, running: false };
  return state;
}

export async function pauseOpportunityScout(): Promise<OpportunityScoutConfig> {
  return saveScoutConfig({ enabled: false });
}

export async function enableOpportunityScout(): Promise<OpportunityScoutConfig> {
  return saveScoutConfig({ enabled: true });
}
