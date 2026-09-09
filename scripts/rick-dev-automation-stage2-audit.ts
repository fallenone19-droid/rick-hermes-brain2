#!/usr/bin/env npx tsx
/**
 * Development Automation Stage 2 audit — regressions + books-stage7 guard.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { getStage, loadRoadmap } from "../src/lib/rick-dev-orchestrator";

function run(cmd: string, args: string[]): void {
  console.log(`> ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  if (r.status !== 0) {
    throw new Error(`Command failed: ${cmd} ${args.join(" ")}`);
  }
}

async function main() {
  console.log("=== audit:dev-automation-stage2 ===");
  run("npx", ["tsx", "scripts/rick-dev-automation-stage2-smoke.ts"]);

  // Light regressions (existing)
  run("npm", ["run", "smoke:autonomy-enforcement"]);
  run("npm", ["run", "audit:cyber-stage1"]);

  const roadmap = await loadRoadmap();
  assert.ok(roadmap);
  assert.equal(getStage(roadmap!, "books-stage7")?.status, "PLANNED");
  assert.notEqual(getStage(roadmap!, "books-stage7")?.status, "APPROVED");
  assert.equal(getStage(roadmap!, "books-stage6")?.status, "PASS");
  console.log("BOOKS STAGE 7 EXECUTED: NO");
  console.log("AUDIT PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
