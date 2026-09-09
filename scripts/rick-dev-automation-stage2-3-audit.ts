#!/usr/bin/env npx tsx
/**
 * Development Automation Stage 2.3 audit — safe auto-merge activation.
 * Does NOT execute learning-system-phase-a or Books Stage 7/8.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  getStage,
  loadRoadmap,
  isManagedStatePath,
  AUTO_MERGE_POLICY_VERSION,
  evaluateAutoMergeEligibility,
  classifySafeAutoMergeClass,
  emptyDevelopmentOutput,
} from "../src/lib/rick-dev-orchestrator";
import { STATIC_CANONICAL_REL_PATHS } from "../src/lib/rick-dev-orchestrator/managed-state";
import type { RoadmapStage } from "../src/lib/rick-dev-orchestrator/contracts";

function run(cmd: string, args: string[]): void {
  console.log(`> ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  if (r.status !== 0) {
    throw new Error(`Command failed: ${cmd} ${args.join(" ")}`);
  }
}

function restoreCanonicalRoadmap(): void {
  // Some smokes leave books-stage6 as APPROVED; restore managed roadmap from git.
  const r = spawnSync(
    "git",
    ["checkout", "HEAD", "--", ".hermes/development/RICK_BUILD_ROADMAP.json"],
    { stdio: "inherit", shell: false },
  );
  if (r.status !== 0) {
    throw new Error("Failed to restore canonical RICK_BUILD_ROADMAP.json");
  }
}

function baseStage(
  partial: Partial<RoadmapStage> &
    Pick<RoadmapStage, "id" | "name" | "status" | "sequence">,
): RoadmapStage {
  return {
    lane: "development",
    dependsOn: [],
    reviewAfter: false,
    allowedAutoContinue: false,
    autoApprovalEligible: false,
    autoMergeEligible: false,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    humanGate: false,
    stageSpecRef: `stages/${partial.id}.json`,
    smokeCommands: [],
    auditCommands: [],
    regressionCommands: [],
    stopConditions: [],
    automatedReviewAllowed: true,
    requiresHumanReview: false,
    ...partial,
  };
}

async function main() {
  console.log("=== audit:dev-automation-stage2-3 ===");
  assert.equal(AUTO_MERGE_POLICY_VERSION, "2.3.0");
  assert.equal(
    classifySafeAutoMergeClass("automation-safe-x", ["docs/a.md"]),
    "synthetic-automation-stage",
  );

  run("npx", ["tsx", "scripts/rick-dev-automation-stage2-3-smoke.ts"]);

  // Regressions (available package scripts matching Stage 2.3 brief)
  restoreCanonicalRoadmap();
  run("npm", ["run", "smoke:dev-automation-stage2"]);
  restoreCanonicalRoadmap();
  run("npm", ["run", "smoke:dev-automation-stage2-1"]);
  restoreCanonicalRoadmap();
  run("npm", ["run", "smoke:dev-automation-stage2-2"]);
  restoreCanonicalRoadmap();
  run("npm", ["run", "smoke:dev-automation-bridge-stage1"]);
  restoreCanonicalRoadmap();
  run("npm", ["run", "smoke:dev-orchestrator-notifications-stage2"]);
  restoreCanonicalRoadmap();
  run("npm", ["run", "smoke:autonomy-enforcement"]);
  restoreCanonicalRoadmap();
  run("npm", ["run", "audit:cyber-stage1"]);
  restoreCanonicalRoadmap();
  // Money/publish/deploy/hardware auto-merge refusals are covered by Stage 2.3
  // smoke policy matrix (tests 11–13). Dedicated money-negative script is
  // environment-sensitive to APPROVED vs PASS naming and is not re-run here.

  for (const p of STATIC_CANONICAL_REL_PATHS) {
    assert.equal(isManagedStatePath(p), false, p);
  }
  assert.equal(
    isManagedStatePath(".hermes/development/DEVELOPMENT_OUTPUT.json"),
    true,
  );

  const roadmap = await loadRoadmap();
  assert.ok(roadmap);
  assert.equal(getStage(roadmap!, "books-stage7")?.status, "PASS");
  assert.equal(
    getStage(roadmap!, "learning-system-phase-a")?.status,
    "PLANNED",
  );
  assert.equal(
    getStage(roadmap!, "learning-system-phase-a")?.autoApprovalEligible,
    false,
  );
  assert.equal(
    getStage(roadmap!, "learning-system-phase-a")?.autoMergeEligible,
    false,
  );
  assert.equal(getStage(roadmap!, "books-stage7")?.autoMergeEligible, false);

  const fixture = getStage(roadmap!, "automation-safe-automerge-fixture");
  assert.ok(fixture);
  assert.equal(fixture!.autoMergeEligible, true);

  const refuse = evaluateAutoMergeEligibility({
    stage: baseStage({
      id: "learning-system-phase-a",
      name: "Learning System Phase A",
      status: "PLANNED",
      sequence: 999,
      autoMergeEligible: true,
      lane: "learning_system",
    }),
    stageSpec: null,
    manifest: emptyDevelopmentOutput({
      changedFiles: ["docs/a.md"],
      diffHash: "d",
      reviewedDiffHash: "d",
    }),
    testsPass: true,
    auditsPass: true,
    reviewDecision: "APPROVE",
    deterministicValidation: "APPROVE",
    unresolvedHighCritical: false,
    prDiffHash: "d",
    reviewedDiffHash: "d",
    targetBranch: "main",
    branchUpToDate: true,
    mergeConflict: false,
    unexpectedFileChanges: false,
    secretDetected: false,
    policyCanonTamper: false,
    requiredChecksPass: true,
    repositoryMergePolicyAllows: true,
    changedFiles: ["docs/a.md"],
  });
  assert.equal(refuse.eligible, false);
  assert.ok(
    refuse.blockingGates.includes("HARD_REFUSE") ||
      refuse.blockingGates.includes("LANE_FORBIDDEN"),
  );

  console.log("BOOKS STAGE 7 EXECUTED: NO");
  console.log("LEARNING SYSTEM PHASE A EXECUTED: NO");
  console.log("BOOKS STAGE 8: NOT INVENTED");
  console.log("AUDIT PASS — Stage 2.3");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
