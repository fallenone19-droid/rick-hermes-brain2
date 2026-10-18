/**
 * The doctor's Core Health step: after a pull request LANDS the score is measured again (a detached run of scripts/rick-core-health.mts),
 * so CORE HEALTH.md is updated after every landed pull request. The script marks the landing done itself after it wrote the page;
 * a try is remembered here so a failing run is retried at most every 30 minutes. `spawn` starts the detached run (injected for tests).
 */
import fs from "node:fs";
import path from "node:path";

export const HEALTH_RETRY_MINUTES = 30;
const readJson = (file: string): any => { try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch { return null; } };

export function healthStep(opts: { hermesHome: string; now: Date; consumedPrs: readonly number[]; spawn: (pr: number) => void }): "started" | "up-to-date" | "recently-tried" | "no-baseline" {
  const dir = path.join(opts.hermesHome, "rick-health");
  // Before the baseline exists there is nothing to compare with: the first measurement is made by hand (--baseline).
  if (!fs.existsSync(path.join(dir, "baseline.json"))) return "no-baseline";
  const newest = Math.max(0, ...opts.consumedPrs.filter((n) => Number.isFinite(n)));
  const last = Number(readJson(path.join(dir, "STATE.json"))?.lastPr ?? 0);
  if (!newest || newest <= last) return "up-to-date";
  const tried = Date.parse(String(readJson(path.join(dir, "TRIED.json"))?.at ?? ""));
  if (Number.isFinite(tried) && opts.now.getTime() - tried < HEALTH_RETRY_MINUTES * 60_000) return "recently-tried";
  opts.spawn(newest);
  fs.writeFileSync(path.join(dir, "TRIED.json"), `${JSON.stringify({ at: opts.now.toISOString(), pr: newest })}\n`, "utf8");
  return "started";
}
