/**
 * Prints how many tokens (and dollars, where the price is known) Rick's chat builds used, by stage and model.
 *   npx tsx scripts/rick-usage-report.mts [--since 2026-12-19]   (default: the last 24 hours)
 * Reads <Hermes folder>/rick-token-usage/*.jsonl; prices come from RICK_JOB_BUILDER_MODELS.json.
 */
import { readRouting } from "../src/lib/rick-job-builder/routing";
import { readUsage, summarizeUsage } from "../src/lib/rick-job-builder/usage";

const i = process.argv.indexOf("--since");
const since = i > 0 && process.argv[i + 1] ? new Date(process.argv[i + 1]).toISOString() : new Date(Date.now() - 86_400_000).toISOString();
const routing = readRouting();
const s = summarizeUsage(readUsage(since), routing.prices);
console.log(`Token usage since ${since}`);
console.log("stage        backend model                    calls   prompt  completion   dollars");
for (const r of s.rows) {
  const cost = r.dollars === null ? "no price" : r.backend === "local" ? "free (3090)" : `$${r.dollars.toFixed(3)}`;
  console.log(`${r.stage.padEnd(12)} ${r.backend.padEnd(7)} ${r.model.padEnd(24)} ${String(r.calls).padStart(5)} ${String(r.promptTokens).padStart(8)} ${String(r.completionTokens).padStart(11)}   ${cost}`);
}
console.log(s.totalDollars === null ? "Total: no priced calls" : `Total (priced calls): $${s.totalDollars.toFixed(3)}`);
if (s.unpriced.length) console.log(`No price known for: ${s.unpriced.join(", ")} (add it under "prices" in RICK_JOB_BUILDER_MODELS.json)`);
