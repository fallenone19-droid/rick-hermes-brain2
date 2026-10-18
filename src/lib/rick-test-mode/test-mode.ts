/**
 * The 24-hour NO-LIMIT test (Michael 2026-10-18, 8:44 AM ET): no daily launch limit and two workers at once for 24 hours from the start,
 * while the clash rules, reservations, the reaper, the routing ladder and Michael's approvals stay exactly as they are.
 * The estimated $45 Cursor cap is retired for good (the credit is gone); that is in spend-cap.ts, not here.
 *
 * The test is a file Michael's side writes, so it can start, end and be stopped without a code change:
 *   RICK_TEST_MODE.json   { "started_at": "2026-10-18T14:30:00Z", "hours": 24, "workers": 2, "remove_daily_limit": true }
 * After the window it is simply over: the old limits are back. A backstop file can cut it to one worker:
 *   rick-test/BACKSTOP.json   { "workers_cap": 1, "reason": "...", "at": "..." }   (written by the Claude Max check)
 */
import fs from "node:fs";
import path from "node:path";

export const TEST_MAX_WORKERS = 2;
export const DEFAULT_TEST_HOURS = 24;

export type TestMode = {
  active: boolean;
  startedAt: string | null;
  endsAt: string | null;
  /** How many workers at once while the test runs (never above 2). */
  workers: number;
  removeDailyLimit: boolean;
  /** Set when a backstop cut the test to one worker; says why. */
  backstop: string | null;
};

export const NO_TEST: TestMode = { active: false, startedAt: null, endsAt: null, workers: 1, removeDailyLimit: false, backstop: null };

export function hermesHomeOf(env: NodeJS.ProcessEnv = process.env): string {
  return env.HERMES_HOME || (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "hermes") : "/mnt/c/Users/falle/AppData/Local/hermes");
}

export const testModePath = (env: NodeJS.ProcessEnv = process.env) => env.RICK_TEST_MODE_FILE || path.join(hermesHomeOf(env), "RICK_TEST_MODE.json");
export const backstopPath = (env: NodeJS.ProcessEnv = process.env) => path.join(hermesHomeOf(env), "rick-test", "BACKSTOP.json");

const readJson = (file: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** Pure on its inputs. A missing, unreadable or expired file means no test. */
export function evaluateTestMode(raw: Record<string, unknown> | null, backstop: Record<string, unknown> | null, now: Date): TestMode {
  if (!raw) return NO_TEST;
  const start = Date.parse(String(raw.started_at ?? ""));
  if (!Number.isFinite(start)) return NO_TEST;
  const hours = Number(raw.hours);
  const span = (Number.isFinite(hours) && hours > 0 && hours <= 72 ? hours : DEFAULT_TEST_HOURS) * 3_600_000;
  if (now.getTime() < start || now.getTime() >= start + span) return NO_TEST;
  const asked = Number(raw.workers);
  let workers = Math.min(TEST_MAX_WORKERS, Math.max(1, Number.isFinite(asked) ? Math.floor(asked) : TEST_MAX_WORKERS));
  let reason: string | null = null;
  const cap = Number(backstop?.workers_cap);
  if (Number.isFinite(cap) && cap >= 1 && cap < workers) {
    workers = Math.floor(cap);
    reason = String(backstop?.reason || "a backstop cut the test to one worker").slice(0, 200);
  }
  return { active: true, startedAt: new Date(start).toISOString(), endsAt: new Date(start + span).toISOString(), workers, removeDailyLimit: raw.remove_daily_limit !== false, backstop: reason };
}

export function readTestMode(now: Date = new Date(), env: NodeJS.ProcessEnv = process.env): TestMode {
  return evaluateTestMode(readJson(testModePath(env)), readJson(backstopPath(env)), now);
}

/** A "no limit" daily launch cap. Large, finite, so every comparison and every message still works. */
export const NO_DAILY_LIMIT = 100000;

/** The caps the planner uses: the night-shift/default ones, except the daily limit while the test runs. */
export function capsForTest<T extends { dailyLaunch: number; waitingGate: number }>(base: T, mode: TestMode): T {
  return mode.active && mode.removeDailyLimit ? { ...base, dailyLaunch: NO_DAILY_LIMIT } : base;
}

/** One plain line for the log and Health. */
export function testModeLine(mode: TestMode): string {
  if (!mode.active) return "No-limit test: not running.";
  return `No-limit test running until ${mode.endsAt}: ${mode.workers} worker${mode.workers === 1 ? "" : "s"} at once${mode.removeDailyLimit ? ", no daily launch limit" : ""}${mode.backstop ? `. Cut to one worker: ${mode.backstop}` : ""}.`;
}

/**
 * The caps the doctor's planner uses: the night-shift caps when that switch is on (else none, so the built-in ones apply), except that
 * during the test the daily launch limit is lifted. Returns undefined when nothing changes.
 */
export function plannerCaps(night: { dailyLaunch: number; waitingGate: number } | undefined, mode: TestMode, builtIn: { dailyLaunch: number; waitingGate: number }): { dailyLaunch: number; waitingGate: number } | undefined {
  return mode.active && mode.removeDailyLimit ? capsForTest(night ?? builtIn, mode) : night;
}

/**
 * The Claude Max backstop, one pass. On track to run out before Friday 8 PM ET: write the backstop (workers cap 1) and report "cut" the first
 * time; back on pace: remove it and report "lift". No reading or no test running: nothing changes. Returns what happened, for the log and the alert.
 */
export function syncMaxBackstop(opts: { hermesHome: string; now: Date; mode: TestMode; evaluation: { known: boolean; onTrackToRunOut: boolean } }): "cut" | "kept" | "lift" | "none" {
  if (!opts.mode.active) return "none";
  const file = path.join(opts.hermesHome, "rick-test", "BACKSTOP.json");
  if (opts.evaluation.onTrackToRunOut) {
    // A backstop another rule wrote (the OpenAI test cap) stays as it is: it is already one worker, and it is not this rule's to lift.
    if (fs.existsSync(file) && !/Claude Max/.test(String(readJson(file)?.reason ?? ""))) return "kept";
    const first = !fs.existsSync(file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({ workers_cap: 1, reason: "Claude Max is on track to run out before Friday 8 PM ET", at: opts.now.toISOString() })}\n`, "utf8");
    return first ? "cut" : "kept";
  }
  if (opts.evaluation.known && fs.existsSync(file) && /Claude Max/.test(String(readJson(file)?.reason ?? ""))) {
    fs.unlinkSync(file);
    return "lift";
  }
  return "none";
}
