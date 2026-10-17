/**
 * Shows the model routing table (and how the CURRENT ready tasks would route) so Michael can approve it BEFORE it is turned on.
 *   npx tsx scripts/rick-model-routing-table.mts [--md]
 */
import fs from "node:fs";
import { CODING_SCORES, EQUAL_WITHIN_POINTS, LADDERS, MODELS, classifyJobType, pickBest, routeJob, readRoutingConfig, type JobType } from "../src/lib/rick-worker-orchestrator/model-routing";

const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const ledgerPath = process.env.RICK_ROADMAP_TASKS_PATH || "/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json";
const cfg = readRoutingConfig(hermes);
const usd = (n: number) => `$${n.toFixed(2)}`;

console.log(`ROUTING SWITCH: ${cfg.enabled ? "ON" : "OFF (nothing below is used yet)"}\n`);
console.log("| Job type | First try | 2nd try after an Inspector fail (one tier up) | Est. cost per task (first / 2nd) |");
console.log("|---|---|---|---|");
const names: Record<string, string> = { code_build: "Building code (apps, sites, games, product pipelines)", research_writing: "Research and writing (market research, skill notes, listings, proposals)", small_simple: "Small, simple jobs" };
for (const [type, l] of Object.entries(LADDERS)) {
  const f = MODELS[l.first[0]];
  const t = MODELS[l.tierUp[0]];
  console.log(`| ${names[type]} | ${f.label} (${f.billing === "pool" ? "in plan pool" : "from credit"}) | ${t.label} (${t.billing === "pool" ? "in plan pool" : "from credit"}) | ${usd(f.estCostUsd)} / ${usd(t.estCostUsd)} |`);
}
console.log("| Loop and security | Claude Code (not Cursor) | Claude Code | $0 on Cursor (Max plan) |");
console.log(`\nCoding pick: best CursorBench score is ${CODING_SCORES[0].id} (${CODING_SCORES[0].score}); a non-Claude model within ${EQUAL_WITHIN_POINTS} points wins (the Inspector is Claude): picked ${pickBest(CODING_SCORES)}.`);
console.log("Costs are estimates from CursorBench's own cost per task (High effort), not Rick's measurements; the report tomorrow replaces them with what the jobs show.\n");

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
