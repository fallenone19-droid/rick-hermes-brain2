/**
 * The daily hardening test (Michael, 2026-10-19): once a night, shortly after 3 AM New York time, Rick tests himself: one rotating safe drill, the full test suite and a fresh
 * Core Health measurement, a secret scan of what changed since the last night, a license check of every locked package and, on Sundays, the abuse tests. The result is compared
 * with the night before. Only a WORSE result tells Michael (one silent row in the app's Alerts list, never a phone push: the four-push notification rule stays).
 * Pure decisions live here; scripts/rick-nightly-hardening.mts does the running and src/lib/rick-core-health/nightly-step.ts is the doctor's side.
 */
import { classifyLicense } from "../rick-asset-library/license-policy";
import { scanUnifiedDiffForSecrets } from "../rick-security/pr-diff-secret-scan";

export const NIGHTLY_TZ = "America/New_York";
export const DEFAULT_NIGHTLY_HOUR_ET = 3;

export type NightlyConfig = { enabled: boolean; hourEt: number };

/** RICK_NIGHTLY.json in the Hermes folder: {"enabled": false} stops it, {"hourEt": 3} is the hour (0-23). A missing or unreadable file means the defaults (on, 3 AM). */
export function parseNightlyConfig(text: string | null): NightlyConfig {
  const base: NightlyConfig = { enabled: true, hourEt: DEFAULT_NIGHTLY_HOUR_ET };
  if (!text) return base;
  try {
    const raw = JSON.parse(text.replace(/^﻿/, "")) as { enabled?: unknown; hourEt?: unknown };
    const hour = Number(raw.hourEt);
    return { enabled: raw.enabled !== false, hourEt: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : DEFAULT_NIGHTLY_HOUR_ET };
  } catch {
    return base;
  }
}

/** The New York calendar date (YYYY-MM-DD) and hour of a moment. */
export function etParts(now: Date): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: NIGHTLY_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

export function etWeekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = Sunday; noon UTC is the same calendar day everywhere that matters here
}

export type NightlyRecord = {
  date: string;
  startedAt: string;
  finishedAt: string | null;
  steps: Array<{ name: string; ok: boolean; detail: string }>;
  coreHealthTotal: number | null;
  suiteFailingFiles: number | null;
  badLicenses: string[];
  scannedTo: string | null;
  worse: string[];
};

/** Due when it is the configured hour or later in New York and tonight's run has not started (a PC that slept through 3 AM runs it when it wakes). A run that started but never finished is retried after two hours. */
export function nightlyDue(now: Date, cfg: NightlyConfig, last: Pick<NightlyRecord, "date" | "startedAt" | "finishedAt"> | null): boolean {
  if (!cfg.enabled) return false;
  const { date, hour } = etParts(now);
  if (hour < cfg.hourEt) return false;
  if (!last || last.date !== date) return true;
  if (last.finishedAt) return false;
  return now.getTime() - Date.parse(last.startedAt) > 2 * 3_600_000;
}

/** Which of the safe drills runs tonight: the days take turns, so every drill runs in turn and the same one never repeats two nights in a row. */
export function drillIndexFor(date: string, count: number): number {
  if (count <= 0) return 0;
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000) % count;
}

export type LicenseProblem = { name: string; license: string; verdict: "disallowed" | "unknown" };

/** Offline: every package in a package-lock.json whose declared license the license policy does not allow. A package with no license field is "unknown"; the root entry is skipped. */
export function licenseProblems(lockText: string): LicenseProblem[] {
  const lock = JSON.parse(lockText) as { packages?: Record<string, { license?: unknown; version?: string; dev?: boolean }> };
  const out: LicenseProblem[] = [];
  for (const [key, pkg] of Object.entries(lock.packages ?? {})) {
    if (!key) continue; // the root project
    const name = `${key.replace(/^.*node_modules\//, "")}@${pkg.version ?? "?"}`;
    const license = typeof pkg.license === "string" ? pkg.license : "";
    const verdict = license ? classifyLicense(license) : "unknown";
    if (verdict === "disallowed" || verdict === "unknown") out.push({ name, license: license || "(none)", verdict });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Pure. The secret scan of a unified diff (what changed since the last night). `findings` are the kinds found, never the secret itself. */
export function secretScanOfDiff(diff: string): { ok: boolean; findings: string[] } {
  if (!diff.trim()) return { ok: true, findings: [] };
  const r = scanUnifiedDiffForSecrets(diff);
  return { ok: r.ok, findings: r.findings.map((f) => f.name) };
}

/** Pure. What is WORSE than the night before (an empty list = no news). Absolute failures (a failed drill, a secret, a failed abuse test) count even on the first night. */
export function worseThan(prev: NightlyRecord | null, cur: Omit<NightlyRecord, "worse">): string[] {
  const worse: string[] = [];
  for (const s of cur.steps) if (!s.ok) worse.push(`${s.name}: ${s.detail}`);
  if (prev) {
    if (prev.coreHealthTotal != null && cur.coreHealthTotal != null && cur.coreHealthTotal < prev.coreHealthTotal - 0.05) worse.push(`Core Health fell from ${prev.coreHealthTotal.toFixed(1)}% to ${cur.coreHealthTotal.toFixed(1)}%`);
    if (prev.suiteFailingFiles != null && cur.suiteFailingFiles != null && cur.suiteFailingFiles > prev.suiteFailingFiles) worse.push(`${cur.suiteFailingFiles} test files fail (${prev.suiteFailingFiles} the night before)`);
    const before = new Set(prev.badLicenses);
    const added = cur.badLicenses.filter((l) => !before.has(l));
    if (added.length) worse.push(`new package(s) with a license that is not allowed: ${added.slice(0, 3).join(", ")}${added.length > 3 ? ` and ${added.length - 3} more` : ""}`);
  }
  return worse;
}

/** One plain line for the doctor log. */
export function nightlyLine(rec: NightlyRecord): string {
  const parts = [
    rec.coreHealthTotal != null ? `Core Health ${rec.coreHealthTotal.toFixed(1)}%` : "Core Health not measured",
    rec.suiteFailingFiles != null ? `${rec.suiteFailingFiles} failing test file(s)` : "suite not read",
    `${rec.badLicenses.length} package(s) with a license to look at`,
  ];
  return rec.worse.length
    ? `Nightly hardening test ${rec.date}: WORSE (${rec.worse.join("; ")}). ${parts.join(", ")}.`
    : `Nightly hardening test ${rec.date}: no news. ${parts.join(", ")}.`;
}
