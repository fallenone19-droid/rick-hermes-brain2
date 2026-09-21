#!/usr/bin/env npx tsx
/**
 * Rick Control Center Stage 3 — task command live execution smoke.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { controlCenterTaskCommandFixtures } from "../src/lib/rick-control-center-task-command";
import { protectionsIntact } from "../src/lib/rick-control-center/acceptance";
import { getStage } from "../src/lib/rick-dev-orchestrator/roadmap";
import type { BuildRoadmap } from "../src/lib/rick-dev-orchestrator/contracts";
import { classifyStandingAuthority } from "../src/lib/rick-development-supervisor/standing-authority";

const STAGE_ID = "rick-control-center-stage3-task-command-live-execution";

function main(): void {
  console.log("=== Rick Control Center Stage 3 smoke ===\n");
  const root = process.cwd();

  if (BUSINESS_OPERATIONS_GATE !== true) {
    console.error("BUSINESS_OPERATIONS_GATE weakened");
    process.exit(1);
  }
  console.log("PASS BUSINESS_OPERATIONS_GATE CLOSED");

  const required = [
    "src/lib/rick-control-center-task-command/index.ts",
    "src/lib/rick-control-center-task-command/task-command.ts",
    "src/lib/rick-control-center-task-command/fixtures.ts",
    "src/lib/rick-control-center-task-command/types.ts",
    "control-center/lib/task-command.js",
    "control-center/server.js",
    "control-center/test/stage3.test.js",
    ".hermes/development/stages/rick-control-center-stage3-task-command-live-execution.json",
  ];
  const missing = required.filter((f) => !existsSync(path.join(root, f)));
  if (missing.length) {
    console.error("missing files", missing);
    process.exit(1);
  }
  console.log("PASS required files");

  const server = readFileSync("control-center/server.js", "utf8");
  const layout = readFileSync("control-center/lib/layout.js", "utf8");
  const nav = existsSync("control-center/lib/nav.js")
    ? readFileSync("control-center/lib/nav.js", "utf8")
    : "";
  const checks: Array<[string, boolean]> = [
    ["/tasks/command route", /\/tasks\/command/.test(server)],
    ["taskCommandPage", /function taskCommandPage/.test(server)],
    ["/api/task-commands", /\/api\/task-commands/.test(server)],
    ["stage 3 health", /stage:\s*3/.test(server)],
    [
      "Task Command nav",
      /\/tasks\/command/.test(layout) || /\/tasks\/command/.test(nav),
    ],
    ["HUMAN ATTENTION", /HUMAN ATTENTION REQUIRED/.test(layout)],
    ["no shell UI", !/unrestricted.?shell.?enabled/i.test(server)],
  ];
  const failed = checks.filter(([, ok]) => !ok).map(([n]) => n);
  if (failed.length) {
    console.error("surface checks failed", failed);
    process.exit(1);
  }
  console.log("PASS task-command surfaces");

  const prot = protectionsIntact(root);
  console.log(`${prot.ok ? "PASS" : "FAIL"} protections: ${prot.detail}`);
  if (!prot.ok) process.exit(1);

  const fixtures = controlCenterTaskCommandFixtures();
  if (
    !fixtures.ordinaryOk ||
    !fixtures.completeOk ||
    !fixtures.sensitiveHumanAttention ||
    !fixtures.repairPath ||
    !fixtures.forbidShell ||
    !fixtures.forbidKeys ||
    !fixtures.forbidCommerce ||
    !fixtures.forbidBog ||
    !fixtures.forbidAuth
  ) {
    console.error("fixtures failed", fixtures);
    process.exit(1);
  }
  console.log("PASS task-command engine fixtures");

  const roadmap = JSON.parse(
    readFileSync(".hermes/development/RICK_BUILD_ROADMAP.json", "utf8"),
  ) as BuildRoadmap;
  const stage = getStage(roadmap, STAGE_ID);
  if (!stage) {
    console.error("stage not registered");
    process.exit(1);
  }
  const spec = JSON.parse(
    readFileSync(
      `.hermes/development/stages/${STAGE_ID}.json`,
      "utf8",
    ),
  );
  const decision = classifyStandingAuthority({ stage, stageSpec: spec });
  if (
    (stage.status === "PLANNED" ||
      stage.status === "IN_PROGRESS" ||
      stage.status === "ACTIVE") &&
    decision.class !== "ORDINARY_DEVELOPMENT"
  ) {
    console.error(`expected ORDINARY_DEVELOPMENT, got ${decision.class}`);
    process.exit(1);
  }
  console.log(
    `PASS stage registered status=${stage.status} class=${decision.class}`,
  );

  const tests = spawnSync(
    process.execPath,
    [
      "--test",
      "--test-concurrency=1",
      "test/stage3.test.js",
      "test/stage2.test.js",
      "test/smoke.test.js",
      "test/tasks.test.js",
    ],
    {
      cwd: path.join(root, "control-center"),
      stdio: "inherit",
      env: { ...process.env },
    },
  );
  if ((tests.status ?? 1) !== 0) {
    console.error("control-center tests failed");
    process.exit(1);
  }
  console.log("PASS control-center node tests");

  console.log("CONTROL CENTER STAGE 3: PASS");
  console.log("TASK COMMAND LIVE EXECUTION: PASS");
  console.log("SENSITIVE → HUMAN ATTENTION REQUIRED: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-control-center-stage3-task-command-live-execution smoke PASS");
}

main();
