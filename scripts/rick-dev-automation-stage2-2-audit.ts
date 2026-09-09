#!/usr/bin/env npx tsx
/**
 * Development Automation Stage 2.2 audit.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { getStage, loadRoadmap, isManagedStatePath } from "../src/lib/rick-dev-orchestrator";
import { STATIC_CANONICAL_REL_PATHS } from "../src/lib/rick-dev-orchestrator/managed-state";

function run(cmd: string, args: string[]): void {
  console.log(`> ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  if (r.status !== 0) {
    throw new Error(`Command failed: ${cmd} ${args.join(" ")}`);
  }
}

async function main() {
  console.log("=== audit:dev-automation-stage2-2 ===");
  run("npx", ["tsx", "scripts/rick-dev-automation-stage2-2-smoke.ts"]);

  // Regressions from Stage 2 / 2.1 / gates
  run("npm", ["run", "smoke:dev-automation-stage2-1"]);
  run("npm", ["run", "smoke:autonomy-enforcement"]);
  run("npm", ["run", "audit:cyber-stage1"]);

  for (const p of STATIC_CANONICAL_REL_PATHS) {
    assert.equal(isManagedStatePath(p), false, p);
  }
  assert.equal(
    isManagedStatePath(".hermes/development/DEVELOPMENT_OUTPUT.json"),
    true,
  );
  assert.equal(
    isManagedStatePath(".hermes/development/AUTO_APPROVAL_LEDGER.jsonl"),
    true,
  );
  assert.equal(
    isManagedStatePath(".hermes/development/RICK_BUILD_ROADMAP.json"),
    false,
  );

  const roadmap = await loadRoadmap();
  assert.ok(roadmap);
  assert.equal(getStage(roadmap!, "books-stage7")?.status, "PLANNED");
  assert.equal(
    getStage(roadmap!, "learning-system-phase-a")?.status,
    "PLANNED",
  );
  assert.equal(
    getStage(roadmap!, "automation-safe-stage-a")?.autoApprovalEligible,
    true,
  );
  assert.equal(
    getStage(roadmap!, "learning-system-phase-a")?.autoApprovalEligible,
    false,
  );
  assert.equal(
    getStage(roadmap!, "books-stage7")?.autoApprovalEligible,
    false,
  );

  console.log("BOOKS STAGE 7 EXECUTED: NO");
  console.log("LEARNING SYSTEM PHASE A EXECUTED: NO");
  console.log("BOOKS STAGE 7: HISTORICAL PASS — LIVE LONG-FORM NOT PROVEN");
  console.log("AUDIT PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
