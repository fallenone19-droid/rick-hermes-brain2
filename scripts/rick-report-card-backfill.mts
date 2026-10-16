/**
 * Grade every landed pull request, save a training example for each, and write the report cards.
 *   tsx scripts/rick-report-card-backfill.mts [--from 540] [--to 681] [--write]
 * Without --write it prints the summary and writes nothing. With --write it stores the cards in the Hermes folder, writes the
 * monthly pages to RickVault/03 Lessons/report-cards/, saves the training examples (outside the repo), and puts each card on its
 * task in the roadmap ledger. A backfill never sends a task back to READY (the doctor does that for new landings only).
 */
import { execFileSync } from "node:child_process";
import { parseInspections, readInspections, writeInspections } from "../src/lib/rick-report-card/inspections";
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

// --seed-audit <file>: store the work grades from the 2026-10-16 audit (rick/quality/audit-2026-10-16-grades.json) so the cards are
// graded on the work. Old process-only cards are re-graded; history is never reopened.
const seedAt = process.argv.indexOf("--seed-audit");
if (seedAt >= 0) {
  const file = process.argv[seedAt + 1] || "rick/quality/audit-2026-10-16-grades.json";
  const rows = parseInspections(JSON.parse(readFileSync(file, "utf8")), "audit-2026-10-16");
  if (process.argv.includes("--write")) console.log(`Seeded ${rows.length} work grades into ${writeInspections(hermes, rows)}`);
  else console.log(`Would seed ${rows.length} work grades (add --write).`);
}

const from = arg("--from", 540), to = arg("--to", 681);
if (!process.argv.includes("--write")) {
  const attempts = new Map<string, number>();
  for (const j of await listWorkerJobs()) attempts.set(j.roadmap_item, (attempts.get(j.roadmap_item) ?? 0) + 1);
  const logFile = path.join(hermes, "rick-loop-doctor", "LOG.txt");
  const cards = buildCards({ gates: readGates(path.join(hermes, "rick-discord-human-gates")), logLines: existsSync(logFile) ? readFileSync(logFile, "utf8").split("\n") : [], attemptsByItem: attempts, commits: readCommits(), inspections: readInspections(hermes), from, to });
  const dist: Record<string, number> = {};
  for (const c of cards) dist[c.grade] = (dist[c.grade] ?? 0) + 1;
  console.log(`Graded ${cards.length} landed pull requests (${from}-${to}):`, JSON.stringify(dist));
  for (const l of rollupLines(rollupByArea([...readCards(hermes), ...cards]))) console.log(" ", l);
  console.log("Dry run: nothing written. Add --write to store the cards, the training examples, the monthly pages and the ledger entries.");
} else {
  const s = await runReportCard({ hermesHome: hermes, vaultDir: vault, from, describe, allowReopen: false });
  console.log("Backfill written:", JSON.stringify(s));
}
