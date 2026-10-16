/**
 * Grade every landed pull request, save a training example for each, and write the report cards.
 *   tsx scripts/rick-report-card-backfill.mts [--from 540] [--to 681] [--write]
 * Without --write it prints the summary and writes nothing. With --write it stores the cards in the Hermes folder, writes the
 * monthly pages to RickVault/03 Lessons/report-cards/, saves the training examples (outside the repo), and puts each card on its
 * task in the roadmap ledger. A backfill never sends a task back to READY (the doctor does that for new landings only).
 */
import { execFileSync } from "node:child_process";
import { readCards, rollupLines } from "../src/lib/rick-report-card/store";
import { buildCards } from "../src/lib/rick-report-card/build";
import { readCommits, readGates, runReportCard } from "../src/lib/rick-report-card/run";
import { rollupByArea } from "../src/lib/rick-report-card/grade";
import { listWorkerJobs } from "../src/lib/rick-worker-orchestrator/worker-job-store";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";

const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const vault = process.env.RICK_VAULT_REPORT_CARDS || "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/03 Lessons/report-cards";
const arg = (name: string, d: number) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? Number(process.argv[i + 1]) : d;
};
const describe = (pr: number): string => {
  try {
    return execFileSync("/home/omni/.local/bin/origin", ["pr", "view", String(pr)], { encoding: "utf8", timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }).slice(0, 8000);
  } catch {
    return "";
  }
};

const from = arg("--from", 540), to = arg("--to", 681);
if (!process.argv.includes("--write")) {
  const attempts = new Map<string, number>();
  for (const j of await listWorkerJobs()) attempts.set(j.roadmap_item, (attempts.get(j.roadmap_item) ?? 0) + 1);
  const logFile = path.join(hermes, "rick-loop-doctor", "LOG.txt");
  const cards = buildCards({ gates: readGates(path.join(hermes, "rick-discord-human-gates")), logLines: existsSync(logFile) ? readFileSync(logFile, "utf8").split("\n") : [], attemptsByItem: attempts, commits: readCommits(), from, to });
  const dist: Record<string, number> = {};
  for (const c of cards) dist[c.grade] = (dist[c.grade] ?? 0) + 1;
  console.log(`Graded ${cards.length} landed pull requests (${from}-${to}):`, JSON.stringify(dist));
  for (const l of rollupLines(rollupByArea([...readCards(hermes), ...cards]))) console.log(" ", l);
  console.log("Dry run: nothing written. Add --write to store the cards, the training examples, the monthly pages and the ledger entries.");
} else {
  const s = await runReportCard({ hermesHome: hermes, vaultDir: vault, from, describe, allowReopen: false });
  console.log("Backfill written:", JSON.stringify(s));
}
