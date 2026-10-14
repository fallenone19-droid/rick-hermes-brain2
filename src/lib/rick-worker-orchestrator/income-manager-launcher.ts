/**
 * Rick single launcher — bounded worker concurrency with clean-land streak.
 * Managers never call this; Rick / scheduler does.
 */
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import {
  CLEAN_LANDS_TO_RAISE_CONCURRENCY,
  LAUNCHER_CONCURRENCY_ABSOLUTE_MAX,
  LAUNCHER_CONCURRENCY_INITIAL,
} from "@/lib/rick-multi-agent-completion/income-manager-wiring";
import { LAND_LOOP_DAILY_LAUNCH_CAP, LAND_LOOP_SPEND_CAP_USD } from "./land-cursor-loop";
import { resolveHermesHome } from "./hermes-fac-paths";
import { rickRepoRoot } from "../rick-repo-root";

export type LauncherConcurrencyState = {
  version: 1;
  worker_concurrency_limit: number;
  clean_land_streak: number;
  daily_launch_cap: number;
  spend_cap_usd: number;
  updated_at: string;
};

export function launcherStatePath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.RICK_INCOME_MANAGER_LAUNCHER_STATE) {
    return path.resolve(env.RICK_INCOME_MANAGER_LAUNCHER_STATE);
  }
  const home = resolveHermesHome();
  if (home) {
    return path.join(home, "rick-income-manager-launcher", "STATE.json");
  }
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    "rick-income-manager-launcher-STATE.json",
  );
}

export function defaultLauncherState(now = new Date()): LauncherConcurrencyState {
  return {
    version: 1,
    worker_concurrency_limit: LAUNCHER_CONCURRENCY_INITIAL,
    clean_land_streak: 0,
    daily_launch_cap: LAND_LOOP_DAILY_LAUNCH_CAP,
    spend_cap_usd: LAND_LOOP_SPEND_CAP_USD,
    updated_at: now.toISOString(),
  };
}

export function effectiveWorkerConcurrencyLimit(
  state: LauncherConcurrencyState,
): number {
  const n = state.worker_concurrency_limit;
  return Math.min(
    LAUNCHER_CONCURRENCY_ABSOLUTE_MAX,
    Math.max(LAUNCHER_CONCURRENCY_INITIAL, Math.floor(n)),
  );
}

export function readLauncherConcurrencyStateSync(
  env: NodeJS.ProcessEnv = process.env,
): LauncherConcurrencyState {
  const p = launcherStatePath(env);
  try {
    const raw = fsSync.readFileSync(p, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw) as Partial<LauncherConcurrencyState>;
    return {
      ...defaultLauncherState(),
      ...parsed,
      version: 1,
      worker_concurrency_limit:
        Number(parsed.worker_concurrency_limit) || LAUNCHER_CONCURRENCY_INITIAL,
      clean_land_streak: Number(parsed.clean_land_streak) || 0,
      daily_launch_cap:
        Number(parsed.daily_launch_cap) || LAND_LOOP_DAILY_LAUNCH_CAP,
      spend_cap_usd: Number(parsed.spend_cap_usd) || LAND_LOOP_SPEND_CAP_USD,
      updated_at: String(parsed.updated_at || new Date().toISOString()),
    };
  } catch {
    return defaultLauncherState();
  }
}

export async function writeLauncherConcurrencyState(
  state: LauncherConcurrencyState,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const p = launcherStatePath(env);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

export function applyCleanLand(
  state: LauncherConcurrencyState,
  now = new Date(),
): LauncherConcurrencyState {
  const limit = effectiveWorkerConcurrencyLimit(state);
  let streak = state.clean_land_streak + 1;
  let nextLimit = limit;
  if (
    streak >= CLEAN_LANDS_TO_RAISE_CONCURRENCY &&
    limit < LAUNCHER_CONCURRENCY_ABSOLUTE_MAX
  ) {
    nextLimit = limit + 1;
    streak = 0;
  }
  return {
    ...state,
    worker_concurrency_limit: nextLimit,
    clean_land_streak: streak,
    updated_at: now.toISOString(),
  };
}

export async function recordCleanLand(
  env: NodeJS.ProcessEnv = process.env,
): Promise<LauncherConcurrencyState> {
  const current = readLauncherConcurrencyStateSync(env);
  const next = applyCleanLand(current);
  await writeLauncherConcurrencyState(next, env);
  return next;
}
