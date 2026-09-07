/**
 * Autonomous Opportunity Scout Stage 1 audit — structural + STOP checks.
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
  console.log("\n=== RICK AUTONOMOUS OPPORTUNITY SCOUT STAGE 1 AUDIT ===\n");

  const docs = [
    "RICK_AUTONOMOUS_OPPORTUNITY_SCOUT_STAGE_1_REPORT.md",
    "RICK_AUTONOMOUS_OPPORTUNITY_SCOUT_STAGE_1_AUDIT.md",
    "scripts/rick-opportunity-scout-stage1-smoke.ts",
    "scripts/rick-opportunity-scout-stage1-audit.ts",
    "src/lib/rick-scout/index.ts",
    "src/lib/rick-scout/engine.ts",
    "src/lib/rick-scout/work-tasks.ts",
    "src/lib/rick-scout/scheduler.ts",
    "src/lib/rick-scout/memory.ts",
    "src/lib/rick-scout/events.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  for (const s of ["smoke:opportunity-scout-stage1", "audit:opportunity-scout-stage1"]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const engine = read("src/lib/rick-scout/engine.ts");
  const sched = read("src/lib/rick-scout/scheduler.ts");
  const tasks = read("src/lib/rick-scout/work-tasks.ts");
  const tools = read("src/lib/rick-core/tools.ts");
  const cons = read("src/lib/rick-autonomy/consequence.ts");

  if (/BUDGET_EXHAUSTED/.test(engine)) ok("budget", "BUDGET_EXHAUSTED present");
  else bad("budget", "missing");

  if (/acquireScoutLock|SCOUT_ALREADY_RUNNING/.test(read("src/lib/rick-scout/persistence.ts")))
    ok("single_flight", "scout lock");
  else bad("single_flight", "missing");

  if (/recoverOrphanedTasks/.test(tasks)) ok("crash_recovery", "orphan recovery");
  else bad("crash_recovery", "missing");

  if (/maxTaskDepth|maxChildTasksPerParent|maxScoutRunsPerDay/.test(read("src/lib/rick-scout/config.ts") + tasks))
    ok("anti_runaway", "depth/child/daily limits");
  else bad("anti_runaway", "missing");

  if (/REVISIT|DUPLICATE|normalizeOpportunityKey/.test(read("src/lib/rick-scout/dedupe.ts")))
    ok("dedupe", "novelty/dedupe");
  else bad("dedupe", "missing");

  if (/opportunityTrendFit|buildTrendProfile/.test(engine))
    ok("trend_integration", "trend engine used");
  else bad("trend_integration", "missing");

  if (/APPROVAL_REQUIRED/.test(read("src/lib/rick-scout/validation-plan.ts")))
    ok("no_auto_spend", "validation approval gate");
  else bad("no_auto_spend", "missing");

  if (/SCOUT_RUN_STARTED|OPPORTUNITY_PROMOTED/.test(read("src/lib/rick-scout/events.ts")))
    ok("events", "control deck events");
  else bad("events", "missing");

  if (/scout_run_now/.test(tools) && /scout_run_now/.test(cons))
    ok("tools_wired", "scout tools + consequence");
  else bad("tools_wired", "missing");

  if (/trend_analyze/.test(cons)) ok("trend_consequence", "trend_analyze registered");
  else bad("trend_consequence", "missing");

  if (/RICK\/Opportunities\/Scout Runs/.test(read("src/lib/rick-scout/obsidian.ts")))
    ok("obsidian", "scout projection path");
  else bad("obsidian", "missing");

  if (/ALLOWED_SCHEDULED_TYPES/.test(sched) && !/ad_spend|etsy_publish|stripe/.test(sched))
    ok("safe_scheduler", "research-only allowed types");
  else bad("safe_scheduler", "unsafe");

  const stopBlob = [engine, sched, tools].join("\n");
  if (!/autoPublish\s*=\s*true|stripe\.com\/v1|googleapis\.com\/youtube/.test(stopBlob))
    ok("stop_apis", "no publish/payments/youtube API");
  else bad("stop_apis", "forbidden");

  if (!/raiseAutonomy|autonomyLevel\s*=\s*[1-9]/.test(stopBlob))
    ok("no_global_autonomy_raise", "no autonomy level raise");
  else bad("no_global_autonomy_raise", "autonomy raised");

  console.log(`\n=== SUMMARY ===\nPASS=${pass} FAIL=${fail}\n`);
  if (fail) {
    console.log("AUTONOMOUS OPPORTUNITY SCOUT STAGE 1 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("AUTONOMOUS OPPORTUNITY SCOUT STAGE 1 AUDIT: PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
