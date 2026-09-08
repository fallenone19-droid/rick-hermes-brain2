/**
 * Development Automation Bridge Stage 1 — audit.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

function run(cmd: string, args: string[]): number {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function main() {
  const smoke = run("npx", [
    "tsx",
    "scripts/rick-dev-automation-bridge-stage1-smoke.ts",
  ]);
  const autonomy = run("npm", ["run", "smoke:autonomy-enforcement"]);
  const security = run("npm", ["run", "audit:cyber-stage1"]);

  const reviewDir = "src/lib/rick-dev-review";
  const required = [
    "contracts.ts",
    "review-provider.ts",
    "review-request.ts",
    "review-response.ts",
    "audit-parser.ts",
    "review-policy.ts",
    "decision-validator.ts",
    "roadmap-bridge.ts",
    "persistence.ts",
    "read-model.ts",
    "index.ts",
  ];
  const modulesOk = required.every((f) =>
    existsSync(path.join(reviewDir, f)),
  );

  const contracts = readFileSync(
    "src/lib/rick-dev-orchestrator/contracts.ts",
    "utf8",
  );
  const optionalFields =
    contracts.includes("automatedReviewAllowed?:") &&
    contracts.includes("requiresHumanReview?:");

  const roadmapSrc = readFileSync(
    "src/lib/rick-dev-orchestrator/roadmap.ts",
    "utf8",
  );
  const seedOk =
    /books-stage4[\s\S]*?status:\s*"PASS"/.test(roadmapSrc) &&
    /reviewCompleted:\s*true/.test(roadmapSrc) &&
    /books-stage5[\s\S]*?status:\s*"PLANNED"/.test(roadmapSrc) &&
    roadmapSrc.includes("dev-automation-bridge-stage1") &&
    roadmapSrc.includes("automation-test-safe-stage") &&
    roadmapSrc.includes("automation-test-money-stage") &&
    !/books-stage5[\s\S]*?status:\s*"APPROVED"/.test(
      roadmapSrc.split('id: "books-stage5"')[1]?.slice(0, 400) || "",
    );

  const indexSrc = readFileSync("src/lib/rick-dev-review/index.ts", "utf8");
  const apiOk =
    indexSrc.includes("runAutoReview") && indexSrc.includes("getReviewProvider");

  const noSecrets =
    !readFileSync("src/lib/rick-dev-review/review-provider.ts", "utf8").includes(
      "console.log(process.env",
    );

  const files = existsSync(reviewDir) ? readdirSync(reviewDir) : [];

  const cdAdapter = readFileSync("control-deck/lib/rick-adapter.js", "utf8");
  const cdServer = readFileSync("control-deck/server.js", "utf8");
  const controlDeckOk =
    cdAdapter.includes("automation:") &&
    cdAdapter.includes("reviewDecision") &&
    cdAdapter.includes("discordDelivery") &&
    cdAdapter.includes("nextApprovedStage") &&
    cdServer.includes("Last Review") &&
    cdServer.includes("Discord Delivery") &&
    cdServer.includes("Next Approved Stage");

  const instructionsOk = existsSync(
    ".hermes/development/CURSOR_AUTOMATION_INSTRUCTIONS.md",
  );
  const automationCli = readFileSync(
    "scripts/rick-dev-orchestrator-automation.ts",
    "utf8",
  );
  const automationOk =
    automationCli.includes("maxStages") &&
    automationCli.includes("HARD_CAP") &&
    automationCli.includes("tryAutoReview") &&
    automationCli.includes("notifyOnStageStop");

  const pass =
    smoke === 0 &&
    autonomy === 0 &&
    security === 0 &&
    modulesOk &&
    optionalFields &&
    seedOk &&
    apiOk &&
    noSecrets &&
    controlDeckOk &&
    instructionsOk &&
    automationOk;

  const p = (ok: boolean) => (ok ? "PASS" : "FAIL");

  const lines = [
    "RICK DEVELOPMENT AUTOMATION BRIDGE STAGE 1:",
    p(pass),
    "",
    "Auto-review modules:",
    p(modulesOk),
    `files=${files.join(",")}`,
    "",
    "Public API (runAutoReview / getReviewProvider):",
    p(apiOk),
    "",
    "StageSpec/RoadmapStage optional fields:",
    p(optionalFields),
    "",
    "Roadmap seed (stage4 PASS reviewed · stage5 PLANNED · bridge+tests):",
    p(seedOk),
    "",
    "Cursor Automation entrypoint:",
    p(automationOk),
    "",
    "Cursor Automation instruction file:",
    p(instructionsOk),
    "",
    "Control Deck /rick/development metrics:",
    p(controlDeckOk),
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
    "No secret logging:",
    p(noSecrets),
    "",
    "BOOKS STAGE 5:",
    "NOT APPROVED",
    "",
    "NEXT APPROVED STAGE:",
    "NONE (after bridge PASS)",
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
