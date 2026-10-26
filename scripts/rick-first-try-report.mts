#!/usr/bin/env -S npx tsx
/**
 * First-try pass rate per lane, from the Inspector's own history (read-only).
 *   npx tsx scripts/rick-first-try-report.mts [--hermes <dir>] [--since YYYY-MM-DD] [--json]
 * Prints a plain-English report (or the numbers as JSON). Writes nothing.
 */
import path from "node:path";
import { firstTryReport, readPrRounds, readUsageLog, renderFirstTryReport } from "../src/lib/rick-inspector/first-try";
import { readEscalations } from "../src/lib/rick-local-worker/joblog";
import { renderEscalations } from "../src/lib/rick-local-worker/report";

const argv = process.argv.slice(2);
const arg = (name: string): string | null => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};
const hermes = path.resolve(arg("--hermes") || process.env.HERMES_HOME || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "hermes") : "/mnt/c/Users/falle/AppData/Local/hermes"));
const since = arg("--since") ?? undefined;
if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) {
  console.log("FIRST_TRY_REPORT=FAIL --since must look like 2026-10-19");
  process.exit(1);
}
const log = readUsageLog(hermes);
if (!log.exists) {
  console.log(`FIRST_TRY_REPORT=FAIL no usage.jsonl at ${path.join(hermes, "rick-inspections", "usage.jsonl")} (wrong --hermes folder, or the Inspector has not run here)`);
  // a hand-off to Claude Code must not stay hidden because the Inspector log is missing
  console.log(`\n${renderEscalations(readEscalations(hermes))}`);
  process.exit(1);
}
const report = firstTryReport(readPrRounds(hermes, log), { since, skippedLines: log.skipped });
const escalations = readEscalations(hermes);
console.log(argv.includes("--json") ? JSON.stringify({ ...report, localEscalations: escalations }, null, 1) : `${renderFirstTryReport(report)}\n\n${renderEscalations(escalations)}`);
