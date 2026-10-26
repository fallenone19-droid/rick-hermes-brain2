/**
 * First-try pass report: how often a pull request passes the Inspector the first time, per lane (who built it).
 * Built only from what the Inspector already keeps: usage.jsonl (one line per verdict) and the branch name in pr-N.json.
 * First-try pass = the EARLIEST verdict saved for the pull request is PASS (B or better). Read-only: it writes nothing.
 * The lane comes from the branch: claude/ and loop- (Claude Code), cursor/ (Cursor workers), local/ (the local workers pilot), anything else is "other".
 * Not the same number as src/lib/rick-test-report/test-report.ts firstTryRate: that one counts per ROADMAP ITEM (the item's first inspection ever, whichever pull request it was),
 * this one counts per PULL REQUEST and splits by lane, so two pull requests for one item count twice here and once there. Both are right for their question; the report says so.
 */
import fs from "node:fs";
import path from "node:path";
import { inspectorDir } from "./store";

export type Lane = "claude-code" | "cursor" | "local" | "other";
export const LANES: readonly Lane[] = ["claude-code", "cursor", "local", "other"];

export type Round = { verdict: "PASS" | "FAIL"; inspectedAt: string; costUsd: number | null };
export type PrRounds = { pr: number; branch: string; lane: Lane; rounds: Round[] };
export type LaneStats = { prs: number; firstTryPass: number; firstTryPct: number; endedPass: number; meanRounds: number; meanCostUsd: number };
export type FirstTryReport = { since: string | null; skippedLines: number; lanes: Record<Lane, LaneStats>; total: LaneStats };

export function laneOf(branch: string): Lane {
  const b = String(branch ?? "").trim();
  if (/^local\//.test(b)) return "local";
  if (/^cursor\//.test(b)) return "cursor";
  if (/^claude\//.test(b) || /^loop[-/]/.test(b)) return "claude-code";
  return "other";
}

const readJson = <T,>(file: string): T | null => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")) as T;
  } catch {
    return null;
  }
};

/** The branch of a pull request: the saved verdict file first, the inspection job file second, empty when neither is there. */
function branchOf(hermesHome: string, pr: number): string {
  const dir = inspectorDir(hermesHome);
  const verdict = readJson<{ latest?: { branch?: string }; history?: Array<{ branch?: string }> }>(path.join(dir, `pr-${pr}.json`));
  const fromVerdict = verdict?.latest?.branch ?? verdict?.history?.[0]?.branch;
  if (fromVerdict) return String(fromVerdict);
  return String(readJson<{ branch?: string }>(path.join(dir, "jobs", `pr-${pr}.job.json`))?.branch ?? "");
}

export type UsageLog = { exists: boolean; skipped: number; rows: Array<{ pr: number; inspectedAt: string; verdict: string; costUsd?: number | null }> };

/** usage.jsonl read line by line: one broken line (a half-written last line, say) is skipped and counted, never allowed to empty the report. */
export function readUsageLog(hermesHome: string): UsageLog {
  const file = path.join(inspectorDir(hermesHome), "usage.jsonl");
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return { exists: false, skipped: 0, rows: [] };
  }
  const rows: UsageLog["rows"] = [];
  let skipped = 0;
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    try {
      const row = JSON.parse(raw);
      if (row && typeof row === "object" && !Array.isArray(row)) rows.push(row);
      else skipped += 1;
    } catch {
      skipped += 1;
    }
  }
  return { exists: true, skipped, rows };
}

/** Every pull request with at least one verdict, its rounds oldest first. A usage line without a time or a verdict is ignored. */
export function readPrRounds(hermesHome: string, log: UsageLog = readUsageLog(hermesHome)): PrRounds[] {
  const byPr = new Map<number, Round[]>();
  for (const u of log.rows) {
    if (!Number.isFinite(u.pr) || !u.inspectedAt || (u.verdict !== "PASS" && u.verdict !== "FAIL")) continue;
    const list = byPr.get(u.pr) ?? [];
    list.push({ verdict: u.verdict as "PASS" | "FAIL", inspectedAt: String(u.inspectedAt), costUsd: typeof u.costUsd === "number" ? u.costUsd : null });
    byPr.set(u.pr, list);
  }
  return [...byPr.entries()]
    .map(([pr, rounds]) => {
      const branch = branchOf(hermesHome, pr);
      return { pr, branch, lane: laneOf(branch), rounds: rounds.sort((a, b) => a.inspectedAt.localeCompare(b.inspectedAt)) };
    })
    .sort((a, b) => a.pr - b.pr);
}

const pct = (a: number, b: number) => (b === 0 ? 0 : Math.round((100 * a) / b));
const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length);

function statsOf(prs: PrRounds[]): LaneStats {
  const firstTryPass = prs.filter((p) => p.rounds[0]!.verdict === "PASS").length;
  return {
    prs: prs.length,
    firstTryPass,
    firstTryPct: pct(firstTryPass, prs.length),
    endedPass: prs.filter((p) => p.rounds[p.rounds.length - 1]!.verdict === "PASS").length,
    meanRounds: Math.round(mean(prs.map((p) => p.rounds.length)) * 100) / 100,
    meanCostUsd: Math.round(mean(prs.map((p) => p.rounds.reduce((s, r) => s + (r.costUsd ?? 0), 0))) * 100) / 100,
  };
}

/** `since` (YYYY-MM-DD) keeps only pull requests whose FIRST verdict is on or after that day. */
export function firstTryReport(prs: PrRounds[], opts: { since?: string; skippedLines?: number } = {}): FirstTryReport {
  const kept = prs.filter((p) => p.rounds.length > 0 && (!opts.since || p.rounds[0]!.inspectedAt.slice(0, 10) >= opts.since));
  const lanes = Object.fromEntries(LANES.map((l) => [l, statsOf(kept.filter((p) => p.lane === l))])) as Record<Lane, LaneStats>;
  return { since: opts.since ?? null, skippedLines: opts.skippedLines ?? 0, lanes, total: statsOf(kept) };
}

const LABEL: Record<Lane, string> = { "claude-code": "Claude Code", cursor: "Cursor workers", local: "Local workers", other: "Other" };

/** Plain English for Michael: one line per lane that has any pull request. */
export function renderFirstTryReport(r: FirstTryReport): string {
  const lines = [`First-try pass rate${r.since ? ` (pull requests first inspected since ${r.since})` : ""}: how often the Inspector's FIRST verdict is a pass.`, ""];
  for (const l of LANES) {
    const s = r.lanes[l];
    if (s.prs === 0) continue;
    lines.push(`- ${LABEL[l]}: ${s.firstTryPct}% first-try (${s.firstTryPass} of ${s.prs}); ${s.endedPass} ended with a pass; on average ${s.meanRounds} Inspector rounds per pull request, about $${s.meanCostUsd.toFixed(2)} of Inspector cost per pull request (Claude's own estimate).`);
  }
  if (r.total.prs === 0) lines.push("- No inspected pull requests yet.");
  else lines.push("", `All lanes: ${r.total.firstTryPct}% first-try (${r.total.firstTryPass} of ${r.total.prs}).`);
  lines.push("", "Counted per pull request. The weekly test report counts per roadmap item, so the two numbers can differ for the same days.");
  if (r.skippedLines > 0) lines.push(`${r.skippedLines} unreadable line${r.skippedLines === 1 ? "" : "s"} in usage.jsonl skipped.`);
  return lines.join("\n");
}
