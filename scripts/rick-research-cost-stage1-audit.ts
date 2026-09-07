/**
 * Research Cost Optimization Stage 1 audit.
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
  console.log("\n=== RICK RESEARCH COST OPTIMIZATION STAGE 1 AUDIT ===\n");

  const docs = [
    "RICK_RESEARCH_COST_OPTIMIZATION_STAGE_1_REPORT.md",
    "RICK_RESEARCH_COST_OPTIMIZATION_STAGE_1_AUDIT.md",
    "scripts/rick-research-cost-stage1-smoke.ts",
    "scripts/rick-research-cost-stage1-audit.ts",
    "src/lib/rick-research/cost/index.ts",
    "src/lib/rick-research/cost/router.ts",
    "src/lib/rick-research/cost/known-sources.ts",
    "src/lib/rick-research/cost/chunk.ts",
    "src/lib/rick-research/cost/change-detect.ts",
    "src/lib/rick-research/cost/source-cache.ts",
    "src/lib/rick-research/cost/accounting.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  for (const s of ["smoke:research-cost-stage1", "audit:research-cost-stage1"]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const pipeline = read("src/lib/rick-research/pipeline.ts");
  const router = read("src/lib/rick-research/cost/router.ts");
  const scout = read("src/lib/rick-scout/engine.ts");

  if (/planResearchAccess/.test(pipeline)) ok("wired_pipeline", "cost router in runResearch");
  else bad("wired_pipeline", "missing");

  if (/TIER_0_CACHE|TIER_1_KNOWN_URL|TIER_2_BRAVE/.test(router))
    ok("tiers", "tier hierarchy present");
  else bad("tiers", "missing");

  if (/REUSED_FRESH_EVIDENCE|skipBrave/.test(router + pipeline))
    ok("cache_first", "cache reuse path");
  else bad("cache_first", "missing");

  if (/QUALITY_OVERRIDE/.test(pipeline)) ok("quality_override", "cost subordinate to evidence");
  else bad("quality_override", "missing");

  if (/accessMode:\s*\"MONITORING\"|accessMode:\s*\"DISCOVERY\"/.test(scout))
    ok("scout_modes", "scout discovery vs monitoring");
  else bad("scout_modes", "missing");

  if (/selectRelevantChunks|chunkCleanText/.test(pipeline))
    ok("chunk_rank", "model-facing chunk selection");
  else bad("chunk_rank", "missing");

  if (/classifyContentChange|MEANINGFUL_CONTENT_CHANGED/.test(read("src/lib/rick-research/cost/change-detect.ts")))
    ok("change_detect", "content change kinds");
  else bad("change_detect", "missing");

  if (/getCostDashboardSnapshot|braveRequestsAvoided/.test(read("src/lib/rick-research/cost/accounting.ts")))
    ok("cost_metrics", "dashboard/ledger");
  else bad("cost_metrics", "missing");

  if (!/puppeteer|playwright|chromium\.launch/.test(pipeline + router))
    ok("no_browser_automation", "no unrestricted browser added");
  else bad("no_browser_automation", "browser automation present");

  if (!/googleapis\.com\/youtube|etsy\.com\/v3|stripe\.com\/v1/.test(pipeline + router + scout))
    ok("stop_apis", "no marketplace/payments APIs");
  else bad("stop_apis", "forbidden");

  // Eyes SSRF still authoritative
  if (/validateResearchPageUrl/.test(read("src/lib/rick-research/adapters/page-fetch.ts")))
    ok("ssrf_path", "PAGE_FETCH security retained");
  else bad("ssrf_path", "missing");

  console.log(`\n=== SUMMARY ===\nPASS=${pass} FAIL=${fail}\n`);
  if (fail) {
    console.log("RESEARCH COST OPTIMIZATION STAGE 1 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("RESEARCH COST OPTIMIZATION STAGE 1 AUDIT: PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
