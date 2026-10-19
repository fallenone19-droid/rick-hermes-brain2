/**
 * The doctor's Core Health step: after a pull request LANDS the score is measured again (a detached run of scripts/rick-core-health.mts),
 * so CORE HEALTH.md is updated after every landed pull request. The script marks the landing done itself after it wrote the page;
 * a try is remembered here so a failing run is retried at most every 30 minutes. `spawn` starts the detached run (injected for tests).
 */
import fs from "node:fs";
import path from "node:path";

export const HEALTH_RETRY_MINUTES = 30;
const readJson = (file: string): Record<string, unknown> | null => { try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch { return null; } };

export const SUITE_REFRESH_HOURS = 24;
export const LOCK_MAX_MINUTES = 90;

export function healthStep(opts: { hermesHome: string; now: Date; consumedPrs: readonly number[]; spawn: (prs: number[], refreshSuite: boolean) => void }): "started" | "up-to-date" | "recently-tried" | "no-baseline" | "running" {
  const dir = path.join(opts.hermesHome, "rick-health");
  // Before the baseline exists there is nothing to compare with: the first measurement is made by hand (--baseline).
  if (!fs.existsSync(path.join(dir, "baseline.json"))) return "no-baseline";
  // One measurement at a time: a full one (the suite, the break tests, the drills) can take far longer than the retry wait.
  const lock = Date.parse(String(readJson(path.join(dir, "RUN.lock"))?.at ?? ""));
  if (Number.isFinite(lock) && opts.now.getTime() - lock < LOCK_MAX_MINUTES * 60_000) return "running";
  // Landings are tracked by identity (the PR numbers already measured), never by a number high-water mark: an older landing that shows up late is still measured.
  const handled = new Set<number>(Array.isArray(readJson(path.join(dir, "STATE.json"))?.handled) ? (readJson(path.join(dir, "STATE.json"))?.handled as unknown[]).map(Number) : []);
  const pending = [...new Set(opts.consumedPrs.filter((n) => Number.isInteger(n) && n > 0 && !handled.has(n)))].sort((x, y) => x - y);
  if (!pending.length) return "up-to-date";
  const tried = Date.parse(String(readJson(path.join(dir, "TRIED.json"))?.at ?? ""));
  if (Number.isFinite(tried) && opts.now.getTime() - tried < HEALTH_RETRY_MINUTES * 60_000) return "recently-tried";
  // The suite log is refreshed (a full run) when it is more than a day old, so the suite area can move without a person.
  let suiteAge = Infinity;
  try { suiteAge = (opts.now.getTime() - fs.statSync(path.join(dir, "suite.log")).mtimeMs) / 3_600_000; } catch { suiteAge = Infinity; }
  opts.spawn(pending, suiteAge > SUITE_REFRESH_HOURS);
  fs.writeFileSync(path.join(dir, "TRIED.json"), `${JSON.stringify({ at: opts.now.toISOString(), prs: pending })}\n`, "utf8");
  return "started";
}

/** Takes the run lock atomically (the file is created only if it does not exist). A lock older than LOCK_MAX_MINUTES is stale and taken over. False when another run holds it. */
export function acquireLock(file: string, now: Date, pid: number): boolean {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(file, "wx");
      fs.writeSync(fd, `${JSON.stringify({ pid, at: now.toISOString() })}\n`);
      fs.closeSync(fd);
      return true;
    } catch (e: unknown) {
      if ((e as NodeJS.ErrnoException)?.code !== "EEXIST") throw e;
      // A lock whose JSON is not written yet (the owner just created the file) is held, not stale: judge by the written time, else by the file's own age.
      let at = Date.parse(String(readJson(file)?.at ?? ""));
      if (!Number.isFinite(at)) { try { at = fs.statSync(file).mtimeMs; } catch { at = NaN; } }
      if (!Number.isFinite(at) || now.getTime() - at < LOCK_MAX_MINUTES * 60_000) return false;
      try { fs.rmSync(file, { force: true }); } catch { return false; }
    }
  }
  return false;
}

/** Removes the lock only when this process owns it, so a run that outlived its lock never deletes the lock of the run that took over. */
export function releaseLock(file: string, pid: number): void {
  try { if (readJson(file)?.pid === pid) fs.rmSync(file, { force: true }); } catch { /* the lock goes stale */ }
}

/** Adds the measured landings to STATE.json (read, union, write back). */
export function markHandled(dir: string, prs: readonly number[], now: Date): void {
  const old = readJson(path.join(dir, "STATE.json"));
  const handled = [...new Set([...(Array.isArray(old?.handled) ? old.handled.map(Number) : []), ...prs])].sort((x, y) => x - y);
  fs.writeFileSync(path.join(dir, "STATE.json"), `${JSON.stringify({ handled, at: now.toISOString() })}\n`, "utf8");
}
