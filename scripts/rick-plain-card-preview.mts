#!/usr/bin/env npx tsx
/**
 * Preview the plain-English card for real pull requests. Writes nothing and creates no gate.
 * Usage: tsx scripts/rick-plain-card-preview.mts 545 546 547
 */
import { execFileSync } from "node:child_process";
import { loadSupervisorKey } from "../src/lib/rick-loop-doctor/supervisor-access";
import { classifyRiskFloor, parseChangedFilesFromDiff, renderPlainCardText } from "../src/lib/rick-discord-human-gate/plain-card";
import { writePlainCard } from "../src/lib/rick-development-supervisor/plain-card-writer";

const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const key = loadSupervisorKey(process.env, hermes);
const origin = process.env.RICK_ORIGIN_BIN || "/home/omni/.local/bin/origin";
console.log(`SUPERVISOR_KEY=${key}`);

for (const arg of process.argv.slice(2)) {
  const pr = Number(arg);
  const diff = execFileSync(origin, ["pr", "diff", String(pr)], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 60_000 });
  const view = execFileSync(origin, ["pr", "view", String(pr)], { encoding: "utf8", timeout: 60_000 });
  const title = (view.split("\n").find((l) => /title/i.test(l)) || view.split("\n")[0] || "").replace(/^\s*title:\s*/i, "").trim();
  const files = parseChangedFilesFromDiff(diff);
  const floor = classifyRiskFloor(files, diff);
  console.log(`\n===== PR ${pr}: ${title}`);
  console.log(`files touched: ${files.length}; deterministic floor: ${floor.risk}${floor.reasons.length ? ` (${floor.reasons.join("; ")})` : ""}`);
  const out = await writePlainCard({ stageId: `pr-${pr}`, goal: title, supervisorSummary: title, changedFiles: files, exactDiff: diff, floor });
  if (out.ok) {
    console.log(`attempts: ${out.attempts}; written by: ${out.card.written_by} (${out.card.model})`);
    console.log(renderPlainCardText(out.card));
  } else {
    console.log(`NO CARD after ${out.attempts} attempt(s): ${out.problems.join(" | ")}`);
  }
}
