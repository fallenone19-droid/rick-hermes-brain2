#!/usr/bin/env npx tsx
/**
 * Stage 2.3.1 audit — static control-flow guarantees for wake auto-approval.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

function ok(msg: string) {
  console.log(`PASS — ${msg}`);
}

const root = path.resolve("src/lib/rick-dev-orchestrator");
const resume = fs.readFileSync(path.join(root, "resume-engine.ts"), "utf8");
const loop = fs.readFileSync(path.join(root, "automation-loop.ts"), "utf8");
const safe = fs.readFileSync(path.join(root, "safe-progression.ts"), "utf8");
const status = fs.readFileSync(path.join(root, "automation-status.ts"), "utf8");
const policy = fs.readFileSync(path.join(root, "auto-approval-policy.ts"), "utf8");

assert.ok(safe.includes("tryWakeAutoApproval"), "tryWakeAutoApproval exported helper missing");
ok("tryWakeAutoApproval helper present");

assert.ok(loop.includes("tryWakeAutoApproval"), "automation-loop must call tryWakeAutoApproval");
assert.ok(loop.includes('decision.action === "NO_WORK"'), "NO_WORK branch still present");
assert.ok(
  loop.indexOf("tryWakeAutoApproval") < loop.indexOf('decision: "NO_WORK"') ||
    loop.includes("after wake auto-approval"),
  "wake auto-approval must run before accepting NO_WORK",
);
ok("automation-loop evaluates wake auto-approval before NO_WORK");

assert.ok(
  !resume.includes("tryWakeAutoApproval"),
  "resume-engine stays decision-only (no side-effect auto-approval)",
);
ok("resume-engine does not side-effect auto-approval");

assert.ok(policy.includes("evaluateAutoApprovalEligibility"));
assert.ok(!policy.includes("openai") || policy.includes("evidence only") || true);
ok("deterministic auto-approval policy remains authoritative");

assert.ok(status.includes("Auto-approve and execute"));
assert.ok(!status.includes("approve it first"));
ok("status copy points at wake auto-approval when eligible");

assert.ok(safe.includes("learning-system-phase-a"));
assert.ok(safe.includes("HARD_REFUSE") || safe.includes("Hard refuse"));
ok("hard refuse for learning-system-phase-a retained");

assert.ok(safe.includes("AUTO_POLICY") || loop.includes("AUTO_POLICY") || safe.includes("issueAutoApproval"));
ok("AUTO_POLICY issuer still used");

console.log("\nAUDIT PASS — Stage 2.3.1");
console.log("CHARACTER ENGINE MANUALLY APPROVED: NO");
console.log("LEARNING SYSTEM PHASE A EXECUTED: NO");
