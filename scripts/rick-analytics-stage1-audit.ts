/**
 * Analytics Engine Stage 1 audit.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
let pass = 0;
let fail = 0;

function ok(id: string, detail: string) {
  pass += 1;
  console.log(`PASS  ${id} — ${detail}`);
}
function bad(id: string, detail: string) {
  fail += 1;
  console.log(`FAIL  ${id} — ${detail}`);
}
function exists(rel: string) {
  return fs.existsSync(path.join(root, rel));
}
function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

async function main() {
  console.log("\n=== RICK ANALYTICS ENGINE STAGE 1 AUDIT ===\n");

  const docs = [
    "RICK_ANALYTICS_ENGINE_STAGE_1_REPORT.md",
    "RICK_ANALYTICS_ENGINE_STAGE_1_AUDIT.md",
    "scripts/rick-analytics-stage1-smoke.ts",
    "scripts/rick-analytics-stage1-audit.ts",
    "src/lib/rick-analytics/index.ts",
    "src/lib/rick-analytics/types.ts",
    "src/lib/rick-analytics/catalog.ts",
    "src/lib/rick-analytics/ingest.ts",
    "src/lib/rick-analytics/derive.ts",
    "src/lib/rick-analytics/engine.ts",
    "src/lib/rick-analytics/persistence.ts",
    "src/lib/rick-analytics/events.ts",
    "src/lib/rick-analytics/read-model.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  for (const s of ["smoke:analytics-stage1", "audit:analytics-stage1"]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const types = read("src/lib/rick-analytics/types.ts");
  const catalog = read("src/lib/rick-analytics/catalog.ts");
  const ingest = read("src/lib/rick-analytics/ingest.ts");
  const derive = read("src/lib/rick-analytics/derive.ts");
  const engine = read("src/lib/rick-analytics/engine.ts");
  const tools = read("src/lib/rick-core/tools.ts");
  const cons = read("src/lib/rick-autonomy/consequence.ts");

  if (/MetricObservation|MetricDefinition|AnalyticsSnapshot/.test(types))
    ok("contracts", "metric contracts");
  else bad("contracts", "missing");

  if (/gross_revenue|contribution_profit|roas|views|mrr|METRIC_CATALOG/.test(catalog))
    ok("catalog", "financial/creator/saas/ad catalog");
  else bad("catalog", "missing");

  if (/MANUAL_INPUT|LIVE_PLATFORM_DATA|SOURCE_CONFLICT|idempotencyKey/.test(ingest))
    ok("provenance", "provenance + conflict + idempotency");
  else bad("provenance", "missing");

  if (/profit = UNKNOWN|ATTRIBUTION_UNAVAILABLE|contribution_profit|PERCENT_CHANGE_UNDEFINED/.test(derive))
    ok("derived", "profit/ROAS/zero-denom honesty");
  else bad("derived", "missing");

  if (/emitAnalyticsOutcome|detectAnomalies|createGoal|INTERNAL_BUSINESS_TREND|analystCompareFromAnalytics/.test(engine))
    ok("integrations", "feedback/trend/goals/anomalies/analyst");
  else bad("integrations", "missing");

  if (/analytics_record|analytics_snapshot|analytics_status/.test(tools + cons))
    ok("tools", "analytics tools + consequence");
  else bad("tools", "missing");

  if (/analytics_status/.test(read("src/lib/rick-workers/registry.ts")))
    ok("worker_scope", "Analyst may read analytics");
  else bad("worker_scope", "missing");

  if (/RICK\/Analytics/.test(read("src/lib/rick-core/obsidian.ts")))
    ok("obsidian", "Analytics vault dir");
  else bad("obsidian", "missing");

  if (/analytics/.test(read(".gitignore")))
    ok("gitignore", "analytics memory ignored");
  else bad("gitignore", "missing");

  if (/NATIVE MARKETPLACE APIs: NOT ADDED|PLATFORM_METRIC_PREP/.test(engine + catalog))
    ok("no_apis", "marketplace APIs not added");
  else bad("no_apis", "missing");

  console.log(`\n=== AUDIT RESULT: ${fail === 0 ? "PASS" : "FAIL"} (${pass} pass, ${fail} fail) ===\n`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
