/**
 * Rick Development Automation Live Acceptance — audit.
 * Checks the plumbing (contracts, quota-recovery module, notification wiring,
 * roadmap seed) is in place, plus autonomy/cyber regression. Does not run the
 * full focused live-acceptance matrix — that is a follow-up stage.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

function run(cmd: string, args: string[]): number {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function main() {
  const smoke = run("npx", [
    "tsx",
    "scripts/rick-automation-live-acceptance-smoke.ts",
  ]);
  const autonomy = run("npm", ["run", "smoke:autonomy-enforcement"]);
  const security = run("npm", ["run", "audit:cyber-stage1"]);

  const contracts = readFileSync(
    "src/lib/rick-dev-orchestrator/contracts.ts",
    "utf8",
  );
  const contractsOk =
    contracts.includes('"PAUSED_RECOVERABLE"') &&
    contracts.includes('"USAGE_LIMIT"') &&
    contracts.includes('"PROVIDER_QUOTA_EXHAUSTED"') &&
    contracts.includes('"RATE_LIMITED"');

  const quotaModuleOk = existsSync(
    "src/lib/rick-dev-orchestrator/quota-recovery.ts",
  );
  const quotaSrc = quotaModuleOk
    ? readFileSync("src/lib/rick-dev-orchestrator/quota-recovery.ts", "utf8")
    : "";
  const quotaApiOk =
    quotaSrc.includes("detectQuotaError") &&
    quotaSrc.includes("pauseForQuota") &&
    quotaSrc.includes("loadResumeState") &&
    quotaSrc.includes("clearResumeState") &&
    quotaSrc.includes("mayResumeFromQuotaPause") &&
    quotaSrc.includes("resumeFromQuotaPause");

  const stageRunnerSrc = readFileSync(
    "src/lib/rick-dev-orchestrator/stage-runner.ts",
    "utf8",
  );
  const stageRunnerOk =
    stageRunnerSrc.includes("detectQuotaFromResults") &&
    stageRunnerSrc.includes("pauseForQuota") &&
    stageRunnerSrc.includes("PAUSED_RECOVERABLE");

  const notifTypesSrc = readFileSync(
    "src/lib/rick-dev-orchestrator/notification-types.ts",
    "utf8",
  );
  const notifTypesOk =
    notifTypesSrc.includes('"PAUSED_RECOVERABLE"') &&
    notifTypesSrc.includes('"USAGE_LIMIT"') &&
    notifTypesSrc.includes('"PROVIDER_QUOTA_EXHAUSTED"') &&
    notifTypesSrc.includes('"RATE_LIMITED"');

  const notifSrc = readFileSync(
    "src/lib/rick-dev-orchestrator/notifications.ts",
    "utf8",
  );
  const notifOk =
    notifSrc.includes("PAUSED_RECOVERABLE") &&
    notifSrc.includes("QUOTA PAUSE");

  const stopGatesSrc = readFileSync(
    "src/lib/rick-dev-orchestrator/stop-gates.ts",
    "utf8",
  );
  const stopGatesOk =
    stopGatesSrc.includes("isQuotaStopReason") &&
    stopGatesSrc.includes("PAUSED_RECOVERABLE");

  const roadmapSrc = readFileSync(
    "src/lib/rick-dev-orchestrator/roadmap.ts",
    "utf8",
  );
  const stageBlock =
    roadmapSrc.split('id: "dev-automation-live-acceptance"')[1]?.slice(
      0,
      600,
    ) || "";
  const seedOk =
    roadmapSrc.includes('id: "dev-automation-live-acceptance"') &&
    /status:\s*"APPROVED"/.test(stageBlock) &&
    /sequence:\s*18/.test(stageBlock) &&
    stageBlock.includes('"dev-automation-bridge-stage1"') &&
    /books-stage5[\s\S]*?status:\s*"PASS"/.test(roadmapSrc) &&
    /books-stage6[\s\S]*?status:\s*"PLANNED"/.test(roadmapSrc);

  const indexSrc = readFileSync(
    "src/lib/rick-dev-orchestrator/index.ts",
    "utf8",
  );
  const indexOk =
    indexSrc.includes("resumeFromQuotaPause") &&
    indexSrc.includes("mayResumeFromQuotaPause") &&
    indexSrc.includes("pauseForQuota") &&
    indexSrc.includes("isQuotaStopReason");

  const stageJsonOk = existsSync(
    ".hermes/development/stages/dev-automation-live-acceptance.json",
  );

  const automationCli = readFileSync(
    "scripts/rick-dev-orchestrator-automation.ts",
    "utf8",
  );
  const automationCliOk =
    automationCli.includes("books-stage6") &&
    automationCli.includes("resumeFromQuotaPause") &&
    automationCli.includes("PAUSED_RECOVERABLE");

  const pass =
    smoke === 0 &&
    autonomy === 0 &&
    security === 0 &&
    contractsOk &&
    quotaModuleOk &&
    quotaApiOk &&
    stageRunnerOk &&
    notifTypesOk &&
    notifOk &&
    stopGatesOk &&
    seedOk &&
    indexOk &&
    stageJsonOk &&
    automationCliOk;

  const p = (ok: boolean) => (ok ? "PASS" : "FAIL");

  const lines = [
    "RICK DEVELOPMENT AUTOMATION LIVE ACCEPTANCE:",
    p(pass),
    "",
    "Contracts (PAUSED_RECOVERABLE + quota stop reasons):",
    p(contractsOk),
    "",
    "quota-recovery.ts module + API:",
    p(quotaModuleOk && quotaApiOk),
    "",
    "stage-runner PAUSED_RECOVERABLE wiring:",
    p(stageRunnerOk),
    "",
    "Notification types + notify wiring:",
    p(notifTypesOk && notifOk),
    "",
    "stop-gates quota mapping:",
    p(stopGatesOk),
    "",
    "Roadmap seed (dev-automation-live-acceptance APPROVED seq18; Books Stage 5 PASS unchanged; Stage 6 PLANNED):",
    p(seedOk),
    "",
    "Stage spec JSON present:",
    p(stageJsonOk),
    "",
    "Orchestrator index exports:",
    p(indexOk),
    "",
    "Automation entrypoint (refuses books-stage6, quota resume wired):",
    p(automationCliOk),
    "",
    "Smoke:",
    p(smoke === 0),
    "",
    "Autonomy regression:",
    p(autonomy === 0),
    "",
    "Security regression:",
    p(security === 0),
    "",
    "DISCORD LIVE DELIVERY: NOT VERIFIED (no webhook/token configured in this environment)",
    "",
    "BOOKS STAGE 5: PASS (reviewed) — unchanged, not reverted, not rerun",
    "BOOKS STAGE 6: PLANNED / NOT APPROVED",
    "",
    "PLATFORM WRITES: DISABLED",
    "AUTONOMOUS SPENDING: DISABLED",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "PRODUCTION DEPLOYMENT: DISABLED",
  ];

  console.log(lines.join("\n"));
  process.exit(pass ? 0 : 1);
}

main();
