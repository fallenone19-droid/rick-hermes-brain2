#!/usr/bin/env npx tsx
/**
 * Development Automation Stage 2.1 audit.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { getStage, loadRoadmap } from "../src/lib/rick-dev-orchestrator";
import {
  isManagedStatePath,
  STATIC_CANONICAL_REL_PATHS,
} from "../src/lib/rick-dev-orchestrator/managed-state";

function run(cmd: string, args: string[]): void {
  console.log(`> ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  if (r.status !== 0) {
    throw new Error(`Command failed: ${cmd} ${args.join(" ")}`);
  }
}

async function main() {
  console.log("=== audit:dev-automation-stage2-1 ===");
  run("npx", ["tsx", "scripts/rick-dev-automation-stage2-1-smoke.ts"]);
  run("npx", ["tsx", "scripts/rick-dev-automation-stage2-1-unattended-smoke.ts"]);
  run("npm", ["run", "smoke:autonomy-enforcement"]);
  run("npm", ["run", "audit:cyber-stage1"]);

  for (const p of STATIC_CANONICAL_REL_PATHS) {
    assert.equal(isManagedStatePath(p), false, p);
  }
  assert.equal(
    isManagedStatePath(".hermes/development/PENDING_APPROVAL.json"),
    true,
  );
  assert.equal(
    isManagedStatePath(".hermes/development/RICK_BUILD_ROADMAP.json"),
    false,
  );

  const roadmap = await loadRoadmap();
  assert.ok(roadmap);
  assert.equal(getStage(roadmap!, "books-stage7")?.status, "PLANNED");
  assert.notEqual(getStage(roadmap!, "books-stage7")?.status, "APPROVED");
  assert.equal(
    getStage(roadmap!, "learning-system-phase-a")?.status,
    "PLANNED",
  );
  console.log("BOOKS STAGE 7 EXECUTED: NO");
  console.log("LEARNING SYSTEM PHASE A EXECUTED: NO");
  console.log("AUDIT PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
