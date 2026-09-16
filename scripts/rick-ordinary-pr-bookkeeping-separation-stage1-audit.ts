#!/usr/bin/env npx tsx
/**
 * Audit for rick-ordinary-pr-bookkeeping-separation-stage1.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function main() {
  const smoke = spawnSync(
    "npx",
    ["tsx", "scripts/rick-ordinary-pr-bookkeeping-separation-stage1-smoke.ts"],
    { stdio: "inherit" },
  );
  assert.equal(smoke.status, 0);

  assert.ok(
    existsSync("src/lib/rick-mechanical-post-merge-bookkeeping/index.ts"),
  );
  assert.ok(
    existsSync("src/lib/rick-mechanical-post-merge-bookkeeping/engine.ts"),
  );
  assert.ok(
    existsSync("src/lib/rick-mechanical-post-merge-bookkeeping/schema.ts"),
  );
  assert.ok(
    existsSync(
      ".hermes/development/stages/rick-ordinary-pr-bookkeeping-separation-stage1.json",
    ),
  );

  const mergePolicy = readFileSync(
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "utf8",
  );
  assert.ok(mergePolicy.includes("mechanical-post-merge-bookkeeping"));
  assert.ok(mergePolicy.includes('AUTO_MERGE_POLICY_VERSION = "2.5.0"'));
  assert.ok(mergePolicy.includes("ORDINARY_TIP_IMPURE"));
  assert.ok(!mergePolicy.includes('ALLOWED_PATHS = [".hermes/'));

  const engine = readFileSync(
    "src/lib/rick-mechanical-post-merge-bookkeeping/engine.ts",
    "utf8",
  );
  assert.ok(engine.includes("runMechanicalCloseout"));
  assert.ok(engine.includes("rejectCallerSuppliedPatch"));

  const patchCompute = readFileSync(
    "src/lib/rick-mechanical-post-merge-bookkeeping/patch-compute.ts",
    "utf8",
  );
  assert.ok(patchCompute.includes("caller_supplied_patch_rejected"));

  assert.equal(BUSINESS_OPERATIONS_GATE, true);

  const stage = JSON.parse(
    readFileSync(
      ".hermes/development/stages/rick-ordinary-pr-bookkeeping-separation-stage1.json",
      "utf8",
    ),
  );
  assert.equal(stage.requiresHumanReview, true);
  assert.equal(stage.humanGate !== false || stage.requiresHumanReview, true);

  console.log("BOOKKEEPING_SEPARATION AUDIT: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-ordinary-pr-bookkeeping-separation-stage1 audit PASS");
}

main();
