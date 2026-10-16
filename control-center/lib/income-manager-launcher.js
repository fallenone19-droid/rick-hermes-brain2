/**
 * Read-model for Rick income-manager launcher limits (Health + team page).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { resolveHermesHome } from "./hermes-durable-state.js";
import { rickRoot } from "./env.js";
import {
  LAND_LOOP_DAILY_LAUNCH_CAP,
  LAND_LOOP_SPEND_CAP_USD,
} from "./cursor-loop-status.js";

export const LAUNCHER_CONCURRENCY_INITIAL = 1;
export const LAUNCHER_CONCURRENCY_ABSOLUTE_MAX = 3;
export const CLEAN_LANDS_TO_RAISE = 5;

export const INCOME_MANAGER_AREAS = [
  { areaId: "market_research", label: "Market Research", specialistId: "scout", durableAgentId: "agent_scout" },
  { areaId: "books_kdp", label: "Books / KDP", specialistId: "author", durableAgentId: "agent_author" },
  { areaId: "etsy_pod_digital", label: "Etsy / POD / Digital Products", specialistId: "marketer", durableAgentId: "agent_marketer" },
  { areaId: "video", label: "Video", specialistId: "director", durableAgentId: "agent_director" },
  { areaId: "apps_games", label: "Apps and Games", specialistId: "forge", durableAgentId: "agent_forge" },
  { areaId: "saas_websites", label: "SaaS and Websites", specialistId: "automation", durableAgentId: "agent_automation" },
  { areaId: "finance", label: "Finance", specialistId: "strategist", durableAgentId: "agent_strategist" },
  { areaId: "personal_assistant_email", label: "Personal Assistant / Email", specialistId: "operations", durableAgentId: "agent_operations" },
  { areaId: "quality_compliance", label: "Quality and Compliance", specialistId: "auditor", durableAgentId: "agent_auditor" },
];

export function launcherStatePath(env = process.env) {
  if (env.RICK_INCOME_MANAGER_LAUNCHER_STATE) {
    return path.resolve(env.RICK_INCOME_MANAGER_LAUNCHER_STATE);
  }
  const home = resolveHermesHome();
  if (home) {
    return path.join(home, "rick-income-manager-launcher", "STATE.json");
  }
  return path.join(
    rickRoot(),
    ".hermes",
    "development",
    "rick-income-manager-launcher-STATE.json",
  );
}

export function defaultLauncherState() {
  return {
    version: 1,
    worker_concurrency_limit: LAUNCHER_CONCURRENCY_INITIAL,
    clean_land_streak: 0,
    daily_launch_cap: LAND_LOOP_DAILY_LAUNCH_CAP,
    spend_cap_usd: LAND_LOOP_SPEND_CAP_USD,
    updated_at: new Date().toISOString(),
  };
}

export function readLauncherConcurrencyState(env = process.env) {
  const p = launcherStatePath(env);
  try {
    const parsed = JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
    const base = defaultLauncherState();
    return {
      ...base,
      ...parsed,
      worker_concurrency_limit:
        Number(parsed.worker_concurrency_limit) || LAUNCHER_CONCURRENCY_INITIAL,
      clean_land_streak: Number(parsed.clean_land_streak) || 0,
      daily_launch_cap: Number(parsed.daily_launch_cap) || base.daily_launch_cap,
      spend_cap_usd: Number(parsed.spend_cap_usd) || base.spend_cap_usd,
      concurrency_hold_until: typeof parsed.concurrency_hold_until === "string" ? parsed.concurrency_hold_until : null,
      concurrency_hold_reason: typeof parsed.concurrency_hold_reason === "string" ? parsed.concurrency_hold_reason : null,
      auto_raise: parsed.auto_raise !== false,
    };
  } catch {
    return defaultLauncherState();
  }
}

// Mirror of src/lib/rick-worker-orchestrator/income-manager-launcher.ts (a test keeps them equal).
export const DAILY_LAUNCH_CAP_ENFORCED = true;
export const MONTHLY_SPEND_CAP_ENFORCED = true;

export function concurrencyBlockedReason(enforced = { daily: DAILY_LAUNCH_CAP_ENFORCED, monthlySpend: MONTHLY_SPEND_CAP_ENFORCED }) {
  if (!enforced.daily) return "the daily launch cap is not enforced yet";
  if (!enforced.monthlySpend) return "the monthly spend cap is not enforced yet";
  return null;
}

export function concurrencyHoldActive(state, now = new Date()) {
  const until = Date.parse(String(state?.concurrency_hold_until ?? ""));
  return Number.isFinite(until) && now.getTime() < until;
}

export function effectiveWorkerConcurrencyLimit(state, enforced, now = new Date()) {
  if (concurrencyBlockedReason(enforced)) return LAUNCHER_CONCURRENCY_INITIAL;
  if (concurrencyHoldActive(state, now)) return LAUNCHER_CONCURRENCY_INITIAL;
  const n = state.worker_concurrency_limit;
  return Math.min(
    LAUNCHER_CONCURRENCY_ABSOLUTE_MAX,
    Math.max(LAUNCHER_CONCURRENCY_INITIAL, Math.floor(n)),
  );
}
