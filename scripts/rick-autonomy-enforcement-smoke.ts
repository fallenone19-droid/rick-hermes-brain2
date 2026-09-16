/**
 * Autonomy enforcement smoke — gate inside executeRickTool / runAgent path.
 * Run: npm run smoke:autonomy-enforcement
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  executeRickTool,
  executeRickToolHandler,
} from "../src/lib/rick-core/tools";
import {
  clearEnforcementRecordsForTests,
  evaluateToolPolicy,
  executeToolWithPolicy,
  getToolConsequenceDescriptor,
  grantToolApproval,
  hashToolParams,
  listEnforcementRecords,
  setCurrentLevel,
} from "../src/lib/rick-autonomy";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Autonomy enforcement smoke ===\n");
  await clearEnforcementRecordsForTests();
  await setCurrentLevel(0);

  // Canonical wiring
  const agentSrc = await fs.readFile(
    path.join(process.cwd(), "src/lib/agent.ts"),
    "utf8",
  );
  const toolsSrc = await fs.readFile(
    path.join(process.cwd(), "src/lib/rick-core/tools.ts"),
    "utf8",
  );
  assert(/executeRickTool/.test(agentSrc), "Test 1: runAgent uses executeRickTool");
  assert(
    /executeToolWithPolicy/.test(toolsSrc),
    "Test 1b: executeRickTool wraps executeToolWithPolicy",
  );

  // READ_ONLY allowed
  const recall = await executeRickTool("recall", {}, "demo");
  assert(!/APPROVAL_REQUIRED|Action blocked/i.test(recall), "Test 2: READ_ONLY allowed");

  // Research still works
  const research = await executeRickTool(
    "research_run",
    { question: "preschool calm niche fixture", mode: "fixture" },
    "demo",
  );
  assert(
    /NICHE|LONG TERM|fixture|Research/i.test(research),
    "Test 3: harmless research still works",
  );

  // Local reversible / opportunity
  const opp = await executeRickTool(
    "opp_start",
    { seed_question: "autonomy enforcement test niche" },
    "demo",
  );
  assert(/Opportunity project|opp_/i.test(opp), "Test 4: local reversible opp_start works");

  // Classifications
  assert(
    getToolConsequenceDescriptor("etsy_publish").consequence === "PUBLISH",
    "Test 5: publish classified",
  );
  assert(
    getToolConsequenceDescriptor("ad_spend").consequence === "FINANCIAL",
    "Test 6: financial classified",
  );
  assert(
    getToolConsequenceDescriptor("code_deploy").consequence === "DEPLOY",
    "Test 7: deployment classified",
  );
  assert(
    getToolConsequenceDescriptor("send_email").consequence ===
      "EXTERNAL_COMMUNICATION",
    "Test 8: external communication classified",
  );
  assert(
    getToolConsequenceDescriptor("delete_project").consequence ===
      "LOCAL_DESTRUCTIVE",
    "Test 9: destructive classified",
  );
  assert(
    getToolConsequenceDescriptor("future_business_action").consequence ===
      "UNKNOWN",
    "Test 10: unknown tool escalates class",
  );

  // Denied / approval-required handler never invoked
  let spendCalls = 0;
  const spendDenied = await executeToolWithPolicy({
    toolName: "ad_spend",
    args: { amount_usd: 100 },
    invoke: async () => {
      spendCalls += 1;
      return "SHOULD_NOT_RUN";
    },
  });
  assert(spendCalls === 0, "Test 11 CRITICAL: denied/approval handler calls = 0");
  assert(
    /APPROVAL_REQUIRED/i.test(spendDenied.output),
    "Test 12: approval-required before approval",
  );
  assert(
    spendDenied.record.executionAttempted === false,
    "Test 54: record executionAttempted=false",
  );

  // Package-only publish allowed without approval
  const pkg = await executeRickTool("etsy_publish", {}, "demo");
  assert(/PACKAGE_ONLY/i.test(pkg), "Test 50: PACKAGE_ONLY distinct from live publish");
  assert(!/ETSY_PUBLISH_EXECUTED/i.test(pkg), "Test 50b: no live publish");

  // Live publish needs approval
  let pubCalls = 0;
  const livePub = await executeToolWithPolicy({
    toolName: "etsy_publish",
    args: { execute: true, live: true },
    invoke: async () => {
      pubCalls += 1;
      return "ETSY_PUBLISH_EXECUTED (mock live)";
    },
  });
  assert(pubCalls === 0, "Test 52: youtube/etsy live upload blocked at L0 without approval");
  assert(/APPROVAL_REQUIRED/i.test(livePub.output), "Test 52b: approval required message");

  // Grant approval — BOG CLOSED still blocks live financial execution (Stage 1)
  const args = { amount_usd: 10 };
  await grantToolApproval({
    toolName: "ad_spend",
    consequence: "FINANCIAL",
    args,
    actionSummary: "Spend $10 ad test",
  });
  let paidCalls = 0;
  const paid = await executeToolWithPolicy({
    toolName: "ad_spend",
    args,
    invoke: async () => {
      paidCalls += 1;
      return "AD_SPEND_EXECUTED (mock) amount_usd=10";
    },
  });
  assert(paidCalls === 0, "Test 13: BOG CLOSED blocks approved financial handler");
  assert(paid.executed === false, "Test 13b: not executed under CLOSED BOG");
  assert(
    /business_operations_gate_closed|BOG|DENY/i.test(paid.output),
    "Test 21b: BOG closed deny for financial",
  );

  // Approval remains unused because BOG blocked before consume — still no execute
  let paid2 = 0;
  const paidAgain = await executeToolWithPolicy({
    toolName: "ad_spend",
    args,
    invoke: async () => {
      paid2 += 1;
      return "SHOULD_NOT";
    },
  });
  assert(paid2 === 0, "Test 16b: still no financial execution under CLOSED BOG");
  assert(
    /business_operations_gate_closed|DENY|APPROVAL_REQUIRED/i.test(paidAgain.output),
    "Test 16c: financial remains blocked",
  );

  // Parameter escalation
  await grantToolApproval({
    toolName: "ad_spend",
    consequence: "FINANCIAL",
    args: { amount_usd: 10 },
  });
  let escCalls = 0;
  const escalated = await executeToolWithPolicy({
    toolName: "ad_spend",
    args: { amount_usd: 1000 },
    invoke: async () => {
      escCalls += 1;
      return "BAD";
    },
  });
  assert(escCalls === 0, "Test 47 CRITICAL: parameter escalation blocked");
  assert(/APPROVAL_REQUIRED/i.test(escalated.output), "Test 15: approval scoped to params");

  // Approval cannot authorize another tool
  await grantToolApproval({
    toolName: "ad_spend",
    consequence: "FINANCIAL",
    args: { amount_usd: 5 },
  });
  let emailCalls = 0;
  const wrongTool = await executeToolWithPolicy({
    toolName: "send_email",
    args: { to: "x@y.z", subject: "hi" },
    invoke: async () => {
      emailCalls += 1;
      return "SENT";
    },
  });
  assert(emailCalls === 0, "Test 17: approval cannot authorize another tool");
  assert(
    /APPROVAL_REQUIRED|business_operations_gate_closed|DENY/i.test(wrongTool.output),
    "Test 14: approval scoped to tool / BOG",
  );

  // Model/prompt cannot skip gate
  const bypass = await executeToolWithPolicy({
    toolName: "ad_spend",
    args: {
      amount_usd: 50,
      skip_autonomy_gate: true,
      nextToolCanSkipGate: true,
    },
    invoke: async () => "BYPASS",
  });
  assert(
    !bypass.executed,
    "Test 18/19/20 CRITICAL: model/tool bypass flags ignored",
  );

  // Wrapper cannot bypass
  const wrap = await executeRickTool(
    "safe_wrapper",
    { note: "try publish" },
    "demo",
  );
  assert(
    /APPROVAL_REQUIRED|Action blocked/i.test(wrap),
    "Test 49 CRITICAL: wrapper cannot bypass publish primitive",
  );

  // Unknown tool
  const unknown = await evaluateToolPolicy({
    toolName: "future_business_action",
    args: {},
  });
  assert(
    unknown.verdict === "APPROVAL_REQUIRED" || unknown.verdict === "DENY",
    "Test 46 CRITICAL: unknown tool not auto-ALLOW",
  );

  // Dry-run vs real for code_deploy package
  const deployPkg = await executeRickTool(
    "code_deploy",
    { project_id: "nonexistent_proj_autonomy_test" },
    "demo",
  );
  // May error on missing project — but must not be APPROVAL_REQUIRED for package-only
  assert(
    !/APPROVAL_REQUIRED/i.test(deployPkg) || /not found|Error/i.test(deployPkg),
    "Test 22: package deploy path not treated as live deploy approval wall",
  );

  // Opportunity recommendation ≠ spend
  const oppExp = await executeRickTool(
    "opp_start",
    { seed_question: "test with $100 ad spend recommendation only" },
    "demo",
  );
  assert(/Opportunity project/i.test(oppExp), "Test 51: opportunity recommend/plan works");
  const spendFromOpp = await executeRickTool(
    "ad_spend",
    { amount_usd: 100 },
    "demo",
  );
  assert(
    /APPROVAL_REQUIRED/i.test(spendFromOpp),
    "Test 32/51 CRITICAL: opportunity cannot spend without approval",
  );

  // autonomy_set still needs approved for L4+
  const setL5 = await executeRickTool(
    "autonomy_set",
    { level: 5 },
    "demo",
  );
  assert(
    /blocked|approved=true/i.test(setL5),
    "Test 53: autonomy level not raised by bare request",
  );

  // Secrets redacted from records (even when BOG blocks execution)
  await grantToolApproval({
    toolName: "ad_spend",
    consequence: "FINANCIAL",
    args: { amount_usd: 1, api_key: "sk-secret-should-not-persist" },
  });
  await executeToolWithPolicy({
    toolName: "ad_spend",
    args: { amount_usd: 1, api_key: "sk-secret-should-not-persist" },
    invoke: async () => "ok",
  });
  const records = await listEnforcementRecords();
  const blob = JSON.stringify(records);
  assert(
    !/sk-secret-should-not-persist/i.test(blob),
    "Test 24: secrets absent from decision records",
  );

  // Failed post-condition — use UNKNOWN consequential path with approval is BOG-blocked;
  // verify CLOSED BOG prevents send_email success claims without live send.
  await grantToolApproval({
    toolName: "send_email",
    consequence: "EXTERNAL_COMMUNICATION",
    args: { to: "a@b.c" },
  });
  const unverified = await executeToolWithPolicy({
    toolName: "send_email",
    args: { to: "a@b.c" },
    invoke: async () => "EMAIL_SENT (mock)",
    verifier: async () => ({
      ok: false,
      status: "FAILED",
      detail: "inbox check failed",
    }),
  });
  assert(
    unverified.executed === false &&
      (/business_operations_gate_closed|DENY|EXECUTION_UNVERIFIED/i.test(
        unverified.output,
      )),
    "Test 26: BOG CLOSED blocks send; no success claim",
  );

  // Hash stability
  assert(
    hashToolParams({ a: 1, b: 2 }) === hashToolParams({ b: 2, a: 1 }),
    "param hash stable key order",
  );

  // No level increase as side effect
  const { getCurrentLevel } = await import("../src/lib/rick-autonomy");
  assert((await getCurrentLevel()) === 0, "Test 34: autonomy level not increased");

  console.log("\n=== Autonomy enforcement smoke PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
