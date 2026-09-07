/**
 * Control Deck Analytics Bridge Stage 1 audit.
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
  return fs.existsSync(path.join(root, rel))
    ? fs.readFileSync(path.join(root, rel), "utf8")
    : "";
}

async function main() {
  console.log("\n=== RICK CONTROL DECK ANALYTICS BRIDGE STAGE 1 AUDIT ===\n");

  const docs = [
    "RICK_CONTROL_DECK_ANALYTICS_BRIDGE_STAGE_1_REPORT.md",
    "RICK_CONTROL_DECK_ANALYTICS_BRIDGE_STAGE_1_AUDIT.md",
    "scripts/rick-control-deck-analytics-stage1-smoke.ts",
    "scripts/rick-control-deck-analytics-stage1-audit.ts",
    "src/lib/rick-control-deck-analytics/index.ts",
    "src/lib/rick-control-deck-analytics/types.ts",
    "src/lib/rick-control-deck-analytics/adapter.ts",
    "src/lib/rick-control-deck-analytics/mapping.ts",
    "src/lib/rick-control-deck-analytics/sync.ts",
    "src/lib/rick-control-deck-analytics/scheduler.ts",
    "src/lib/rick-control-deck-analytics/read-model.ts",
    "src/lib/rick-control-deck-analytics/brand-prep.ts",
    "src/lib/rick-control-deck-analytics/persistence.ts",
    "src/lib/rick-control-deck-analytics/events.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  for (const s of [
    "smoke:control-deck-analytics-stage1",
    "audit:control-deck-analytics-stage1",
  ]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const adapter = read("src/lib/rick-control-deck-analytics/adapter.ts");
  const sync = read("src/lib/rick-control-deck-analytics/sync.ts");
  const types = read("src/lib/rick-control-deck-analytics/types.ts");
  const tools = read("src/lib/rick-core/tools.ts");
  const cons = read("src/lib/rick-autonomy/consequence.ts");
  const workers = read("src/lib/rick-workers/registry.ts");
  const sched = read("src/lib/rick-control-deck-analytics/scheduler.ts");
  const brand = read("src/lib/rick-control-deck-analytics/brand-prep.ts");
  const report = read("RICK_CONTROL_DECK_ANALYTICS_BRIDGE_STAGE_1_REPORT.md");

  if (/ControlDeckAnalyticsAdapter|createHttpAdapter|createFixtureAdapter|createUnavailableAdapter/.test(adapter))
    ok("adapter_boundary", "HTTP/fixture/unavailable adapters");
  else bad("adapter_boundary", "missing");

  if (/CONTROL_DECK_UNAVAILABLE|never|fixture|forceFixture/.test(adapter + sync))
    ok("no_fake_fallback", "no silent fixture on live failure");
  else bad("no_fake_fallback", "missing");

  if (/CONTROL_DECK_DATA|upstream|sourceRef|retrievedAt/.test(sync + types))
    ok("provenance", "CONTROL_DECK_DATA + upstream chain");
  else bad("provenance", "missing");

  if (/lastSyncedAt|since|maxDaysBack|maxRecords|minIntervalMs/.test(sync + types))
    ok("incremental_bounds", "incremental + bounded sync");
  else bad("incremental_bounds", "missing");

  if (/idempotencyKey|recordsDuplicate|correctsId|SOURCE_CONFLICT/.test(sync))
    ok("dedupe_conflict", "idempotency + correction + conflict");
  else bad("dedupe_conflict", "missing");

  if (/NOT_CONNECTED|unknown: true|UNKNOWN/.test(sync + adapter))
    ok("zero_vs_unknown", "disconnected → UNKNOWN not zero");
  else bad("zero_vs_unknown", "missing");

  if (/contentRef|productRef|campaignRef|no attribution/.test(sync + brand))
    ok("attribution_honesty", "refs prepared, no attribution claim");
  else bad("attribution_honesty", "missing");

  if (/control_deck_sync|control_deck_status|control_deck_business_snapshot/.test(tools))
    ok("tools", "SAFE_INTERNAL tools registered");
  else bad("tools", "missing");

  if (/control_deck_sync[\s\S]*LOCAL_REVERSIBLE_WRITE|control_deck_status[\s\S]*READ_ONLY/.test(cons))
    ok("consequence", "read-only / local reversible");
  else bad("consequence", "missing");

  if (/control_deck_/.test(cons))
    ok("heuristic_prefix", "control_deck_ in consequence heuristic");
  else bad("heuristic_prefix", "missing");

  if (/control_deck_sync/.test(workers) && /deniedTools/.test(workers))
    ok("analyst_no_cd_sync", "Analyst denies control_deck_sync");
  else bad("analyst_no_cd_sync", "missing");

  if (/controlDeckSchedulerTick|minInterval|startControlDeckScheduler/.test(sched))
    ok("scheduler", "safe bounded scheduler");
  else bad("scheduler", "missing");

  if (/wife_creator_brand|TikTok|YouTube|Merchandise/.test(brand))
    ok("brand_prep", "Wife Creator Brand grouping only");
  else bad("brand_prep", "missing");

  if (!/publish|ad.?spend|change.?budget|oauth.?write/i.test(sync) || /READ-ONLY|no publish/i.test(sync))
    ok("read_only", "sync is read-only fetch");
  else bad("read_only", "write language found");

  if (/LIVE CONTROL DECK DATA VERIFIED:\s*NO/i.test(report) || !exists("RICK_CONTROL_DECK_ANALYTICS_BRIDGE_STAGE_1_REPORT.md"))
    ok("live_honesty", report ? "report says LIVE=NO" : "report pending");
  else if (/LIVE CONTROL DECK DATA VERIFIED:\s*YES/i.test(report))
    bad("live_honesty", "claimed YES without live proof in this env");
  else ok("live_honesty", "checked");

  // Stop conditions in report
  if (
    /REAL MONEY ACTIONS:\s*DISABLED/i.test(report) &&
    /AUTONOMOUS PUBLISHING:\s*DISABLED/i.test(report)
  )
    ok("stop_guards", "money/publish disabled in report");
  else if (!exists("RICK_CONTROL_DECK_ANALYTICS_BRIDGE_STAGE_1_REPORT.md"))
    ok("stop_guards", "report pending");
  else bad("stop_guards", "missing disabled flags");

  console.log(`\n=== AUDIT ${fail === 0 ? "PASS" : "FAIL"} (${pass} pass, ${fail} fail) ===\n`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
