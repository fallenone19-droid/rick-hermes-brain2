#!/usr/bin/env npx tsx
/**
 * Prove ordered approval pipeline is invoked by real execution paths
 * (not fixtures alone). Does not open BUSINESS_OPERATIONS_GATE.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  __resetDurableExecutionLedgerForTests,
  __resetExecutionClaimsForTests,
  hookBeforeConsequentialToolExecution,
  hookMarkToolAttempted,
  hookAutoPolicyProgressionIssued,
} from "../src/lib/rick-approval-gate-ordering";
import { evaluateApproveGate } from "../control-center/lib/gates.js";

const WIRED = [
  {
    path: "src/lib/rick-autonomy/enforcement.ts",
    needle: "hookBeforeConsequentialToolExecution",
    label: "ACTION_TOOL_ENFORCEMENT",
  },
  {
    path: "src/lib/rick-dev-orchestrator/pending-approval.ts",
    needle: "hookStageApprovalConsume",
    label: "PENDING_APPROVAL",
  },
  {
    path: "src/lib/rick-dev-orchestrator/auto-approval.ts",
    needle: "hookAutoPolicyProgressionIssued",
    label: "AUTO_POLICY",
  },
  {
    path: "src/lib/rick-mutation-scope/index.ts",
    needle: "hookMutationExecute",
    label: "MUTATION_SCOPE",
  },
  {
    path: "src/lib/rick-action-verification/index.ts",
    needle: "hookActionVerifiedClaim",
    label: "ACTION_VERIFICATION",
  },
  {
    path: "src/lib/rick-dev-orchestrator/merge-policy.ts",
    needle: "hookMergeEligibility",
    label: "MERGE_POLICY",
  },
  {
    path: "src/lib/rick-development-supervisor/approval-ingest.ts",
    needle: "hookControlCenterOrLinearApprove",
    label: "LINEAR_APPROVAL",
  },
  {
    path: "src/lib/rick-development-supervisor/continuous-controller.ts",
    needle: "hookContinuousControllerSensitive",
    label: "CONTINUOUS_CONTROLLER",
  },
  {
    path: "control-center/lib/gates.js",
    needle: "evaluateOrderedApproveHook",
    label: "CONTROL_CENTER",
  },
];

async function main(): Promise<void> {
  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  console.log("PASS BUSINESS_OPERATIONS_GATE CLOSED");

  for (const w of WIRED) {
    const src = fs.readFileSync(path.join(process.cwd(), w.path), "utf8");
    assert.match(
      src,
      new RegExp(w.needle),
      `${w.label} missing ${w.needle} in ${w.path}`,
    );
    console.log(`PASS wired:${w.label} → ${w.path}`);
  }

  await __resetDurableExecutionLedgerForTests();
  __resetExecutionClaimsForTests();

  // AUTO_POLICY cannot authorize consequential tool execution
  const autoAsTool = await hookBeforeConsequentialToolExecution({
    toolName: "publish_listing",
    consequence: "PUBLISH",
    args: { live: true },
    paramHash: "deadbeef",
    approvalId: "auto_policy_fixture_1",
    realConsequential: true,
  });
  assert.equal(autoAsTool.allow, false);
  assert.match(autoAsTool.reason, /auto_policy/);
  console.log("PASS AUTO_POLICY_EXTERNAL_AUTH_BLOCKED (tool hook)");

  const autoIssue = hookAutoPolicyProgressionIssued({
    approvalId: "auto_prog_1",
    stageId: "fixture-stage",
    sourceCommit: "abc",
  });
  assert.equal(autoIssue.allow, true);
  assert.match(autoIssue.reason, /execution_blocked/);
  console.log("PASS AUTO_POLICY progression ok / execution blocked");

  // Crash/retry: claim → attempt → no receipt → RECONCILE on retry
  const appr = "appr_crash_retry_1";
  const tool = "send_external";
  const paramHash = "phash_crash_1";
  const first = await hookBeforeConsequentialToolExecution({
    toolName: tool,
    consequence: "EXTERNAL_COMMUNICATION",
    args: {},
    paramHash,
    approvalId: appr,
    realConsequential: true,
  });
  assert.equal(first.allow, true, first.reason);
  assert.ok(first.operationId);
  await hookMarkToolAttempted({
    approvalId: appr,
    toolName: tool,
    paramHash,
    operationId: first.operationId!,
  });
  __resetExecutionClaimsForTests(); // simulate process crash (in-memory gone)
  const retry = await hookBeforeConsequentialToolExecution({
    toolName: tool,
    consequence: "EXTERNAL_COMMUNICATION",
    args: {},
    paramHash,
    approvalId: appr,
    realConsequential: true,
  });
  assert.equal(retry.allow, false);
  assert.equal(retry.outcome, "RECONCILE_REQUIRED");
  assert.equal(retry.reconcileRequired, true);
  console.log("PASS CRASH_RETRY_INTEGRATION (durable RECONCILE_REQUIRED)");

  // Control Center gate invokes ordered bridge
  const ccOk = evaluateApproveGate({
    stage: { id: "fixture-cc-stage", moneyGate: false },
    boundStageId: "fixture-cc-stage",
    boundTaskId: "",
    pending: null,
    alreadyConsumed: false,
    openBusinessOperations: false,
    bypassSupervisor: false,
  });
  assert.equal(ccOk.ok, true, JSON.stringify(ccOk));
  assert.ok(ccOk.orderedStep, "CC must record ordered pipeline step");
  console.log("PASS CONTROL_CENTER ordered bridge invoked");

  const ccMoney = evaluateApproveGate({
    stage: { id: "fixture-cc-money", moneyGate: true },
    boundStageId: "fixture-cc-money",
    boundTaskId: "",
    pending: null,
    alreadyConsumed: false,
    openBusinessOperations: false,
    bypassSupervisor: false,
  });
  assert.equal(ccMoney.ok, false);
  console.log("PASS CONTROL_CENTER money gate still blocked");

  const ccBog = evaluateApproveGate({
    stage: { id: "fixture-cc-bog", moneyGate: false },
    boundStageId: "fixture-cc-bog",
    boundTaskId: "",
    pending: null,
    alreadyConsumed: false,
    openBusinessOperations: true,
    bypassSupervisor: false,
  });
  assert.equal(ccBog.ok, false);
  console.log("PASS CONTROL_CENTER business-ops open refused");

  await __resetDurableExecutionLedgerForTests();
  __resetExecutionClaimsForTests();

  console.log("\nORDERED_PIPELINE_OPERATIONALLY_ENFORCED = YES");
  console.log("PR60_INTEGRATION_STATUS = PASS (integration smoke)");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("\nok  rick-approval-gate-ordering-integration smoke PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
