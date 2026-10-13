/**
 * Durable Hermes FAC store paths for event-driven wake (Windows → WSL → Node).
 * When RICK_CONTROLLER_USE_HERMES_STATE=1 (wake-once runner), these resolve under
 * HERMES_HOME / %LOCALAPPDATA%/hermes with rick-* naming — never ephemeral worktree cwd.
 *
 * Authority walls unchanged: paths are storage locations only.
 */
import path from "node:path";
import { rickRepoRoot } from "../rick-repo-root";
import { assertNotStaleLedgerPath } from "./live-ledger";

export const RUNTIME_ROADMAP_TASKS_DIRNAME = "rick-roadmap-tasks" as const;
export const RUNTIME_ROADMAP_TASKS_FILENAME = "ROADMAP_TASKS.json" as const;
export const RUNTIME_WORKER_JOBS_DIRNAME = "rick-worker-jobs" as const;
export const RUNTIME_SCHEDULER_EVENTS_DIRNAME = "rick-scheduler-events" as const;
export const RUNTIME_MERGE_RECEIPTS_DIRNAME = "rick-merge-receipts" as const;
export const RUNTIME_WORKER_LAUNCH_RECORDS_DIRNAME =
  "rick-worker-launch-records" as const;
export const RUNTIME_WORKER_RESULTS_DIRNAME = "rick-worker-results" as const;

export function resolveHermesHome(): string | null {
  if (process.env.HERMES_HOME) return path.resolve(process.env.HERMES_HOME);
  if (process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, "hermes");
  }
  return null;
}

export function useHermesFacState(): boolean {
  return process.env.RICK_CONTROLLER_USE_HERMES_STATE === "1";
}

/** Fail-closed: wake consumer must pin roadmap path when Hermes state is armed. */
export function assertWakeRoadmapConfigOrThrow(): {
  ok: true;
  path: string;
} | never {
  if (!useHermesFacState()) {
    // Dev/smoke without Hermes arm: allow cwd default (tests set RICK_ROADMAP_TASKS_PATH).
    const p =
      process.env.RICK_ROADMAP_TASKS_PATH ||
      path.join(rickRepoRoot(), ".hermes", "development", "ROADMAP_TASKS.json");
    return { ok: true, path: path.resolve(p) };
  }
  const pinned = process.env.RICK_ROADMAP_TASKS_PATH;
  if (!pinned || !String(pinned).trim()) {
    const err = new Error("MISSING_ROADMAP_CONFIG");
    (err as Error & { failure_class: string }).failure_class =
      "MISSING_ROADMAP_CONFIG";
    throw err;
  }
  return { ok: true, path: path.resolve(pinned) };
}

export function resolveRoadmapTasksPath(): string {
  if (process.env.RICK_ROADMAP_TASKS_PATH) {
    return assertNotStaleLedgerPath(path.resolve(process.env.RICK_ROADMAP_TASKS_PATH));
  }
  if (useHermesFacState()) {
    const home = resolveHermesHome();
    if (home) {
      return assertNotStaleLedgerPath(path.join(
        home,
        RUNTIME_ROADMAP_TASKS_DIRNAME,
        RUNTIME_ROADMAP_TASKS_FILENAME,
      ));
    }
  }
  return assertNotStaleLedgerPath(path.join(rickRepoRoot(), ".hermes", "development", "ROADMAP_TASKS.json"));
}

export function resolveWorkerJobsDir(): string {
  if (process.env.RICK_WORKER_JOBS_DIR) {
    return assertNotStaleLedgerPath(path.resolve(process.env.RICK_WORKER_JOBS_DIR));
  }
  if (useHermesFacState()) {
    const home = resolveHermesHome();
    if (home) return assertNotStaleLedgerPath(path.join(home, RUNTIME_WORKER_JOBS_DIRNAME));
  }
  return assertNotStaleLedgerPath(path.join(rickRepoRoot(), ".hermes", "development", "worker-jobs"));
}

export function resolveSchedulerEventsDir(): string {
  if (process.env.RICK_SCHEDULER_EVENTS_DIR) {
    return assertNotStaleLedgerPath(path.resolve(process.env.RICK_SCHEDULER_EVENTS_DIR));
  }
  if (useHermesFacState()) {
    const home = resolveHermesHome();
    if (home) return assertNotStaleLedgerPath(path.join(home, RUNTIME_SCHEDULER_EVENTS_DIRNAME));
  }
  return assertNotStaleLedgerPath(path.join(rickRepoRoot(), ".hermes", "development", "scheduler-events"));
}

export function resolveMergeReceiptsDir(): string {
  if (process.env.RICK_MERGE_RECEIPT_DIR) {
    return path.resolve(process.env.RICK_MERGE_RECEIPT_DIR);
  }
  if (useHermesFacState()) {
    const home = resolveHermesHome();
    if (home) return path.join(home, RUNTIME_MERGE_RECEIPTS_DIRNAME);
  }
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    "discord-human-gate-receipts",
  );
}

export function resolveWorkerLaunchRecordsDir(): string {
  if (process.env.RICK_WORKER_LAUNCH_RECORDS_DIR) {
    return path.resolve(process.env.RICK_WORKER_LAUNCH_RECORDS_DIR);
  }
  if (useHermesFacState()) {
    const home = resolveHermesHome();
    if (home) return path.join(home, RUNTIME_WORKER_LAUNCH_RECORDS_DIRNAME);
  }
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    "worker-launch-records",
  );
}

export function resolveWorkerResultsDir(): string {
  if (process.env.RICK_WORKER_RESULTS_DIR) {
    return path.resolve(process.env.RICK_WORKER_RESULTS_DIR);
  }
  if (useHermesFacState()) {
    const home = resolveHermesHome();
    if (home) return path.join(home, RUNTIME_WORKER_RESULTS_DIRNAME);
  }
  return path.join(rickRepoRoot(), ".hermes", "development", "worker-results");
}

export const FAC_WAKE_ENV_CONTRACT = {
  REQUIRED_WHEN_HERMES_STATE: [
    "RICK_ROADMAP_TASKS_PATH",
    "RICK_WORKER_JOBS_DIR",
    "RICK_SCHEDULER_EVENTS_DIR",
    "RICK_WAITING_TASKS_PATH",
    "RICK_CONTROLLER_WAKE_INBOX",
    "RICK_CONTROLLER_DEADLINE_ARMS",
    "RICK_DISCORD_HUMAN_GATE_DIR",
  ] as const,
  HOURLY_UNATTENDED_POLLING: "OFF" as const,
  AUTHORITY_EXPANSION: "NO" as const,
};
