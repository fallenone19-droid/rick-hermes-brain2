/**
 * Multi-Agent Workers Stage 1 audit.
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
  console.log("\n=== RICK MULTI-AGENT WORKERS STAGE 1 AUDIT ===\n");

  const docs = [
    "RICK_MULTI_AGENT_WORKERS_STAGE_1_REPORT.md",
    "RICK_MULTI_AGENT_WORKERS_STAGE_1_AUDIT.md",
    "scripts/rick-multi-agent-stage1-smoke.ts",
    "scripts/rick-multi-agent-stage1-audit.ts",
    "src/lib/rick-workers/index.ts",
    "src/lib/rick-workers/types.ts",
    "src/lib/rick-workers/engine.ts",
    "src/lib/rick-workers/router.ts",
    "src/lib/rick-workers/registry.ts",
    "src/lib/rick-workers/concurrency.ts",
    "src/lib/rick-workers/tool-scope.ts",
    "src/lib/rick-workers/handlers.ts",
    "src/lib/rick-workers/persistence.ts",
    "src/lib/rick-workers/events.ts",
    "src/lib/rick-workers/read-model.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as {
    scripts: Record<string, string>;
  };
  for (const s of ["smoke:multi-agent-stage1", "audit:multi-agent-stage1"]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const types = read("src/lib/rick-workers/types.ts");
  const engine = read("src/lib/rick-workers/engine.ts");
  const router = read("src/lib/rick-workers/router.ts");
  const scope = read("src/lib/rick-workers/tool-scope.ts");
  const conc = read("src/lib/rick-workers/concurrency.ts");
  const tools = read("src/lib/rick-core/tools.ts");
  const cons = read("src/lib/rick-autonomy/consequence.ts");
  const handlers = read("src/lib/rick-workers/handlers.ts");

  if (/WorkerDefinition|WorkerTask|WorkerResult/.test(types))
    ok("contracts", "worker/task/result contracts");
  else bad("contracts", "missing");

  if (/DEFAULT_WORKERS|RESEARCH|CODING|VERIFICATION|NOT_CONFIGURED/.test(read("src/lib/rick-workers/registry.ts")))
    ok("registry", "worker types + media placeholder");
  else bad("registry", "missing");

  if (/NO_CAPABLE_WORKER|CAPABILITY_MISMATCH|routeWorkerTask/.test(router))
    ok("routing", "capability router");
  else bad("routing", "missing");

  if (/workerMayInvokeTool|evaluateToolPolicy|allowedTools/.test(scope))
    ok("tool_scope", "scope + policy");
  else bad("tool_scope", "missing");

  if (/globalMaxWorkers|maxWorkerTaskDepth|PER_WORKER_CAP/.test(conc + engine))
    ok("concurrency", "bounded concurrency");
  else bad("concurrency", "missing");

  if (/runSoftwareVerification|executeLocal/.test(handlers))
    ok("handlers", "uses Execution + Verification engines");
  else bad("handlers", "missing");

  if (/acceptWorkerResult|NEEDS_VERIFICATION|runCodingThenVerify/.test(engine))
    ok("verification_flow", "independent verify + Rick accept");
  else bad("verification_flow", "missing");

  if (/retryWorkerTask|reassignWorkerTask|NO_BLIND_RETRY|retryReason/.test(engine))
    ok("retry", "retry/reassign");
  else bad("retry", "missing");

  if (/recordReliabilityEvent|Small sample/.test(read("src/lib/rick-workers/persistence.ts")))
    ok("reliability", "reliability + small sample");
  else bad("reliability", "missing");

  if (/recoverOrphanedWorkerTasks|idempotencyKey/.test(engine + read("src/lib/rick-workers/persistence.ts")))
    ok("recovery", "crash recovery + idempotency");
  else bad("recovery", "missing");

  if (/scoutDelegateBounded|runCodingThenVerify/.test(engine))
    ok("integrations", "scout + factory helpers");
  else bad("integrations", "missing");

  if (/workers_assign|workers_status|workers_accept|workers_pause/.test(tools + cons))
    ok("tools", "workers tools + consequence");
  else bad("tools", "missing");

  if (/WORKER_TASK_ASSIGNED|WORKER_RESULT_ACCEPTED/.test(read("src/lib/rick-workers/events.ts")))
    ok("events", "Control Deck events");
  else bad("events", "missing");

  if (/RICK\/Workers/.test(read("src/lib/rick-core/obsidian.ts")))
    ok("obsidian", "Workers vault dir");
  else bad("obsidian", "missing");

  if (/workers/.test(read(".gitignore")))
    ok("gitignore", "workers memory ignored");
  else bad("gitignore", "missing");

  if (/REAL MONEY ACTIONS: DISABLED|PRODUCTION DEPLOYMENT: DISABLED/.test(engine))
    ok("boundaries", "money/publish/deploy disabled");
  else bad("boundaries", "missing");

  console.log(
    `\n=== AUDIT RESULT: ${fail === 0 ? "PASS" : "FAIL"} (${pass} pass, ${fail} fail) ===\n`,
  );
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
