/**
 * Rick Control Center Stage 2 smoke.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  CONTROL_CENTER_STAGE2_ID,
  controlCenterStage2FilesPresent,
  protectionsIntact,
  stage2SurfacesPresent,
} from "../src/lib/rick-control-center/acceptance";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { getStage } from "../src/lib/rick-dev-orchestrator/roadmap";
import type { BuildRoadmap } from "../src/lib/rick-dev-orchestrator/contracts";
import { classifyStandingAuthority } from "../src/lib/rick-development-supervisor/standing-authority";

function main(): void {
  console.log("=== Rick Control Center Stage 2 smoke ===\n");
  const root = process.cwd();

  const files = controlCenterStage2FilesPresent(root);
  console.log(`${files.ok ? "PASS" : "FAIL"} required files`);
  if (!files.ok) {
    console.error("missing", files.missing);
    process.exit(1);
  }

  const surfaces = stage2SurfacesPresent(root);
  console.log(`${surfaces.ok ? "PASS" : "FAIL"} surfaces: ${surfaces.detail}`);
  if (!surfaces.ok) process.exit(1);

  const prot = protectionsIntact(root);
  console.log(`${prot.ok ? "PASS" : "FAIL"} protections: ${prot.detail}`);
  if (!prot.ok) process.exit(1);

  if (BUSINESS_OPERATIONS_GATE !== true) {
    console.error("BUSINESS_OPERATIONS_GATE weakened");
    process.exit(1);
  }
  console.log("PASS BUSINESS_OPERATIONS_GATE unchanged");

  const roadmap = JSON.parse(
    readFileSync(
      path.join(process.cwd(), ".hermes/development/RICK_BUILD_ROADMAP.json"),
      "utf8",
    ),
  ) as BuildRoadmap;
  const stage = getStage(roadmap, CONTROL_CENTER_STAGE2_ID);
  if (!stage) {
    console.error("stage not registered");
    process.exit(1);
  }
  if (stage.moneyGate) {
    console.error("moneyGate must be false");
    process.exit(1);
  }
  const spec = JSON.parse(
    readFileSync(
      path.join(
        process.cwd(),
        ".hermes/development/stages/rick-control-center-stage2.json",
      ),
      "utf8",
    ),
  );
  const decision = classifyStandingAuthority({ stage, stageSpec: spec });
  console.log(
    `PASS stage registered status=${stage.status} class=${decision.class} humanGate=${stage.humanGate}`,
  );
  if (
    stage.status === "PLANNED" ||
    stage.status === "IN_PROGRESS" ||
    stage.status === "ACTIVE"
  ) {
    if (decision.class !== "ORDINARY_DEVELOPMENT") {
      console.error(`expected ORDINARY_DEVELOPMENT, got ${decision.class}`);
      process.exit(1);
    }
  }

  const standingSrc = readFileSync(
    path.join(root, "src/lib/rick-development-supervisor/standing-authority.ts"),
    "utf8",
  );
  // Ensure this stage did not rewrite standing-authority policy
  if (!standingSrc.includes("export function classifyStandingAuthority")) {
    console.error("standing-authority export missing");
    process.exit(1);
  }
  console.log("PASS standing-authority policy file untouched structurally");

  const tests = spawnSync(
    process.execPath,
    [
      "--test",
      "--test-concurrency=1",
      "test/smoke.test.js",
      "test/stage2.test.js",
      "test/auth.test.js",
      "test/tasks.test.js",
      "test/approvals.test.js",
      "test/honesty.test.js",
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

  if (!existsSync("control-center/public/live-refresh.js")) process.exit(1);
  console.log("\nok  rick-control-center-stage2 smoke PASS");
}

main();
