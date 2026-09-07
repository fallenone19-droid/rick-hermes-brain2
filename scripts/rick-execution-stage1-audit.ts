/**
 * Execution Engine Stage 1 audit — structural + STOP checks.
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
  console.log("\n=== RICK EXECUTION ENGINE STAGE 1 AUDIT ===\n");

  const docs = [
    "RICK_EXECUTION_ENGINE_STAGE_1_REPORT.md",
    "RICK_EXECUTION_ENGINE_STAGE_1_AUDIT.md",
    "scripts/rick-execution-stage1-smoke.ts",
    "scripts/rick-execution-stage1-audit.ts",
    "src/lib/rick-execution/index.ts",
    "src/lib/rick-execution/types.ts",
    "src/lib/rick-execution/engine.ts",
    "src/lib/rick-execution/roots.ts",
    "src/lib/rick-execution/classifier.ts",
    "src/lib/rick-execution/files.ts",
    "src/lib/rick-execution/runner.ts",
    "src/lib/rick-execution/verify.ts",
    "src/lib/rick-execution/consumers.ts",
    "src/lib/rick-execution/feedback-bridge.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as {
    scripts: Record<string, string>;
  };
  for (const s of ["smoke:execution-stage1", "audit:execution-stage1"]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const engine = read("src/lib/rick-execution/engine.ts");
  const roots = read("src/lib/rick-execution/roots.ts");
  const clf = read("src/lib/rick-execution/classifier.ts");
  const runner = read("src/lib/rick-execution/runner.ts");
  const tools = read("src/lib/rick-core/tools.ts");
  const cons = read("src/lib/rick-autonomy/consequence.ts");
  const types = read("src/lib/rick-scout/types.ts");

  if (/ExecutionRequest|ExecutionResult/.test(read("src/lib/rick-execution/types.ts")))
    ok("contract", "ExecutionRequest/Result");
  else bad("contract", "missing");

  if (/exec_run|exec_status|exec_coding_accept/.test(tools))
    ok("tools", "exec tools registered");
  else bad("tools", "missing");

  if (/exec_run/.test(cons)) ok("consequence", "exec in registry");
  else bad("consequence", "missing");

  if (/PATH_OUTSIDE|SYMLINK_ESCAPE|PROTECTED_PATH/.test(roots))
    ok("path_guards", "escape/protected guards");
  else bad("path_guards", "missing");

  if (/SHELL_META|NETWORK|PRIVILEGE|GIT_MUTATE_REMOTE/.test(clf))
    ok("classifier", "command risk classes");
  else bad("classifier", "missing");

  if (/shell:\s*false/.test(runner)) ok("no_shell", "spawn without shell");
  else bad("no_shell", "missing");

  if (/filterWorkerEnv|redactSecretsInText/.test(runner + read("src/lib/rick-execution/events.ts")))
    ok("secrets", "env filter + redaction");
  else bad("secrets", "missing");

  if (/runVerificationPlan|VERIFICATION_FAILED/.test(engine + read("src/lib/rick-execution/verify.ts")))
    ok("verification", "verification required");
  else bad("verification", "missing");

  if (/executeWithRepair|maxRepairCycles|REPAIR_LIMIT/.test(engine))
    ok("repair", "bounded repair loop");
  else bad("repair", "missing");

  if (/recoverOrphanedExecutions/.test(read("src/lib/rick-execution/persistence.ts")))
    ok("crash", "orphan recovery");
  else bad("crash", "missing");

  if (/LOCAL_EXECUTION|LOCAL_REPAIR/.test(types))
    ok("work_tasks", "execution work task types");
  else bad("work_tasks", "missing");

  if (/EXECUTION_FAILURE/.test(read("src/lib/rick-execution/feedback-bridge.ts")))
    ok("feedback", "execution→feedback bridge");
  else bad("feedback", "missing");

  if (/RICK\/Execution/.test(read("src/lib/rick-core/obsidian.ts")))
    ok("obsidian", "Execution vault dir");
  else bad("obsidian", "missing");

  if (/runCodingAcceptanceScenario/.test(read("src/lib/rick-execution/consumers.ts")))
    ok("coding_accept", "acceptance scenario");
  else bad("coding_accept", "missing");

  const all = engine + roots + clf + runner + tools;
  if (!/stripe\.com\/v1|etsy\.com\/v3|googleapis\.com\/youtube/.test(all))
    ok("stop_apis", "no marketplace APIs");
  else bad("stop_apis", "forbidden");

  if (!/puppeteer|playwright|chromium\.launch/.test(all))
    ok("stop_browser", "no unrestricted browser");
  else bad("stop_browser", "browser present");

  if (/PRODUCTION_DEPLOYMENT:\s*DISABLED|PRODUCTION DEPLOYMENT: DISABLED/.test(engine + tools + read("src/lib/rick-execution/consumers.ts")))
    ok("no_deploy", "deploy disabled messaging");
  else bad("no_deploy", "missing");

  console.log(`\n=== SUMMARY ===\nPASS=${pass} FAIL=${fail}\n`);
  if (fail > 0) process.exit(1);
  console.log("RICK EXECUTION ENGINE STAGE 1 AUDIT: PASS\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
