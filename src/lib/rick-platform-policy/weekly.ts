/**
 * The weekly live policy watch, run by the scheduled doctor. Once the last live run is a week old the doctor fetches the official
 * rule pages (see watch.ts) and writes one plain line to its log. It reads pages and writes its own state file only: it never edits
 * rules, never posts, never spends. Switch it off with RICK_POLICY_WATCH.json {"enabled": false}.
 */
import fs from "node:fs";
import path from "node:path";
import { readWatchState } from "./persistence";
import { runPlatformPolicyWatch, type RunPlatformPolicyWatchOpts } from "./watch";

export const WEEK_MS = 7 * 24 * 3_600_000;

export function weeklyConfig(hermesHome: string): { enabled: boolean; everyDays: number } {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(hermesHome, "RICK_POLICY_WATCH.json"), "utf8").replace(/^﻿/, "")) as { enabled?: boolean; everyDays?: number };
    return { enabled: c.enabled !== false, everyDays: Number.isFinite(c.everyDays) && (c.everyDays as number) >= 1 ? (c.everyDays as number) : 7 };
  } catch {
    return { enabled: true, everyDays: 7 };
  }
}

/** Due when no LIVE run is recorded or the last one is older than the interval. A fixture run does not count. */
export function weeklyWatchDue(lastLiveAt: string | null, now: Date, everyDays = 7): boolean {
  if (!lastLiveAt) return true;
  const t = Date.parse(lastLiveAt);
  return !Number.isFinite(t) || now.getTime() - t >= everyDays * 24 * 3_600_000;
}

/** The last time a live pass really fetched at least one page (a fixture pass or a pass with no network does not move it). */
export function lastLiveRun(statePath: string): string | null {
  return readWatchState(statePath)?.lastLiveAt ?? null;
}

/** The same state file the manual script uses: RICK_PLATFORM_POLICY_STATE_DIR when set, else the Hermes data folder. */
export function weeklyStatePath(hermesHome: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(env.RICK_PLATFORM_POLICY_STATE_DIR || path.join(hermesHome, "data"), "platform-policy-watch.json");
}

export const RETRY_AFTER_FAILED_MS = 6 * 3_600_000;

export async function runWeeklyWatchIfDue(opts: { hermesHome: string; now?: Date; env?: NodeJS.ProcessEnv; run?: (o: RunPlatformPolicyWatchOpts) => ReturnType<typeof runPlatformPolicyWatch> }): Promise<string | null> {
  const now = opts.now ?? new Date();
  const cfg = weeklyConfig(opts.hermesHome);
  if (!cfg.enabled) return null;
  const statePath = weeklyStatePath(opts.hermesHome, opts.env);
  if (!weeklyWatchDue(lastLiveRun(statePath), now, cfg.everyDays)) return null;
  // A failed attempt (every page blocked, or no network) is not retried on every pass: at most once in 6 hours.
  const tried = Date.parse(readWatchState(statePath)?.lastAttemptAt ?? "");
  if (Number.isFinite(tried) && now.getTime() - tried < RETRY_AFTER_FAILED_MS) return null;
  const report = await (opts.run ?? runPlatformPolicyWatch)({ mode: "live", statePath, now, headTimeoutMs: 10_000 });
  if (!report.pageChecks.some((p) => p.status !== "UNREADABLE" && p.status !== "UNSTABLE")) return "Weekly platform policy check: no rule page could be fetched (network or the sites blocked it); it will be tried again on the next pass.";
  const n = (s: string) => report.pageChecks.filter((p) => p.status === s).length;
  const manual = n("UNREADABLE") + n("UNSTABLE");
  return `Weekly platform policy check: fetched ${report.pageChecks.length} rule pages: ${n("UNCHANGED")} unchanged, ${n("FIRST_SEEN")} first seen, ${n("CHANGED")} changed, ${manual} that only a person can re-read (blocked or changing text).${report.changedRuleIds.length ? ` Rules waiting for a person to re-read them: ${[...new Set(report.changedRuleIds)].join(", ")}.` : ""}`;
}
