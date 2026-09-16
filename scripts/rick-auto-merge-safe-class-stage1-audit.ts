import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function main() {
  const smoke = spawnSync(
    "npx",
    ["tsx", "scripts/rick-auto-merge-safe-class-stage1-smoke.ts"],
    { stdio: "inherit" },
  );
  assert.equal(smoke.status, 0);

  assert.ok(existsSync("src/lib/rick-auto-merge-safe-class/index.ts"));
  assert.ok(existsSync("src/lib/rick-auto-merge-safe-class/classifier.ts"));
  assert.ok(existsSync("src/lib/rick-auto-merge-safe-class/merge-claim.ts"));
  assert.ok(
    existsSync(".hermes/development/stages/rick-auto-merge-safe-class-stage1.json"),
  );

  const mergePolicy = readFileSync(
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "utf8",
  );
  assert.ok(mergePolicy.includes("ordinary-bounded-development"));
  assert.ok(mergePolicy.includes("mechanical-post-merge-bookkeeping"));
  assert.ok(mergePolicy.includes('AUTO_MERGE_POLICY_VERSION = "2.5.0"'));
  assert.equal(BUSINESS_OPERATIONS_GATE, true);

  // This stage itself remains sensitive — must not claim auto-merge for its own impl
  const stage = JSON.parse(
    readFileSync(
      ".hermes/development/stages/rick-auto-merge-safe-class-stage1.json",
      "utf8",
    ),
  );
  assert.equal(stage.requiresHumanReview, true);

  console.log("AUTO_MERGE_SAFE_CLASS STAGE 1: PASS");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-auto-merge-safe-class-stage1 audit PASS");
}

main();
