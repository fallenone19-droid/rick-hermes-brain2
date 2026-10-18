/**
 * Daily 8am morning summary, a push to the Rick app (Goals.md · roadmap_item=rick-morning-summary).
 * ON by default since 2026-10-18 (it replaces the old "guard alive" push); "enabled": false in RICK_MORNING_SUMMARY.json turns it off.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { localParts } from "./night-shift-config.js";

function hermesHomeDir(env) {
  if (env.HERMES_HOME) return env.HERMES_HOME;
  return path.join(env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local", "hermes");
}

export const MORNING_SUMMARY_DEFAULTS = Object.freeze({
  enabled: true,
  quietStartHour: 22,
  reportHour: 8,
  timezone: "America/New_York",
});

export function morningSummaryConfigPath(env = process.env) {
  return env.RICK_MORNING_SUMMARY_FILE || path.join(hermesHomeDir(env), "RICK_MORNING_SUMMARY.json");
}

function hourOr(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
}

export function normalizeMorningSummaryConfig(raw) {
  const d = MORNING_SUMMARY_DEFAULTS;
  const r = raw && typeof raw === "object" ? raw : {};
  const tz = typeof r.timezone === "string" && r.timezone.trim() ? r.timezone.trim() : d.timezone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    return { ...d };
  }
  return {
    // A file that only sets the hour must not switch the summary off: only an explicit false does.
    enabled: r.enabled === undefined ? d.enabled : r.enabled === true,
    quietStartHour: hourOr(r.quiet_start_hour ?? r.quietStartHour, d.quietStartHour),
    reportHour: hourOr(r.report_hour ?? r.reportHour, d.reportHour),
    timezone: tz,
  };
}

export function readMorningSummaryConfig(env = process.env) {
  try {
    const file = morningSummaryConfigPath(env);
    if (!existsSync(file)) return { ...MORNING_SUMMARY_DEFAULTS };
    return normalizeMorningSummaryConfig(JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")));
  } catch {
    return { ...MORNING_SUMMARY_DEFAULTS };
  }
}

function configToFile(c) {
  return {
    enabled: c.enabled,
    quiet_start_hour: c.quietStartHour,
    report_hour: c.reportHour,
    timezone: c.timezone,
  };
}

export function writeMorningSummaryConfig(patch, env = process.env) {
  const next = normalizeMorningSummaryConfig({ ...readMorningSummaryConfig(env), ...(patch || {}) });
  const file = morningSummaryConfigPath(env);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(configToFile(next), null, 2)}\n`);
  renameSync(tmp, file);
  return next;
}

export { localParts };
