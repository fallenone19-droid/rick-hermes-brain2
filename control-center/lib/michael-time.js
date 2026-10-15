/**
 * How many minutes a day Michael spends on Rick, so the number can be driven down.
 * Built only from timestamps Rick already has: gate approvals and denials (Discord taps and Command Center), plus one
 * timestamp per Command Center page action (POST) written to michael-activity.jsonl. No page contents, no text he types.
 * Events become bursts: a gap over 10 minutes starts a new burst, and a burst counts its length, at least 1 minute.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { dataDir } from "./env.js";

export const BURST_GAP_MS = 10 * 60_000;
export const MIN_BURST_MS = 60_000;
export const ACTIVITY_FILENAME = "michael-activity.jsonl";
const WRITE_EVERY_MS = 30_000;
const KEEP_DAYS = 30;

export function activityPath(env = process.env) {
  return env.RICK_MICHAEL_ACTIVITY_FILE || path.join(dataDir(), ACTIVITY_FILENAME);
}

const lastWrite = new Map();
/** One timestamp per Command Center action, at most one every 30 seconds. Never throws. */
export function recordMichaelActivity(env = process.env, now = new Date()) {
  try {
    const file = activityPath(env);
    const since = now.getTime() - (lastWrite.get(file) ?? -Infinity);
    if (since >= 0 && since < WRITE_EVERY_MS) return false;
    appendFileSync(file, `${JSON.stringify({ at: now.toISOString() })}\n`);
    lastWrite.set(file, now.getTime());
    return true;
  } catch {
    return false;
  }
}

export function readActivityTimes(env = process.env) {
  try {
    const file = activityPath(env);
    if (!existsSync(file)) return [];
    return readFileSync(file, "utf8")
      .split("\n")
      .map((line) => {
        try {
          return JSON.parse(line).at;
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Timestamps of Michael's decisions on gates. */
export function gateDecisionTimes(gates) {
  const out = [];
  for (const g of gates || []) {
    if (g?.approved_at) out.push(g.approved_at);
    if (g?.denied_at) out.push(g.denied_at);
  }
  return out;
}

export function michaelEventTimes(env, gates) {
  return [...gateDecisionTimes(gates), ...readActivityTimes(env)];
}

function dayKey(ms, timeZone) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

export function michaelTimeZone(env = process.env) {
  return env.RICK_TIMEZONE || "America/Indiana/Indianapolis";
}

/** Sorted epoch ms -> bursts [{ start, ms }]. */
export function toBursts(times) {
  const ts = [...new Set(times.filter((t) => t != null && t !== "").map((t) => new Date(t).getTime()).filter(Number.isFinite))].sort((a, b) => a - b);
  const bursts = [];
  let start = null;
  let last = null;
  for (const t of ts) {
    if (start != null && t - last <= BURST_GAP_MS) {
      last = t;
      continue;
    }
    if (start != null) bursts.push({ start, ms: Math.max(MIN_BURST_MS, last - start) });
    start = t;
    last = t;
  }
  if (start != null) bursts.push({ start, ms: Math.max(MIN_BURST_MS, last - start) });
  return bursts;
}

/**
 * Minutes per day for the last `days` days, oldest first, today last. A burst belongs to the day it started.
 * @returns {{ days: {day: string, minutes: number}[], today: number, yesterday: number, avg7: number }}
 */
export function michaelMinutesByDay(times, now = new Date(), { days = 7, timeZone = "America/Indiana/Indianapolis" } = {}) {
  const byDay = new Map();
  for (const b of toBursts(times)) {
    const k = dayKey(b.start, timeZone);
    byDay.set(k, (byDay.get(k) || 0) + b.ms);
  }
  const rows = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = dayKey(now.getTime() - i * 86_400_000, timeZone);
    rows.push({ day, minutes: Math.round((byDay.get(day) || 0) / 60_000) });
  }
  const today = rows[rows.length - 1]?.minutes ?? 0;
  const yesterday = rows[rows.length - 2]?.minutes ?? 0;
  const avg7 = Math.round(rows.reduce((n, r) => n + r.minutes, 0) / Math.max(1, rows.length));
  return { days: rows, today, yesterday, avg7 };
}

/** The one plain line for Home, the night-shift report and the 8am summary. */
export function michaelTimeLine(m) {
  const trend = m.today < m.avg7 ? "below" : m.today > m.avg7 ? "above" : "at";
  return `Michael time on Rick: ${m.today} min today, ${m.yesterday} yesterday, ${m.avg7} min/day over the last ${m.days.length} days (today is ${trend} average).`;
}

export function currentMichaelTime(env = process.env, gates = [], now = new Date()) {
  return michaelMinutesByDay(michaelEventTimes(env, gates), now, { timeZone: michaelTimeZone(env) });
}
