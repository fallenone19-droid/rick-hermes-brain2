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
import { readTestMode } from "@/lib/rick-test-mode/test-mode";
import { LAND_LOOP_DAILY_LAUNCH_CAP, LAND_LOOP_SPEND_CAP_USD } from "./land-cursor-loop";
import { resolveHermesHome } from "./hermes-fac-paths";
import { rickRepoRoot } from "../rick-repo-root";

export type LauncherConcurrencyState = {
  version: 1;
  worker_concurrency_limit: number;
  clean_land_streak: number;
  daily_launch_cap: number;
  spend_cap_usd: number;
  /** Optional. Spend is estimated as launches x this (see rick-loop-doctor/spend-cap.ts). */
  estimated_cost_per_launch_usd?: number;
  /** While now is before this time the limit is 1, whatever worker_concurrency_limit says (the first 24 hours after a restart). */
  concurrency_hold_until?: string | null;
  /** Why the hold is on, in plain words (shown on the Permanent AI Team page). */
  concurrency_hold_reason?: string | null;
  /** false = Rick never raises the limit by himself (clean landings no longer add a worker); a person raises it. Default true. */
  auto_raise?: boolean;
  updated_at: string;
};

export function concurrencyHoldActive(state: Pick<LauncherConcurrencyState, "concurrency_hold_until">, now = new Date()): boolean {
  const until = Date.parse(String(state.concurrency_hold_until ?? ""));
  return Number.isFinite(until) && now.getTime() < until;
}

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

/**
 * More than one worker at a time is allowed only when BOTH caps are really enforced in code.
 * - Daily launch cap: the doctor refuses to launch past it (decide.ts), so this is true.
 * - Monthly spend cap: the doctor refuses to launch once the estimated spend of the credit period reaches
 *   spend_cap_usd (rick-loop-doctor/spend-cap.ts, wired in planDoctorPass). Keep this true only while that check exists.
 * control-center/lib/income-manager-launcher.js mirrors these two flags; a test keeps them equal.
 */
export const DAILY_LAUNCH_CAP_ENFORCED = true;
export const MONTHLY_SPEND_CAP_ENFORCED = true;

export function concurrencyBlockedReason(
  enforced: { daily: boolean; monthlySpend: boolean } = { daily: DAILY_LAUNCH_CAP_ENFORCED, monthlySpend: MONTHLY_SPEND_CAP_ENFORCED },
): string | null {
  if (!enforced.daily) return "the daily launch cap is not enforced yet";
  if (!enforced.monthlySpend) return "the monthly spend cap is not enforced yet";
  return null;
}

export function effectiveWorkerConcurrencyLimit(
  state: LauncherConcurrencyState,
  enforced?: { daily: boolean; monthlySpend: boolean },
  now = new Date(),
): number {
  // A hold (set after failures) keeps Rick at one worker, test or not. Otherwise the 24-hour no-limit test: two workers at once (or one when
  // a backstop cut it). Clash rules, reservations and the reaper still apply. The test number is NEVER saved: see storedConcurrencyLimit.
  if (concurrencyHoldActive(state, now)) return LAUNCHER_CONCURRENCY_INITIAL;
  const test = readTestMode(now);
  if (test.active && !concurrencyBlockedReason(enforced)) return test.workers;
  return storedConcurrencyLimit(state, enforced, now);
}

/** The limit the saved state describes (what a clean-land streak raises), without the test's temporary override. */
export function storedConcurrencyLimit(
  state: LauncherConcurrencyState,
  enforced?: { daily: boolean; monthlySpend: boolean },
  now = new Date(),
): number {
  if (concurrencyBlockedReason(enforced)) return LAUNCHER_CONCURRENCY_INITIAL;
  if (concurrencyHoldActive(state, now)) return LAUNCHER_CONCURRENCY_INITIAL;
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
      concurrency_hold_until: typeof parsed.concurrency_hold_until === "string" ? parsed.concurrency_hold_until : null,
      concurrency_hold_reason: typeof parsed.concurrency_hold_reason === "string" ? parsed.concurrency_hold_reason : null,
      auto_raise: parsed.auto_raise !== false,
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
  // The stored limit, never the test's temporary two: after the 24 hours Rick is back to what the saved state says.
  const limit = storedConcurrencyLimit(state, undefined, now);
  let streak = state.clean_land_streak + 1;
  // Stored limit stays as it is while a hold is on or auto-raise is off: only a person raises it then.
  let nextLimit = concurrencyHoldActive(state, now) || state.auto_raise === false ? Math.max(LAUNCHER_CONCURRENCY_INITIAL, Math.floor(state.worker_concurrency_limit)) : limit;
  if (
    state.auto_raise !== false &&
    !concurrencyHoldActive(state, now) &&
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

/** Any failed land (a gate that would not land, or a landed PR the PC would not install) restarts the count at 0. */
export function applyFailedLand(
  state: LauncherConcurrencyState,
  now = new Date(),
): LauncherConcurrencyState {
  return { ...state, clean_land_streak: 0, updated_at: now.toISOString() };
}

export async function recordFailedLand(
  env: NodeJS.ProcessEnv = process.env,
): Promise<LauncherConcurrencyState> {
  const next = applyFailedLand(readLauncherConcurrencyStateSync(env));
  await writeLauncherConcurrencyState(next, env);
  return next;
}

export async function recordCleanLand(
  env: NodeJS.ProcessEnv = process.env,
): Promise<LauncherConcurrencyState> {
  const current = readLauncherConcurrencyStateSync(env);
  const next = applyCleanLand(current);
  await writeLauncherConcurrencyState(next, env);
  return next;
}
