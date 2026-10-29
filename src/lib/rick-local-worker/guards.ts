/** Pure rules for when a local job may start and when it must stop. No file or clock access except through the arguments. */
import fs from "node:fs";
import path from "node:path";
import type { LocalWorkerConfig } from "./config";

/** The data factory owns the 3090 from 22:00 to 07:00 and no local job may run in that window (Michael, 2026-10-26). A job is limited to 45 minutes, so none starts after 21:10. */
export const NO_NEW_START_FROM = "21:10";
export const MUST_PAUSE_FROM = "22:00";
export const RESUME_AT = "07:15";

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Minutes since midnight and the calendar day in a named time zone. */
export function localClock(now: Date, timezone: string): { minutes: number; day: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const h = Number(get("hour")) % 24;
  return { minutes: h * 60 + Number(get("minute")), day: `${get("year")}-${get("month")}-${get("day")}` };
}

export type WindowState = "open" | "no_new_starts" | "closed";
/** open 07:15 to 21:10; no new starts 21:10 to 22:00 (a running job may finish); closed 22:00 to 07:15 (a running job is paused). */
export function windowState(now: Date, timezone: string): WindowState {
  const m = localClock(now, timezone).minutes;
  if (m >= minutes(RESUME_AT) && m < minutes(NO_NEW_START_FROM)) return "open";
  if (m >= minutes(NO_NEW_START_FROM) && m < minutes(MUST_PAUSE_FROM)) return "no_new_starts";
  return "closed";
}

/** One line of jobs.jsonl: a job writes RUNNING when it starts and its final status when it ends (same jobId). */
export type JobLogRow = { jobId: string; taskId: string; startedAt: string; at?: string; status: string; note?: string };

/** One entry per job: when it started and its LAST status. */
export function foldJobs(rows: JobLogRow[]): JobLogRow[] {
  const by = new Map<string, JobLogRow>();
  for (const r of rows) {
    const cur = by.get(r.jobId);
    by.set(r.jobId, cur ? { ...r, startedAt: cur.startedAt < r.startedAt ? cur.startedAt : r.startedAt } : r);
  }
  return [...by.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** Attempts on one task today (America/New_York): every job that started, whatever became of it, except one that only waited for the model server. */
export function attemptsToday(rows: JobLogRow[], taskId: string, now: Date, timezone: string): number {
  const today = localClock(now, timezone).day;
  return foldJobs(rows).filter((r) => r.taskId === taskId && r.status !== "WAITING" && localClock(new Date(r.startedAt), timezone).day === today).length;
}

/** How much of the last `windowMinutes` the local jobs kept the 3090 busy, from 0 to 1 (a running job counts up to now; one that only waited does not count). */
export function gpuShare(rows: JobLogRow[], now: Date, windowMinutes: number): number {
  const to = now.getTime();
  const from = to - windowMinutes * 60_000;
  let busy = 0;
  for (const r of foldJobs(rows)) {
    if (r.status === "WAITING") continue;
    const start = Date.parse(r.startedAt);
    const end = r.status === "RUNNING" ? to : Date.parse(r.at ?? r.startedAt);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    busy += Math.max(0, Math.min(end, to) - Math.max(start, from));
  }
  return Math.min(1, busy / (windowMinutes * 60_000));
}

/** How many of the task's most recent local jobs FAILED in a row. A pull request opened ends the run; a pause for the factory or a refusal to start is not a failure. */
export function consecutiveFailures(rows: JobLogRow[], taskId: string): number {
  let n = 0;
  for (const r of foldJobs(rows).filter((x) => x.taskId === taskId).reverse()) {
    if (r.status === "PR_OPENED") break;
    if (r.status === "FAILED") n += 1;
  }
  return n;
}

/** Milliseconds from now until the factory takes the GPU (22:00 local), or 0 when that moment has passed (closed). */
export function msUntilPause(now: Date, timezone: string): number {
  const m = localClock(now, timezone).minutes;
  const target = minutes(MUST_PAUSE_FROM);
  if (m >= target || m < minutes(RESUME_AT)) return 0;
  return (target - m) * 60_000 - now.getSeconds() * 1000 - now.getMilliseconds();
}

export function taskIsLocal(task: { roadmap_item?: string; title?: string }, cfg: Pick<LocalWorkerConfig, "allowTags">): boolean {
  const text = `${task.roadmap_item ?? ""} ${task.title ?? ""}`.toLowerCase();
  return cfg.allowTags.some((t) => text.includes(t));
}

const readJson = (file: string): Record<string, unknown> | null => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")) as Record<string, unknown>;
  } catch {
    return null;
  }
};

/** The Stop button (RICK_KILL_SWITCH.json) and the gentle Pause (RICK_PAUSE.json). A switch file that cannot be read counts as not set, as everywhere else in Rick. */
export function stopState(hermesHome: string): { stopped: boolean; paused: boolean } {
  return { stopped: readJson(path.join(hermesHome, "RICK_KILL_SWITCH.json"))?.enabled === true, paused: readJson(path.join(hermesHome, "RICK_PAUSE.json"))?.paused === true };
}

/** The Pause names lanes that may still start ("allow": ["local-agent"]). Only an exact "local-agent" in a list counts; anything else means the Pause holds. */
export function pauseAllowsLocal(hermesHome: string): boolean {
  const allow = readJson(path.join(hermesHome, "RICK_PAUSE.json"))?.allow;
  return Array.isArray(allow) && allow.includes("local-agent");
}

export type StartDecision = { ok: true } | { ok: false; reason: "DISABLED" | "STOPPED" | "PAUSED" | "NIGHT_WINDOW" | "TASK_ATTEMPTS_TODAY" | "GPU_SHARE" | "NOT_LOCAL_TASK" | "ALREADY_RUNNING" | "ESCALATE" };

export function canStart(opts: { cfg: LocalWorkerConfig; hermesHome: string; now: Date; rows: JobLogRow[]; task: { task_id: string; roadmap_item?: string; title?: string }; runningNow: number }): StartDecision {
  const { cfg, now } = opts;
  if (!cfg.enabled) return { ok: false, reason: "DISABLED" };
  const s = stopState(opts.hermesHome);
  if (s.stopped) return { ok: false, reason: "STOPPED" };
  if (s.paused && !pauseAllowsLocal(opts.hermesHome)) return { ok: false, reason: "PAUSED" };
  if (windowState(now, cfg.timezone) !== "open") return { ok: false, reason: "NIGHT_WINDOW" };
  if (!taskIsLocal(opts.task, cfg)) return { ok: false, reason: "NOT_LOCAL_TASK" };
  if (opts.runningNow >= cfg.concurrency) return { ok: false, reason: "ALREADY_RUNNING" };
  if (attemptsToday(opts.rows, opts.task.task_id, now, cfg.timezone) >= cfg.maxAttemptsPerTaskPerDay) return { ok: false, reason: "TASK_ATTEMPTS_TODAY" };
  if (gpuShare(opts.rows, now, cfg.shareWindowMinutes) >= cfg.gpuSharePercent / 100) return { ok: false, reason: "GPU_SHARE" };
  if (cfg.escalateAfter > 0 && consecutiveFailures(opts.rows, opts.task.task_id) >= cfg.escalateAfter) return { ok: false, reason: "ESCALATE" };
  return { ok: true };
}
