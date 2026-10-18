/**
 * "If nothing passes in the first 3 hours, one notice with grades and reasons; keep running." (Michael 2026-10-18)
 * Pure decision plus the small file work for the doctor. The notice is ONE row in the Rick app's Alerts list (never repeated), and the test keeps running.
 */
import fs from "node:fs";
import path from "node:path";
import { applyAppAlerts, readAppAlertInbox, writeAppAlertInbox } from "../../../scripts/rick-app-alerts.mjs";

export const NO_PASS_AFTER_HOURS = 3;
export type TryRow = { item: string; grade: string; inspectedAt: string; reason: string; inspector: string };

const PASS = new Set(["A", "B"]);
const t = (iso: string) => Date.parse(iso);

/** The message, or null when it is not time, something passed, or nothing was inspected at all (then there is nothing to say yet). */
export function noPassMessage(startIso: string, now: Date, tries: readonly TryRow[]): string | null {
  const start = t(startIso);
  if (!Number.isFinite(start) || now.getTime() < start + NO_PASS_AFTER_HOURS * 3_600_000) return null;
  const since = tries.filter((r) => t(r.inspectedAt) >= start && t(r.inspectedAt) <= now.getTime());
  if (since.some((r) => PASS.has(r.grade))) return null;
  if (!since.length) return `The test has run ${NO_PASS_AFTER_HOURS} hours and no pull request has been inspected yet, so nothing has passed. Rick keeps running.\nOpen Workers to see what each worker is doing.`;
  const lines = since.slice(-6).map((r) => `${r.item.replace(/^michael-/, "").slice(0, 40)}: ${r.grade} (${r.inspector.startsWith("openai:") ? "OpenAI" : "Claude"}): ${r.reason.slice(0, 110)}`);
  return `Nothing has passed in the first ${NO_PASS_AFTER_HOURS} hours of the test (${since.length} inspection${since.length === 1 ? "" : "s"}, none B or better). Rick keeps running.\n${lines.join("\n")}`;
}

export function readTries(hermesHome: string): TryRow[] {
  const dir = path.join(hermesHome, "rick-inspections");
  const out: TryRow[] = [];
  let names: string[] = [];
  try { names = fs.readdirSync(dir); } catch { return out; }
  for (const name of names) {
    if (!/^pr-\d+\.json$/.test(name)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as { history?: Array<{ roadmapItem?: string; grade?: string; inspectedAt?: string; wrong?: string[]; model?: string }> };
      for (const v of raw.history ?? []) out.push({ item: String(v.roadmapItem ?? ""), grade: String(v.grade ?? ""), inspectedAt: String(v.inspectedAt ?? ""), reason: String(v.wrong?.[0] ?? "").replace(/\s+/g, " "), inspector: String(v.model ?? "") });
    } catch { /* skip */ }
  }
  return out.sort((a, b) => a.inspectedAt.localeCompare(b.inspectedAt));
}

/** The doctor's step: at most one notice per test (a marker file records it). Returns the log line or "". Never throws. */
export function noPassStep(hermesHome: string, now: Date, env: NodeJS.ProcessEnv = process.env): string {
  try {
    const marker = path.join(hermesHome, "rick-test", "NO_PASS_NOTICE.json");
    let mode: { started_at?: string } | null = null;
    try { mode = JSON.parse(fs.readFileSync(path.join(hermesHome, "RICK_TEST_MODE.json"), "utf8").replace(/^﻿/, "")); } catch { return ""; }
    const start = String(mode?.started_at ?? "");
    try { if (JSON.parse(fs.readFileSync(marker, "utf8")).start === start) return ""; } catch { /* not sent yet */ }
    const message = noPassMessage(start, now, readTries(hermesHome));
    if (!message) return "";
    writeAppAlertInbox(hermesHome, applyAppAlerts(readAppAlertInbox(hermesHome, env), [{ kind: "alert", key: "test-no-pass", title: "Rick", message }], now), env);
    fs.mkdirSync(path.dirname(marker), { recursive: true });
    fs.writeFileSync(marker, `${JSON.stringify({ start, at: now.toISOString() })}\n`, "utf8");
    return "Nothing has passed in the first 3 hours of the test: one notice was written to the Alerts list.";
  } catch {
    return "";
  }
}
