/**
 * The doctor's report step: is a report due, was one tried in the last 30 minutes, and if it is time, start the detached script.
 * The script itself marks the report done after it wrote Michael's copy; a try is remembered here so a failing script is retried at most
 * every 30 minutes. `spawn` starts the detached script (injected, so this is tested without starting anything).
 */
import fs from "node:fs";
import path from "node:path";
import { NO_REPORT_YET, reportDue, testWindow, type ReportState } from "./schedule";

export const RETRY_MINUTES = 30;
const readJson = (file: string): any => { try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); } catch { return null; } };

export function reportStep(opts: { hermesHome: string; now: Date; spawn: (kind: "morning" | "final") => void }): "started" | "not-due" | "recently-tried" {
  const dir = path.join(opts.hermesHome, "rick-test");
  const state: ReportState = { ...NO_REPORT_YET, ...(readJson(path.join(dir, "REPORT_STATE.json")) ?? {}) };
  const due = reportDue(opts.now, testWindow(readJson(path.join(opts.hermesHome, "RICK_TEST_MODE.json"))), state);
  if (!due) return "not-due";
  const tried = Date.parse(String(readJson(path.join(dir, "REPORT_TRIED.json"))?.at ?? ""));
  if (Number.isFinite(tried) && opts.now.getTime() - tried < RETRY_MINUTES * 60_000) return "recently-tried";
  fs.mkdirSync(dir, { recursive: true });
  opts.spawn(due);
  fs.writeFileSync(path.join(dir, "REPORT_TRIED.json"), `${JSON.stringify({ at: opts.now.toISOString(), kind: due })}\n`, "utf8");
  return "started";
}
