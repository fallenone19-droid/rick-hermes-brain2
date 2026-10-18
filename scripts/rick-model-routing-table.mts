/**
 * Shows the model routing table (and how the CURRENT ready tasks would route) so Michael can approve it BEFORE it is turned on.
 *   npx tsx scripts/rick-model-routing-table.mts [--md] [--ledger <path to ROADMAP_TASKS.json>]
 */
import fs from "node:fs";
import { CODING_SCORES, EQUAL_WITHIN_POINTS, LADDERS, MODELS, classifyJobType, pickBest, routeJob, readRoutingConfig, type JobType } from "../src/lib/rick-worker-orchestrator/model-routing";

const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const ledgerArg = process.argv.indexOf("--ledger");
const ledgerPath = (ledgerArg >= 0 ? process.argv[ledgerArg + 1] : "") || process.env.RICK_ROADMAP_TASKS_PATH || "/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json";
const cfg = readRoutingConfig(hermes);
const usd = (n: number) => `$${n.toFixed(2)}`;

console.log(`ROUTING SWITCH: ${cfg.enabled ? "ON" : "OFF (nothing below is used yet)"}\n`);
console.log("| Job type | Try 1 | Try 2 (after an Inspector fail) | Try 3 (only if 1 and 2 both failed; no daily Grok limit) | Est. cost per task (try 1 / 2 / 3) |");
console.log("|---|---|---|---|---|");
const names: Record<string, string> = { code_build: "Building code (apps, sites, games, product pipelines)", research_writing: "Research, writing and plans (skill notes, listings, proposals, plan-*)", small_simple: "Small, simple jobs" };
for (const [type, l] of Object.entries(LADDERS)) {
  const pick = (ids: string[]) => MODELS[ids.find((i) => MODELS[i]) ?? ids[0]];
  const [a, b, c] = l.tries.map(pick);
  const how = (m: (typeof MODELS)[string]) => `${m.label} (${m.billing === "pool" ? "Pro+ pool" : "credit"})`;
  console.log(`| ${names[type]} | ${how(a)} | ${how(b)} | ${how(c)} | ${usd(a.estCostUsd)} / ${usd(b.estCostUsd)} / ${usd(c.estCostUsd)} |`);
}
console.log("| Loop and security | Claude Code (not Cursor) | Claude Code | $0 on Cursor (Max plan) |");
console.log(`\nCoding pick: best CursorBench score is ${CODING_SCORES[0].id} (${CODING_SCORES[0].score}); a non-Claude model within ${EQUAL_WITHIN_POINTS} points wins (the Inspector is Claude): picked ${pickBest(CODING_SCORES)}.`);
console.log("Costs are estimates from CursorBench's own cost per task (High effort) times 1.3 (Michael's dashboard showed Rick's tracker 25-30% low), ESTIMATES not Rick's measurements; Muse Wonder and Claude Fable stay off; the report tomorrow replaces them with what the jobs show.\n");

const ledger = JSON.parse(fs.readFileSync(ledgerPath, "utf8")) as { tasks: Array<{ roadmap_item: string; title: string; state: string }> };
const ready = ledger.tasks.filter((t) => t.state === "READY" || t.state === "FAILED_RETRYABLE");
console.log(`How today's ${ready.length} ready tasks would route:\n`);
console.log("| Task | Type | Why | First-try model | Est. cost |");
console.log("|---|---|---|---|---|");
const totals: Record<string, { n: number; usd: number }> = {};
for (const t of ready) {
  const c = classifyJobType(t.roadmap_item, t.title, cfg.overrides);
  const d = routeJob({ roadmapItem: t.roadmap_item, title: t.title, qualityRedos: 0, overrides: cfg.overrides });
  const short = t.roadmap_item.replace(/^michael-/, "").replace(/-[0-9a-f]{6}$/, "");
  console.log(`| ${short} | ${c.type as JobType} | ${c.basis} | ${d.model ? d.model.label : "Claude Code"} | ${d.model ? usd(d.model.estCostUsd) : "-"} |`);
  const k = d.model ? d.model.label : "Claude Code";
  totals[k] = { n: (totals[k]?.n ?? 0) + 1, usd: (totals[k]?.usd ?? 0) + (d.model?.estCostUsd ?? 0) };
}
const sum = Object.values(totals).reduce((a, b) => a + b.usd, 0);
console.log(`\nIf all of them ran once at these estimates: ${usd(sum)} (${Object.entries(totals).map(([k, v]) => `${v.n} on ${k} = ${usd(v.usd)}`).join("; ")}). The cap for this credit period is $45.`);
