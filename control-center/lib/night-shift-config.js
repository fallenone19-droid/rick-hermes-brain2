/**
 * Night shift settings and the clock. Light on purpose (no Command Center imports) so the loop doctor and the
 * phone scripts can read it. Switched OFF by default: the file RICK_NIGHT_SHIFT.json has "enabled": false.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const HOUR = 3_600_000;

function hermesHomeDir(env) {
  if (env.HERMES_HOME) return env.HERMES_HOME;
  return path.join(env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local", "hermes");
}

export const NIGHT_SHIFT_DEFAULTS = Object.freeze({
  enabled: false,
  quietStartHour: 22,
  reportHour: 8,
  timezone: "America/New_York",
  /** How many gates may wait for Michael overnight before Rick stops starting new work. */
  waitingGateCap: 12,
  /** Cursor launches per day. Michael may raise it. */
  dailyLaunchCap: 10,
});


export function nightShiftConfigPath(env = process.env) {
  return env.RICK_NIGHT_SHIFT_FILE || path.join(hermesHomeDir(env), "RICK_NIGHT_SHIFT.json");
}

function hourOr(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
}
function capOr(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 50 ? n : fallback;
}

/** Pure. Anything unreadable falls back to the defaults, which are OFF. */
export function normalizeNightShiftConfig(raw) {
  const d = NIGHT_SHIFT_DEFAULTS;
  const r = raw && typeof raw === "object" ? raw : {};
  const tz = typeof r.timezone === "string" && r.timezone.trim() ? r.timezone.trim() : d.timezone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    return { ...d };
  }
  return {
    enabled: r.enabled === true,
    quietStartHour: hourOr(r.quiet_start_hour ?? r.quietStartHour, d.quietStartHour),
    reportHour: hourOr(r.report_hour ?? r.reportHour, d.reportHour),
    timezone: tz,
    waitingGateCap: capOr(r.waiting_gate_cap ?? r.waitingGateCap, d.waitingGateCap),
    dailyLaunchCap: capOr(r.daily_launch_cap ?? r.dailyLaunchCap, d.dailyLaunchCap),
  };
}

export function readNightShiftConfig(env = process.env) {
  try {
    const file = nightShiftConfigPath(env);
    if (!existsSync(file)) return { ...NIGHT_SHIFT_DEFAULTS };
    return normalizeNightShiftConfig(JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, "")));
  } catch {
    return { ...NIGHT_SHIFT_DEFAULTS };
  }
}

/** The go-live switch. Merges the patch (camelCase keys) into the saved settings and writes them (snake_case keys). */
export function writeNightShiftConfig(patch, env = process.env) {
  const next = normalizeNightShiftConfig({ ...readNightShiftConfig(env), ...(patch || {}) });
  const file = nightShiftConfigPath(env);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(configToFile(next), null, 2)}\n`);
  renameSync(tmp, file);
  return next;
}

function configToFile(c) {
  return {
    enabled: c.enabled,
    quiet_start_hour: c.quietStartHour,
    report_hour: c.reportHour,
    timezone: c.timezone,
    waiting_gate_cap: c.waitingGateCap,
    daily_launch_cap: c.dailyLaunchCap,
  };
}

export function localParts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  const hour = Number(p.hour) === 24 ? 0 : Number(p.hour);
  return { hour, minute: Number(p.minute), dateKey: `${p.year}-${p.month}-${p.day}` };
}

/** True from quietStartHour until reportHour (wraps midnight). */
export function inQuietWindow(now, cfg) {
  const { hour } = localParts(now, cfg.timezone);
  return cfg.quietStartHour > cfg.reportHour ? hour >= cfg.quietStartHour || hour < cfg.reportHour : hour >= cfg.quietStartHour && hour < cfg.reportHour;
}

/** Latest instant at or before `from` when the local clock reads `hour`:00. */
function lastBoundary(from, hour, timeZone) {
  const start = Math.floor(from.getTime() / 60_000) * 60_000;
  for (let i = 0; i <= 48 * 60; i++) {
    const t = new Date(start - i * 60_000);
    const p = localParts(t, timeZone);
    if (p.hour === hour && p.minute === 0) return t;
  }
  return new Date(from.getTime() - 12 * HOUR);
}

/**
 * The night this report covers. While the night is still running: from the evening start until now.
 * Otherwise: the last finished night, from the evening start until the report hour.
 */
export function windowFor(now, cfg) {
  const inProgress = inQuietWindow(now, cfg);
  const end = inProgress ? now : lastBoundary(now, cfg.reportHour, cfg.timezone);
  const start = lastBoundary(new Date(end.getTime() - (inProgress ? 0 : 1)), cfg.quietStartHour, cfg.timezone);
  return { start, end, inProgress, startIso: start.toISOString(), endIso: end.toISOString() };
}

