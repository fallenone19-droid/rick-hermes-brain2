import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadTaskLedger, reopenForQuality, saveTaskLedger } from "../rick-worker-orchestrator/task-state";
import { listWorkerJobs } from "../rick-worker-orchestrator/worker-job-store";
import { gateTaskOutcome, type CommitLike } from "./build";
import { readInspections } from "./inspections";
import { planFailedCaptures, planLandings, type GateWithSummary } from "./pipeline";
import { mergeCards, readCards, writeCards, writeMonthPages } from "./store";
import { dropNegativeCapture, readCapturedPrs, recordRefusal, saveExample } from "./training";

export type RunSummary = { graded: number; examples: number; refusals: number; reopened: string[]; escalated: string[]; ledgerCards: number };

export function readGates(gateDir: string): GateWithSummary[] {
  return readdirSync(gateDir)
    .filter((n) => n.endsWith(".json"))
    .map((n) => {
      try {
        return JSON.parse(readFileSync(path.join(gateDir, n), "utf8").replace(/^﻿/, "")) as GateWithSummary;
      } catch {
        return null;
      }
    })
    .filter((g): g is GateWithSummary => Boolean(g));
}

export function readCommits(cwd = process.cwd()): CommitLike[] {
  try {
    const out = execFileSync("git", ["log", "origin/main", "--format=%x1e%cI%x1f%s%x1f%b", "-n", "2000"], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    return out.split("\x1e").filter(Boolean).map((r) => {
      const [committedAt, subject, body] = r.split("\x1f");
      return { committedAt: committedAt!.trim(), subject: subject ?? "", body: body ?? "" };
    });
  } catch {
    return [];
  }
}

function gatesByPr(gates: readonly GateWithSummary[]): Map<number, GateWithSummary[]> {
  const byPr = new Map<number, GateWithSummary[]>();
  for (const g of gates) {
    const pr = Number(g.pr_number);
    if (!Number.isInteger(pr)) continue;
    byPr.set(pr, [...(byPr.get(pr) ?? []), g]);
  }
  return byPr;
}

/**
 * Grade new landings, save their training examples, put the cards on their tasks, and apply the quality gate.
 * Also captures failed tasks (never landed) as negative examples, capped per pass.
 * `allowReopen` is ignored (treated as false) when no cards are stored yet: the first run is a backfill and must not reopen history.
 */
export async function runReportCard(opts: {
  hermesHome: string;
  vaultDir: string;
  gateDir?: string;
  from?: number;
  /** At most this many new cards per run, oldest first (the doctor keeps a pass short). */
  maxNew?: number;
  describe: (pr: number) => string;
  allowReopen: boolean;
  cwd?: string;
  now?: Date;
}): Promise<RunSummary> {
  const stored = readCards(opts.hermesHome);
  const gateDir = opts.gateDir ?? path.join(opts.hermesHome, "rick-discord-human-gates");
  const gates = readGates(gateDir);
  const logLines = existsSync(path.join(opts.hermesHome, "rick-loop-doctor", "LOG.txt"))
    ? readFileSync(path.join(opts.hermesHome, "rick-loop-doctor", "LOG.txt"), "utf8").split("\n")
    : [];
  const attemptsByItem = new Map<string, number>();
  for (const j of await listWorkerJobs()) attemptsByItem.set(j.roadmap_item, (attemptsByItem.get(j.roadmap_item) ?? 0) + 1);
  const ledger = await loadTaskLedger();
  const byPr = gatesByPr(gates);
  for (const [pr, gs] of byPr) {
    const outcome = gateTaskOutcome(gs);
    if (outcome === "landed" || outcome === "pending") dropNegativeCapture(opts.hermesHome, pr);
  }
  const plan = planLandings({
    gates,
    logLines,
    attemptsByItem,
    commits: readCommits(opts.cwd),
    inspections: readInspections(opts.hermesHome),
    storedPrs: new Set(stored.map((c) => c.pr)),
    storedWorkPrs: new Set(stored.filter((c) => c.basis === "work").map((c) => c.pr)),
    tasks: ledger.tasks,
    describe: opts.describe,
    allowReopen: opts.allowReopen && stored.length > 0,
    from: opts.from,
    maxNew: opts.maxNew,
    now: opts.now,
  });
  const capturedPrs = readCapturedPrs(opts.hermesHome);
  const failedPlan = planFailedCaptures({
    gates,
    logLines,
    attemptsByItem,
    tasks: ledger.tasks,
    capturedPrs,
    describe: opts.describe,
    from: opts.from,
    maxNew: opts.maxNew,
    now: opts.now,
  });
  const summary: RunSummary = {
    graded: plan.newCards.length,
    examples: 0,
    refusals: plan.exampleRefusals.length + failedPlan.exampleRefusals.length,
    reopened: [],
    escalated: [],
    ledgerCards: 0,
  };
  const hasLandings = plan.newCards.length > 0;
  const hasFailedWork = failedPlan.examples.length > 0 || failedPlan.exampleRefusals.length > 0;
  if (!hasLandings && !hasFailedWork) return summary;

  if (hasLandings) {
    const cards = mergeCards(stored, plan.newCards);
    const rollup = writeCards(opts.hermesHome, cards, opts.now);
    writeMonthPages(opts.vaultDir, cards, rollup);
    for (const c of plan.newCards) dropNegativeCapture(opts.hermesHome, c.pr);
    for (const ex of plan.examples) {
      saveExample(opts.hermesHome, ex);
      summary.examples += 1;
    }
    for (const r of plan.exampleRefusals) recordRefusal(opts.hermesHome, r.pr, r.reason, opts.now);
    const fresh = await loadTaskLedger();
    for (const t of fresh.tasks) {
      const mine = cards.filter((c) => c.roadmapItem === t.roadmap_item).sort((a, b) => b.pr - a.pr)[0];
      if (!mine) continue;
      t.report_card = { pr: mine.pr, grade: mine.grade, score: mine.score, did_well: mine.didWell, improve: mine.improve, at: (opts.now ?? new Date()).toISOString() };
      summary.ledgerCards += 1;
    }
    if (summary.ledgerCards) await saveTaskLedger(fresh);
    for (const q of plan.quality) {
      await reopenForQuality(q.taskId, q.notes, q.kind);
      (q.kind === "reopen" ? summary.reopened : summary.escalated).push(q.roadmapItem);
    }
  }

  for (const ex of failedPlan.examples) {
    saveExample(opts.hermesHome, ex);
    summary.examples += 1;
  }
  for (const r of failedPlan.exampleRefusals) recordRefusal(opts.hermesHome, r.pr, r.reason, opts.now);

  return summary;
}
