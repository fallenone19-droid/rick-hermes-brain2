/**
 * Grade every landed pull request and write the report cards.
 *   tsx scripts/rick-report-card-backfill.mts [--from 540] [--to 681] [--write]
 * Without --write it prints the summary and writes nothing. With --write it stores the cards in the Hermes folder, writes the
 * monthly pages to RickVault/03 Lessons/report-cards/, and puts each card on its task in the roadmap ledger (nothing else in
 * the ledger changes).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildCards, type CommitLike, type GateLike } from "../src/lib/rick-report-card/build";
import { mergeCards, readCards, rollupLines, writeCards, writeMonthPages } from "../src/lib/rick-report-card/store";
import { loadTaskLedger, saveTaskLedger } from "../src/lib/rick-worker-orchestrator/task-state";
import { listWorkerJobs } from "../src/lib/rick-worker-orchestrator/worker-job-store";

const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const vault = process.env.RICK_VAULT_REPORT_CARDS || "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/03 Lessons/report-cards";
const arg = (name: string, d: number) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? Number(process.argv[i + 1]) : d;
};

export async function collect(from: number, to: number) {
  const gateDir = process.env.RICK_DISCORD_HUMAN_GATE_DIR || path.join(hermes, "rick-discord-human-gates");
  const gates: GateLike[] = readdirSync(gateDir)
    .filter((n) => n.endsWith(".json"))
    .map((n) => {
      try {
        return JSON.parse(readFileSync(path.join(gateDir, n), "utf8").replace(/^﻿/, "")) as GateLike;
      } catch {
        return null;
      }
    })
    .filter((g): g is GateLike => Boolean(g));
  const logFile = path.join(hermes, "rick-loop-doctor", "LOG.txt");
  const logLines = existsSync(logFile) ? readFileSync(logFile, "utf8").split("\n") : [];
  const attemptsByItem = new Map<string, number>();
  for (const j of await listWorkerJobs()) attemptsByItem.set(j.roadmap_item, (attemptsByItem.get(j.roadmap_item) ?? 0) + 1);
  let commits: CommitLike[] = [];
  try {
    const out = execFileSync("git", ["log", "origin/main", "--format=%x1e%cI%x1f%s%x1f%b", "-n", "2000"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    commits = out.split("\x1e").filter(Boolean).map((r) => {
      const [committedAt, subject, body] = r.split("\x1f");
      return { committedAt: committedAt!.trim(), subject: subject ?? "", body: body ?? "" };
    });
  } catch {
    /* no git history: follow-up fixes are then simply not detected */
  }
  return buildCards({ gates, logLines, attemptsByItem, commits, from, to });
}

async function main() {
  const from = arg("--from", 540), to = arg("--to", 681);
  const fresh = await collect(from, to);
  const cards = mergeCards(readCards(hermes), fresh);
  const dist: Record<string, number> = {};
  for (const c of fresh) dist[c.grade] = (dist[c.grade] ?? 0) + 1;
  console.log(`Graded ${fresh.length} landed pull requests (${from}-${to}):`, JSON.stringify(dist));
  const { rollupByArea } = await import("../src/lib/rick-report-card/grade");
  for (const l of rollupLines(rollupByArea(cards))) console.log(" ", l);
  if (!process.argv.includes("--write")) {
    console.log("Dry run: nothing written. Add --write to store the cards, the monthly pages and the ledger entries.");
    return;
  }
  const rollup = writeCards(hermes, cards);
  const pages = writeMonthPages(vault, cards, rollup);
  console.log("Wrote", pages.join(", "));
  const ledger = await loadTaskLedger();
  let n = 0;
  for (const t of ledger.tasks) {
    const mine = cards.filter((c) => c.roadmapItem === t.roadmap_item).sort((a, b) => b.pr - a.pr)[0];
    if (!mine) continue;
    t.report_card = { pr: mine.pr, grade: mine.grade, score: mine.score, did_well: mine.didWell, improve: mine.improve, at: new Date().toISOString() };
    n += 1;
  }
  if (n) await saveTaskLedger(ledger);
  console.log(`Put report cards on ${n} tasks in the ledger.`);
}

if (process.argv[1] && /rick-report-card-backfill/.test(process.argv[1])) await main();
