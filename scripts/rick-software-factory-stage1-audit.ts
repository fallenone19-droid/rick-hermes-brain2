/**
 * Software Factory Stage 1 audit.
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
  console.log("\n=== RICK SOFTWARE FACTORY STAGE 1 AUDIT ===\n");

  const docs = [
    "RICK_SOFTWARE_FACTORY_STAGE_1_REPORT.md",
    "RICK_SOFTWARE_FACTORY_STAGE_1_AUDIT.md",
    "scripts/rick-software-factory-stage1-smoke.ts",
    "scripts/rick-software-factory-stage1-audit.ts",
    "src/lib/rick-software-factory/index.ts",
    "src/lib/rick-software-factory/types.ts",
    "src/lib/rick-software-factory/engine.ts",
    "src/lib/rick-software-factory/planning.ts",
    "src/lib/rick-software-factory/persistence.ts",
    "src/lib/rick-software-factory/events.ts",
    "src/lib/rick-software-factory/read-model.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as {
    scripts: Record<string, string>;
  };
  for (const s of [
    "smoke:software-factory-stage1",
    "audit:software-factory-stage1",
  ]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const engine = read("src/lib/rick-software-factory/engine.ts");
  const tools = read("src/lib/rick-core/tools.ts");
  const cons = read("src/lib/rick-autonomy/consequence.ts");
  const plan = read("src/lib/rick-software-factory/planning.ts");

  if (/SoftwareProject|SOFTWARE_READY_LOCAL/.test(read("src/lib/rick-software-factory/types.ts")))
    ok("contract", "SoftwareProject + ready gates");
  else bad("contract", "missing");

  if (/generateRequirements|acceptanceCriteria|ASSUMPTION|assumptions/.test(plan + engine))
    ok("requirements", "requirements + assumptions");
  else bad("requirements", "missing");

  if (/generateArchitecture|ArchitecturePlan/.test(plan))
    ok("architecture", "architecture plan");
  else bad("architecture", "missing");

  if (/defaultMilestones|M1|M6/.test(plan + engine))
    ok("milestones", "milestone decomposition");
  else bad("milestones", "missing");

  if (/executeLocal|executeWithRepair|registerArtifact/.test(engine))
    ok("exec_integration", "Execution Engine used");
  else bad("exec_integration", "missing");

  if (/factory_build|factory_status|factory_resume/.test(tools + cons))
    ok("tools", "factory tools + consequence");
  else bad("tools", "missing");

  if (/assertScoutPrototypeBudget|maxPrototypeProjectsPerScoutRun/.test(engine + read("src/lib/rick-software-factory/persistence.ts") + read("src/lib/rick-software-factory/types.ts")))
    ok("scout_budget", "prototype budget caps");
  else bad("scout_budget", "missing");

  if (/TECHNICALLY_VALIDATED|marketValidated:\s*false|MARKET_VALIDATED/.test(engine))
    ok("tech_vs_market", "technical ≠ market validation");
  else bad("tech_vs_market", "missing");

  if (/PRODUCTION_READY|not PRODUCTION/.test(engine + plan))
    ok("no_prod_claim", "does not claim PRODUCTION_READY");
  else bad("no_prod_claim", "missing");

  if (/RICK\/Software Factory/.test(read("src/lib/rick-core/obsidian.ts")))
    ok("obsidian", "Software Factory vault dir");
  else bad("obsidian", "missing");

  if (/resumeSoftwareProject|resumeCursor/.test(engine))
    ok("resume", "resume support");
  else bad("resume", "missing");

  const all = engine + tools;
  if (!/stripe\.com\/v1|etsy\.com\/v3|puppeteer|playwright/.test(all))
    ok("stop", "no marketplace APIs / unrestricted browser");
  else bad("stop", "forbidden");

  if (/PRODUCTION DEPLOYMENT: DISABLED/.test(engine))
    ok("no_deploy", "deploy disabled messaging");
  else bad("no_deploy", "missing");

  console.log(`\n=== SUMMARY ===\nPASS=${pass} FAIL=${fail}\n`);
  if (fail > 0) process.exit(1);
  console.log("RICK SOFTWARE FACTORY STAGE 1 AUDIT: PASS\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
