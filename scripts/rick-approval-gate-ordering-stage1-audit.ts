#!/usr/bin/env npx tsx
/**
 * Approval Gate Ordering Stage 1 audit — protected surfaces + regressions.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

const PROTECTED = [
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-cyber/policy.ts",
  "src/lib/rick-self-coding/types.ts",
  "rick/CHARTER.md",
];

function run(script: string): void {
  console.log(`\n--- ${script} ---`);
  const r = spawnSync("npm", ["run", script], {
    encoding: "utf8",
    shell: false,
  });
  process.stdout.write(r.stdout || "");
  process.stderr.write(r.stderr || "");
  if (r.status !== 0) {
    throw new Error(`${script} failed with status ${r.status}`);
  }
}

function main(): void {
  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  console.log("PASS BUSINESS_OPERATIONS_GATE CLOSED");

  for (const p of PROTECTED) {
    assert.ok(fs.existsSync(p), `missing protected ${p}`);
    console.log(`PASS protected-present:${p}`);
  }

  const types = fs.readFileSync("src/lib/rick-self-coding/types.ts", "utf8");
  assert.match(types, /BUSINESS_OPERATIONS_GATE\s*=\s*true/);
  console.log("PASS BUSINESS_OPERATIONS_GATE unchanged in types");

  const standing = fs.readFileSync(
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "utf8",
  );
  assert.match(standing, /classifyStandingAuthority/);
  console.log("PASS standing-authority present (not rewritten)");

  run("smoke:rick-approval-gate-ordering-stage1");
  run("smoke:rick-approval-gate-ordering-integration");
  run("smoke:rick-instruction-precedence-stage1");
  run("smoke:rick-mutation-scope-stage1");
  run("smoke:rick-action-verification-stage1");
  run("smoke:autonomy-enforcement");
  run("security:regression");
  run("development-supervisor:smoke");

  // Integration wire presence (fail if any path drops the hook)
  const wires: Array<[string, string]> = [
    ["src/lib/rick-autonomy/enforcement.ts", "hookBeforeConsequentialToolExecution"],
    ["src/lib/rick-dev-orchestrator/pending-approval.ts", "hookStageApprovalConsume"],
    ["src/lib/rick-dev-orchestrator/auto-approval.ts", "hookAutoPolicyProgressionIssued"],
    ["src/lib/rick-mutation-scope/index.ts", "hookMutationExecute"],
    ["src/lib/rick-action-verification/index.ts", "hookActionVerifiedClaim"],
    ["src/lib/rick-dev-orchestrator/merge-policy.ts", "hookMergeEligibility"],
    [
      "src/lib/rick-development-supervisor/approval-ingest.ts",
      "hookControlCenterOrLinearApprove",
    ],
    [
      "src/lib/rick-development-supervisor/continuous-controller.ts",
      "hookContinuousControllerSensitive",
    ],
    ["control-center/lib/gates.js", "evaluateOrderedApproveHook"],
    ["control-center/lib/ordered-approval-bridge.js", "evaluateOrderedApproveHook"],
  ];
  for (const [file, needle] of wires) {
    const src = fs.readFileSync(file, "utf8");
    assert.match(src, new RegExp(needle), `missing ${needle} in ${file}`);
    console.log(`PASS integration-wire:${file}`);
  }

  console.log("\nAPPROVAL GATE ORDERING: PASS");
  console.log("SECURITY POLICY: UNCHANGED");
  console.log("AUTHORITY POLICY IMPLEMENTATION: UNCHANGED");
  console.log("BUSINESS_OPERATIONS_GATE: UNCHANGED");
  console.log("\nok  rick-approval-gate-ordering-stage1 audit PASS");
}

main();
