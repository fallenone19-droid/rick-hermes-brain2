/**
 * Trend Intelligence Stage 1 audit — structural + STOP checks.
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
  console.log("\n=== RICK TREND INTELLIGENCE STAGE 1 AUDIT ===\n");

  const docs = [
    "RICK_TREND_INTELLIGENCE_STAGE_1_REPORT.md",
    "RICK_TREND_INTELLIGENCE_STAGE_1_AUDIT.md",
    "scripts/rick-trend-stage1-smoke.ts",
    "scripts/rick-trend-stage1-audit.ts",
    "src/lib/rick-trend/index.ts",
    "src/lib/rick-trend/engine.ts",
    "src/lib/rick-trend/types.ts",
    "src/lib/rick-trend/analyze.ts",
    "src/lib/rick-trend/consumers.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  for (const s of ["smoke:trend-stage1", "audit:trend-stage1"]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const engine = read("src/lib/rick-trend/engine.ts");
  const analyze = read("src/lib/rick-trend/analyze.ts");
  const obs = read("src/lib/rick-trend/observations.ts");
  if (/searchResultCountIsNotTrendMetric|never as trend/i.test(obs + engine))
    ok("no_result_count_metric", "search count ≠ trend");
  else bad("no_result_count_metric", "missing guard");
  if (/relativeChange/i.test(analyze) && /COMPARABLE_NUMERIC/.test(analyze))
    ok("velocity_guard", "comparable-only velocity");
  else bad("velocity_guard", "missing");
  if (/INSUFFICIENT_EVIDENCE/.test(read("src/lib/rick-trend/types.ts")))
    ok("insufficient_ok", "direction allows insufficient");
  else bad("insufficient_ok", "missing");

  const consumers = read("src/lib/rick-trend/consumers.ts");
  if (/BookScan|UNAVAILABLE/i.test(consumers) && /YouTube native/i.test(consumers) && /Etsy-native/i.test(consumers))
    ok("native_honesty", "books/video/etsy native gaps labeled");
  else bad("native_honesty", "missing disclaimers");

  if (/VALIDATION|VALIDATED BUSINESS/i.test(consumers + read("src/lib/rick-trend/profile.ts")))
    ok("validation_required", "trend ≠ validated business");
  else bad("validation_required", "missing");

  const tools = read("src/lib/rick-core/tools.ts");
  if (/trend_analyze/.test(tools)) ok("tool_wired", "trend_analyze tool");
  else bad("tool_wired", "missing tool");

  if (/RICK\/Research\/Trends/.test(read("src/lib/rick-trend/obsidian.ts")))
    ok("obsidian_path", "Trends projection path");
  else bad("obsidian_path", "missing");

  const stopBlob = [engine, consumers, analyze].join("\n");
  if (!/etsy\.com\/v3|googleapis\.com\/youtube|stripe\.com\/v1|autoPublish\s*=\s*true/.test(stopBlob))
    ok("stop_apis", "no marketplace APIs / auto-exec");
  else bad("stop_apis", "forbidden markers");

  if (!/scheduler|cron\.schedule|node-cron/i.test(stopBlob))
    ok("stop_scheduler", "no scheduler");
  else bad("stop_scheduler", "scheduler mentioned as implemented");

  console.log(`\n=== SUMMARY ===\nPASS=${pass} FAIL=${fail}\n`);
  if (fail) {
    console.log("TREND INTELLIGENCE STAGE 1 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("TREND INTELLIGENCE STAGE 1 AUDIT: PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
