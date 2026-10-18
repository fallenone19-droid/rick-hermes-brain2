/**
 * The one-day routing test report: job type, model, estimated cost, Inspector grade, per launch since a start time.
 *   npx tsx scripts/rick-model-routing-report.mts [--since 2026-10-17T18:00:00Z]
 */
import fs from "node:fs";
import path from "node:path";
import { MODELS } from "../src/lib/rick-worker-orchestrator/model-routing";
import { creditLine } from "../src/lib/rick-worker-orchestrator/credit-line";

const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const jobsDir = process.env.RICK_WORKER_JOBS_DIR || "/home/omni/rick-hermes-brain2/.hermes/development/worker-jobs";
const sinceArg = process.argv.indexOf("--since");
const since = Date.parse(sinceArg >= 0 ? process.argv[sinceArg + 1] : "1970-01-01T00:00:00Z");
const usd = (n: number) => `$${n.toFixed(2)}`;

type Job = { worker_job_id: string; roadmap_item: string; worker_adapter: string; state: string; created_at: string; attempt: number; result_metadata?: { cursor_model?: string; cursor_job_type?: string; cursor_est_cost_usd?: number | null; cursor_model_reason?: string; pr_number?: number } | null };
const jobs: Job[] = fs.readdirSync(jobsDir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(jobsDir, f), "utf8")) as Job).filter((j) => j.worker_adapter === "cursor-cloud" && Date.parse(j.created_at) >= since).sort((a, b) => a.created_at.localeCompare(b.created_at));

function grade(pr: number | undefined): string {
  if (!pr) return "-";
  try {
    const v = JSON.parse(fs.readFileSync(path.join(hermes, "rick-inspections", `pr-${pr}.json`), "utf8")) as { history?: Array<{ grade: string }>; latest?: { grade: string } };
    const all = (v.history ?? []).map((h) => h.grade);
    return all.length > 1 ? `${all.at(-1)} (tries: ${all.join(",")})` : (v.latest?.grade ?? "-");
  } catch {
    return "not inspected";
  }
}

console.log("| Launched | Task | Job type | Model | Why | Est. cost | PR | Inspector grade | State |");
console.log("|---|---|---|---|---|---|---|---|---|");
const byType: Record<string, { n: number; usd: number; grades: string[] }> = {};
let total = 0;
for (const j of jobs) {
  const m = j.result_metadata ?? {};
  const cost = Number(m.cursor_est_cost_usd) > 0 ? Number(m.cursor_est_cost_usd) : 0.5;
  const g = grade(m.pr_number);
  total += cost;
  const k = `${m.cursor_job_type ?? "unrouted"} / ${m.cursor_model ?? "?"}`;
  byType[k] = { n: (byType[k]?.n ?? 0) + 1, usd: (byType[k]?.usd ?? 0) + cost, grades: [...(byType[k]?.grades ?? []), g.charAt(0)] };
  console.log(`| ${j.created_at.slice(5, 16).replace("T", " ")} | ${j.roadmap_item.replace(/^michael-/, "").slice(0, 40)} | ${m.cursor_job_type ?? "unrouted"} | ${m.cursor_model ?? "?"} | ${m.cursor_model_reason ?? "-"} | ${usd(cost)}${Number(m.cursor_est_cost_usd) > 0 ? "" : " (flat)"} | ${m.pr_number ?? "-"} | ${g} | ${j.state} |`);
}
console.log(`\nPer job type and model:\n\n| Job type / model | Launches | Est. cost | Inspector grades |\n|---|---|---|---|`);
for (const [k, v] of Object.entries(byType)) console.log(`| ${k} | ${v.n} | ${usd(v.usd)} | ${v.grades.join(" ")} |`);
console.log(`\nTotal: ${jobs.length} launches, about ${usd(total)} (cap $45). Estimates come from CursorBench cost per task, not from Cursor's invoice: compare with the Cursor usage page.`);

// Free credit before it expires, and what happens after (Michael 2026-10-18: Pro+ usage 0%, on-demand $0 of a $20 hard limit, free credit ends Oct 20).
const creditSpent = jobs.reduce((sum, j) => {
  const m = j.result_metadata ?? {};
  const billing = MODELS[String(m.cursor_model)]?.billing;
  return billing === "credit" ? sum + (Number(m.cursor_est_cost_usd) > 0 ? Number(m.cursor_est_cost_usd) : 0) : sum;
}, 0);
const poolSpent = jobs.reduce((sum, j) => {
  const m = j.result_metadata ?? {};
  return MODELS[String(m.cursor_model)]?.billing === "pool" ? sum + (Number(m.cursor_est_cost_usd) > 0 ? Number(m.cursor_est_cost_usd) : 0) : sum;
}, 0);
let credit: { free_credit_usd?: number; expires?: string; as_of?: string } | null = null;
try {
  credit = JSON.parse(fs.readFileSync(path.join(hermes, "RICK_CURSOR_CREDIT.json"), "utf8").replace(/^\uFEFF/, ""));
} catch {
  credit = null;
}
console.log(`\n${creditLine({ now: new Date(), creditSpentUsd: creditSpent, poolSpentUsd: poolSpent, credit })}`);
