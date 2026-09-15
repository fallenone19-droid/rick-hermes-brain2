/**
 * Rick Control Center Stage 1 smoke.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  CONTROL_CENTER_STAGE_ID,
  controlCenterFilesPresent,
  protectionsIntact,
} from "../src/lib/rick-control-center/acceptance";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { getStage } from "../src/lib/rick-dev-orchestrator/roadmap";
import type { BuildRoadmap } from "../src/lib/rick-dev-orchestrator/contracts";

function main(): void {
  console.log("=== Rick Control Center Stage 1 smoke ===\n");
  const root = process.cwd();

  const files = controlCenterFilesPresent(root);
  console.log(`${files.ok ? "PASS" : "FAIL"} required files`);
  if (!files.ok) {
    console.error("missing", files.missing);
    process.exit(1);
  }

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
  const stage = getStage(roadmap, CONTROL_CENTER_STAGE_ID);
  if (!stage) {
    console.error("stage not registered");
    process.exit(1);
  }
  if (stage.status !== "PASS" && stage.status !== "PLANNED") {
    console.error(`unexpected stage status ${stage.status}`);
    process.exit(1);
  }
  // After durable PASS, humanGate may remain historically true on the stage
  // record; continuous standing authority governs future ordinary stages.
  if (stage.status === "PLANNED") {
    if (stage.autoApprovalEligible !== false || stage.autoMergeEligible !== false) {
      console.error("auto-approval/merge eligibility must be false while PLANNED");
      process.exit(1);
    }
    if (stage.humanGate !== true) {
      console.error("humanGate must be true while PLANNED");
      process.exit(1);
    }
  }
  if (stage.moneyGate) {
    console.error("moneyGate must be false");
    process.exit(1);
  }
  if (stage.status === "APPROVED") {
    console.error("static roadmap must not store APPROVED (STAGE_RUNTIME overlay only)");
    process.exit(1);
  }
  console.log(`PASS stage registered status=${stage.status} humanGate=${stage.humanGate}`);

  const tests = spawnSync(
    process.execPath,
    ["--test", "--test-concurrency=1", "test/smoke.test.js", "test/auth.test.js", "test/tasks.test.js", "test/approvals.test.js", "test/honesty.test.js"],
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

  if (!existsSync("control-center/public/manifest.webmanifest")) {
    process.exit(1);
  }
  const tmp = mkdtempSync(path.join(tmpdir(), "cc-smoke-"));
  writeFileSync(path.join(tmp, "ok.txt"), "isolated", "utf8");
  console.log("\nok  rick-control-center-stage1 smoke PASS");
}

main();
