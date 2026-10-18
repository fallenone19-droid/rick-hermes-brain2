/**
 * Calibrate the OpenAI Inspector against the Claude Inspector (Michael 2026-10-18).
 *
 *   npx tsx scripts/rick-inspector-calibrate.mts [--count 10] [--parallel 3] [--budget 15] [--dry-list]
 *
 * Takes the last N pull requests the Claude Inspector graded (the exact patch it graded, same rubric, same pack, pass mark B), has the OpenAI
 * Inspector judge them again WITHOUT saving anything (no verdict file, no queue entry, no report-card grade), and reports agreement: the same
 * pass or fail and a grade within one letter. 8 of 10 agreeing is the bar; the result is written to rick-inspections/openai-calibration.json,
 * which is what lets the OpenAI Inspector take non-core pull requests. What it cost goes to openai-usage.jsonl and counts toward the test cap.
 */
import fs from "node:fs";
import path from "node:path";
import { inspectBeforeGate } from "../src/lib/rick-inspector/gate";
import { openaiInspectorRunner } from "../src/lib/rick-inspector/openai-runner";
import { calibrationPath, CALIBRATION_NEEDED_AGREEMENT, openaiSpentUsd, readOpenAiInspectorConfig, recordOpenAiUsage, verdictsAgree, type Calibration } from "../src/lib/rick-inspector/openai-select";
import { inspectorDir } from "../src/lib/rick-inspector/store";
import { execFileSync } from "node:child_process";
import { isUiPr } from "../src/lib/rick-inspector/ui-check";

const arg = (name: string, d: string) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1]! : d; };
const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const COUNT = Number(arg("count", "10"));
const PARALLEL = Number(arg("parallel", "3"));
const BUDGET = Number(arg("budget", "15"));
const ONLY = arg("only", "").split(",").filter(Boolean).map(Number);
const SHOW = process.argv.includes("--show");

type Job = { hermesHome: string; repoDir: string; headSha: string; pr: number; branch: string; roadmapItem: string; taskText: string; prDescription: string; changedFiles: string[]; redosSoFar: number };
type Verdict = { pr: number; grade: string; model: string; headSha: string; inspectedAt: string };

const dir = inspectorDir(hermes);
const readJson = <T,>(f: string): T | null => { try { return JSON.parse(fs.readFileSync(f, "utf8")) as T; } catch { return null; } };

function candidates(): Array<{ job: Job; claude: Verdict }> {
  const out: Array<{ job: Job; claude: Verdict }> = [];
  for (const name of fs.readdirSync(dir)) {
    const m = /^pr-(\d+)\.json$/.exec(name);
    if (!m) continue;
    const pr = Number(m[1]);
    const latest = readJson<{ latest?: Verdict }>(path.join(dir, name))?.latest;
    const job = readJson<Job>(path.join(dir, "jobs", `pr-${pr}.job.json`));
    // A pull request that changes what Michael sees gets an automatic D when its screenshots are missing (a rule newer than most of these verdicts), so it says nothing about the model: skipped.
    // Only a verdict for EXACTLY the patch the job file describes can be replayed honestly (same files, same description).
    if (!latest || !job || String(job.pr) !== String(pr) || latest.headSha !== job.headSha || String(latest.model).startsWith("openai:") || latest.model === "none" || isUiPr(job.changedFiles)) continue;
    out.push({ job: { ...job, pr, redosSoFar: Number(job.redosSoFar) || 0 }, claude: latest });
  }
  return out.sort((a, b) => b.claude.inspectedAt.localeCompare(a.claude.inspectedAt)).filter((c) => !ONLY.length || ONLY.includes(c.job.pr)).slice(0, COUNT);
}

async function main() {
  const picked = candidates();
  console.log(`CALIBRATION candidates (${picked.length}): ${picked.map((c) => `${c.job.pr}:${c.claude.grade}`).join(" ")}`);
  if (process.argv.includes("--dry-list")) return;
  try { execFileSync("git", ["-C", picked[0]?.job.repoDir ?? "/home/omni/rick-dev", "fetch", "origin", "--quiet"], { timeout: 60_000, stdio: "ignore" }); } catch { /* the heads may already be here */ }
  const config = readOpenAiInspectorConfig(hermes);
  // The test cap ($40 by default) counts calibration too: refuse to start at the cap, and no single run may spend past what is left of it or of this run's budget.
  if (openaiSpentUsd(hermes) >= config.spendCapUsd) { console.log(`CALIBRATION_REFUSED the OpenAI test cap is already reached (about $${openaiSpentUsd(hermes).toFixed(2)} of $${config.spendCapUsd})`); process.exit(3); }
  const runnerFor = () => openaiInspectorRunner({ model: config.model, hermesHome: hermes, maxCostUsd: Math.max(0, Math.min(config.spendCapUsd - openaiSpentUsd(hermes), BUDGET - cost)) });
  const rows: Calibration["rows"] = [];
  let cost = 0;
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      const c = picked[i];
      if (!c) return;
      if (cost >= BUDGET || openaiSpentUsd(hermes) >= config.spendCapUsd || Math.min(config.spendCapUsd - openaiSpentUsd(hermes), BUDGET - cost) <= 0) { console.log(`PR ${c.job.pr}: skipped, the calibration budget ($${BUDGET}) is used`); continue; }
      let usage = { tokensIn: 0, tokensOut: 0, costUsd: 0 };
      const runner = runnerFor();
      const metered = { id: runner.id, run: async (o: Parameters<typeof runner.run>[0]) => { const r = await runner.run(o); if (r.kind === "ok") usage = { tokensIn: r.tokensIn, tokensOut: r.tokensOut, costUsd: r.costUsd ?? 0 }; else if (r.spentUsd) usage = { tokensIn: 0, tokensOut: 0, costUsd: r.spentUsd }; return r; } };
      const decision = await inspectBeforeGate({ ...c.job, changedFiles: c.job.changedFiles, runner: metered, dryRun: true, now: new Date() });
      cost += usage.costUsd;
      if (usage.costUsd) recordOpenAiUsage(hermes, { at: new Date().toISOString(), purpose: "calibration", pr: c.job.pr, model: `openai:${config.model}`, tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, costUsd: usage.costUsd });
      const verdict = "verdict" in decision ? decision.verdict : null;
      if (SHOW && verdict) console.log(`  WRONG: ${verdict.wrong.slice(0, 6).join(" || ")}\n  RAN: ${verdict.ran.slice(0, 10).join(" || ")}\n  DENIALS: ${verdict.denials.join(" || ")}\n  TOKENS: ${verdict.tokensIn} in / ${verdict.tokensOut} out`);
      const openai = verdict?.grade ?? `none (${decision.kind}${"detail" in decision ? `: ${String(decision.detail).slice(0, 80)}` : ""})`;
      const match = verdict ? verdictsAgree(c.claude.grade, verdict.grade) : false;
      rows.push({ pr: c.job.pr, claude: c.claude.grade, openai, match });
      console.log(`PR ${c.job.pr}: Claude ${c.claude.grade}, OpenAI ${openai}, ${match ? "AGREE" : "DISAGREE"} ($${usage.costUsd.toFixed(2)})`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, PARALLEL) }, worker));
  rows.sort((a, b) => a.pr - b.pr);
  const agreed = rows.filter((r) => r.match).length;
  const result: Calibration = { at: new Date().toISOString(), agreed, of: rows.length, passed: rows.length >= COUNT && agreed >= CALIBRATION_NEEDED_AGREEMENT, model: config.model, costUsd: Math.round(cost * 100) / 100, rows };
  // A look at one or two pull requests (--only) is a diagnosis, not a calibration: it never replaces the saved result.
  if (!ONLY.length) fs.writeFileSync(calibrationPath(hermes), `${JSON.stringify(result, null, 1)}\n`, "utf8");
  console.log(`CALIBRATION RESULT: ${agreed} of ${rows.length} agree (8 needed): ${result.passed ? "PASSED" : "NOT PASSED"}. OpenAI cost this run about $${result.costUsd}; test total about $${openaiSpentUsd(hermes)}.`);
}
main().catch((e) => { console.error(`CALIBRATION_FAILED ${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
