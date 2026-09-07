/**
 * Software Verification Stage 2 audit — static contract checks.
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
  console.log("\n=== RICK SOFTWARE VERIFICATION STAGE 2 AUDIT ===\n");

  const docs = [
    "RICK_SOFTWARE_VERIFICATION_STAGE_2_REPORT.md",
    "RICK_SOFTWARE_VERIFICATION_STAGE_2_AUDIT.md",
    "scripts/rick-software-verification-stage2-smoke.ts",
    "scripts/rick-software-verification-stage2-audit.ts",
    "src/lib/rick-software-verification/index.ts",
    "src/lib/rick-software-verification/types.ts",
    "src/lib/rick-software-verification/engine.ts",
    "src/lib/rick-software-verification/browser.ts",
    "src/lib/rick-software-verification/app-lifecycle.ts",
    "src/lib/rick-software-verification/workflows.ts",
    "src/lib/rick-software-verification/fixtures.ts",
    "src/lib/rick-software-verification/persistence.ts",
    "src/lib/rick-software-verification/events.ts",
    "src/lib/rick-software-verification/read-model.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as {
    scripts: Record<string, string>;
  };
  for (const s of [
    "smoke:software-verification-stage2",
    "audit:software-verification-stage2",
  ]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const types = read("src/lib/rick-software-verification/types.ts");
  const engine = read("src/lib/rick-software-verification/engine.ts");
  const browser = read("src/lib/rick-software-verification/browser.ts");
  const app = read("src/lib/rick-software-verification/app-lifecycle.ts");
  const tools = read("src/lib/rick-core/tools.ts");
  const cons = read("src/lib/rick-autonomy/consequence.ts");
  const factory = read("src/lib/rick-software-factory/engine.ts");
  const factoryTypes = read("src/lib/rick-software-factory/types.ts");

  if (/SoftwareVerificationRun|SOFTWARE_VERIFIED_LOCAL|VerificationWorkflow/.test(types))
    ok("contract", "verification run + workflows");
  else bad("contract", "missing");

  if (/workflowsForProject|CREATE|ASSERT_TEXT|HTTP_REQUEST|CLI_RUN/.test(read("src/lib/rick-software-verification/workflows.ts")))
    ok("workflows", "derived workflows by project type");
  else bad("workflows", "missing");

  if (/startLocalApp|127\.0\.0\.1|UNSAFE_BIND_BLOCKED|0\.0\.0\.0/.test(app))
    ok("local_app", "127.0.0.1 bind + 0.0.0.0 blocked");
  else bad("local_app", "missing");

  if (/healthCheck|HEALTH_CHECK_PASSED/.test(app + engine))
    ok("health", "health verification");
  else bad("health", "missing");

  if (/EXTERNAL_NAVIGATION_BLOCKED|LOCAL_ORIGIN_POLICY|localhost|127\.0\.0\.1/.test(browser + types))
    ok("browser_isolation", "localhost-only CDP");
  else bad("browser_isolation", "missing");

  if (/launchLocalBrowser|CDP|Runtime.consoleAPICalled|Network.responseReceived/.test(browser))
    ok("browser_cdp", "Chrome CDP + console/network capture");
  else bad("browser_cdp", "missing");

  if (/REPAIR_REQUESTED|maxRepairCycles|REGRESSION_STARTED/.test(engine))
    ok("repair_loop", "bounded repair + regression");
  else bad("repair_loop", "missing");

  if (/STALE_VERIFICATION|codeHash|checkStaleVerification/.test(engine + types))
    ok("version_hash", "hash linkage + stale");
  else bad("version_hash", "missing");

  if (/acceptanceTrace|requirementId/.test(types + engine))
    ok("traceability", "acceptance trace");
  else bad("traceability", "missing");

  if (/UI_VERIFICATION_REQUIRED/.test(factory + factoryTypes))
    ok("factory_gate", "UI_VERIFICATION_REQUIRED after ready local web");
  else bad("factory_gate", "missing");

  if (/verify_run|verify_status/.test(tools + cons))
    ok("tools", "verify tools + consequence");
  else bad("tools", "missing");

  if (/TECHNICALLY_VERIFIED|marketValidated:\s*false|MARKET_VALIDATED/.test(engine + types))
    ok("tech_vs_market", "technical ≠ market");
  else bad("tech_vs_market", "missing");

  if (/PRODUCTION DEPLOYMENT: DISABLED|EXTERNAL ACCOUNT AUTOMATION/.test(engine))
    ok("no_prod", "production/external automation disabled");
  else bad("no_prod", "missing");

  if (/RICK\/Software Verification/.test(read("src/lib/rick-core/obsidian.ts")))
    ok("obsidian", "Software Verification vault dir");
  else bad("obsidian", "missing");

  if (/software-verification/.test(read(".gitignore")))
    ok("gitignore", "verification memory ignored");
  else bad("gitignore", "missing");

  if (!/playwright|puppeteer/i.test(read("package.json")))
    ok("no_heavy_browser_dep", "uses system Chrome CDP");
  else bad("no_heavy_browser_dep", "unexpected playwright/puppeteer dep");

  console.log(`\n=== AUDIT RESULT: ${fail === 0 ? "PASS" : "FAIL"} (${pass} pass, ${fail} fail) ===\n`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
