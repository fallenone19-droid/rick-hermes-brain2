/**
 * The doctor's side of the daily hardening test (nightly.ts): decide whether tonight's run is due and start it detached, then report a finished run ONCE in the doctor log
 * and, only when it is worse than the night before, as one silent row in the app's Alerts list (never a phone push). The doctor pass itself does none of the slow work.
 * `spawn` starts the detached run (injected for tests).
 */
import fs from "node:fs";
import path from "node:path";
import { etParts, nightlyDue, nightlyLine, parseNightlyConfig, type NightlyRecord } from "./nightly";

const readText = (file: string): string | null => { try { return fs.readFileSync(file, "utf8"); } catch { return null; } };
const readRecord = (file: string): NightlyRecord | null => {
  const text = readText(file);
  if (!text) return null;
  try {
    const rec = JSON.parse(text.replace(/^﻿/, "")) as NightlyRecord;
    return rec && typeof rec.date === "string" && typeof rec.startedAt === "string" ? rec : null;
  } catch {
    return null;
  }
};

export const nightlyFiles = (hermesHome: string) => {
  const dir = path.join(hermesHome, "rick-health");
  return { dir, last: path.join(dir, "nightly-last.json"), config: path.join(hermesHome, "RICK_NIGHTLY.json"), reported: path.join(dir, "nightly-reported.json"), lock: path.join(dir, "NIGHTLY.lock") };
};

export type NightlyStepResult = "started" | "not-due" | "disabled" | "running";

/**
 * Starts tonight's run when it is due. The start is written down first (a pass a few minutes later sees "started, not finished" and does not start it again; a run that never
 * finished is started again after two hours). The run takes its own lock against a hand-started second run.
 */
export function nightlyStep(opts: { hermesHome: string; now: Date; spawn: (date: string) => void }): NightlyStepResult {
  const f = nightlyFiles(opts.hermesHome);
  const cfg = parseNightlyConfig(readText(f.config));
  if (!cfg.enabled) return "disabled";
  const last = readRecord(f.last);
  if (!nightlyDue(opts.now, cfg, last)) return last && !last.finishedAt && last.date === etParts(opts.now).date ? "running" : "not-due";
  fs.mkdirSync(f.dir, { recursive: true });
  const date = etParts(opts.now).date;
  const start: NightlyRecord = { date, startedAt: opts.now.toISOString(), finishedAt: null, steps: [], coreHealthTotal: last?.coreHealthTotal ?? null, suiteFailingFiles: last?.suiteFailingFiles ?? null, badLicenses: last?.badLicenses ?? [], scannedTo: last?.scannedTo ?? null, worse: [] };
  fs.writeFileSync(f.last, `${JSON.stringify(start, null, 1)}\n`, "utf8");
  opts.spawn(date);
  return "started";
}

/** A finished run that has not been reported yet: the line for the doctor log and, when it is worse, the text of the one silent Alerts row. Marks it reported. */
export function nightlyReport(opts: { hermesHome: string }): { line: string; alert: { key: string; message: string } | null } | null {
  const f = nightlyFiles(opts.hermesHome);
  const rec = readRecord(f.last);
  if (!rec || !rec.finishedAt) return null;
  const done = readText(f.reported);
  try {
    if (done && (JSON.parse(done) as { date?: string; finishedAt?: string }).finishedAt === rec.finishedAt) return null;
  } catch {
    /* an unreadable marker means "not reported": report once more */
  }
  fs.writeFileSync(f.reported, `${JSON.stringify({ date: rec.date, finishedAt: rec.finishedAt })}\n`, "utf8");
  const line = nightlyLine(rec);
  return { line, alert: rec.worse.length ? { key: `nightly-${rec.date}`, message: `The nightly hardening test found something worse: ${rec.worse.slice(0, 3).join("; ")}${rec.worse.length > 3 ? ` (and ${rec.worse.length - 3} more)` : ""}. See CORE HEALTH.md.` } : null };
}
