/**
 * The doctor's Core Health step: after a pull request LANDS the score is measured again (a detached run of scripts/rick-core-health.mts),
 * so CORE HEALTH.md is updated after every landed pull request. The script marks the landing done itself after it wrote the page;
 * a try is remembered here so a failing run is retried at most every 30 minutes. `spawn` starts the detached run (injected for tests).
 */
import fs from "node:fs";
import path from "node:path";

export const HEALTH_RETRY_MINUTES = 30;
const readJson = (file: string): any => { try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch { return null; } };

export const SUITE_REFRESH_HOURS = 24;
export const LOCK_MAX_MINUTES = 90;

export function healthStep(opts: { hermesHome: string; now: Date; consumedPrs: readonly number[]; spawn: (pr: number, refreshSuite: boolean) => void }): "started" | "up-to-date" | "recently-tried" | "no-baseline" | "running" {
  const dir = path.join(opts.hermesHome, "rick-health");
  // Before the baseline exists there is nothing to compare with: the first measurement is made by hand (--baseline).
  if (!fs.existsSync(path.join(dir, "baseline.json"))) return "no-baseline";
  // One measurement at a time: a full one (the suite, the break tests, the drills) can take far longer than the retry wait.
  const lock = Date.parse(String(readJson(path.join(dir, "RUN.lock"))?.at ?? ""));
  if (Number.isFinite(lock) && opts.now.getTime() - lock < LOCK_MAX_MINUTES * 60_000) return "running";
  const newest = Math.max(0, ...opts.consumedPrs.filter((n) => Number.isFinite(n)));
  const last = Number(readJson(path.join(dir, "STATE.json"))?.lastPr ?? 0);
  if (!newest || newest <= last) return "up-to-date";
  const tried = Date.parse(String(readJson(path.join(dir, "TRIED.json"))?.at ?? ""));
  if (Number.isFinite(tried) && opts.now.getTime() - tried < HEALTH_RETRY_MINUTES * 60_000) return "recently-tried";
  // The suite log is refreshed (a full run) when it is more than a day old, so the suite area can move without a person.
  let suiteAge = Infinity;
  try { suiteAge = (opts.now.getTime() - fs.statSync(path.join(dir, "suite.log")).mtimeMs) / 3_600_000; } catch { suiteAge = Infinity; }
  opts.spawn(newest, suiteAge > SUITE_REFRESH_HOURS);
  fs.writeFileSync(path.join(dir, "TRIED.json"), `${JSON.stringify({ at: opts.now.toISOString(), pr: newest })}\n`, "utf8");
  return "started";
}
