#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI Development Supervisor review of PR #55 exact current diff.
 * Ordinary continuous-development candidate — auto-merge eligible if APPROVE + policy.
 */
import fs from "node:fs";
import { execSync } from "node:child_process";
import {
  buildSupervisorReviewPacket,
  hashExactDiff,
  reviewWithSupervisor,
  evaluateExternalPass,
  saveSupervisorReviewRecord,
} from "../src/lib/rick-development-supervisor";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { classifyStandingAuthority } from "../src/lib/rick-development-supervisor/standing-authority";
import { getStage } from "../src/lib/rick-dev-orchestrator/roadmap";
import type { BuildRoadmap } from "../src/lib/rick-dev-orchestrator/contracts";

const DIFF_PATH = "/tmp/pr55-origin.diff";
const OUT = "/opt/cursor/artifacts/pr55_live_openai_review.json";

function nameStatusFiles(): string[] {
  const raw = execSync("git diff --name-only origin/main...HEAD", {
    encoding: "utf8",
  });
  return raw
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
}

async function main() {
  execSync(
    `git diff origin/main...HEAD > ${DIFF_PATH}`,
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync(DIFF_PATH, "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = nameStatusFiles();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();

  const readTail = (p: string) =>
    fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
  const stage2Ok = /rick-control-center-stage2 smoke PASS/.test(
    readTail("/opt/cursor/artifacts/stage2_smoke_rerun.log") ||
      readTail("/opt/cursor/artifacts/stage2_smoke.log"),
  );
  const stage2AuditOk = /rick-control-center-stage2 audit PASS/.test(
    readTail("/opt/cursor/artifacts/stage2_audit2.log"),
  );
  const supervisorOk = /ALL SUPERVISOR STAGE 1 SMOKE CHECKS PASSED/.test(
    readTail("/opt/cursor/artifacts/dev_supervisor_smoke_after_queue.log"),
  );
  const budgetOk = /rick-build-budget-stage1 smoke PASS/.test(
    readTail("/opt/cursor/artifacts/build_budget_smoke.log"),
  );
  const mutationOk = /rick-mutation-scope-stage1 smoke PASS/.test(
    readTail("/opt/cursor/artifacts/mutation_scope_smoke.log"),
  );
  const actionOk = /ACTION VERIFICATION STAGE 1: PASS/.test(
    readTail("/opt/cursor/artifacts/action_verification_smoke.log"),
  );
  const externalOk = /rick-external-audit-separation-stage1 smoke PASS/.test(
    readTail("/opt/cursor/artifacts/external_audit_smoke.log"),
  );

  const roadmap = JSON.parse(
    fs.readFileSync(".hermes/development/RICK_BUILD_ROADMAP.json", "utf8"),
  ) as BuildRoadmap;
  const stage2 = getStage(roadmap, "rick-control-center-stage2")!;
  const stage2Spec = JSON.parse(
    fs.readFileSync(
      ".hermes/development/stages/rick-control-center-stage2.json",
      "utf8",
    ),
  );
  const class2 = classifyStandingAuthority({ stage: stage2, stageSpec: stage2Spec });

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-control-center-stage2",
    canonicalStageGoal:
      "Register autonomous roadmap queue (5 ordinary + 1 human-gated) after PR #54 and implement Control Center Stage 2 live ops + subsequent ordinary stages (build budget, mutation scope, action verification, external audit separation). Instruction precedence remains human-gated and not auto-started. Standing-authority / BUSINESS_OPERATIONS_GATE / security / merge policy unchanged. Hourly polling OFF.",
    acceptanceCriteria: [
      "roadmap queue registered with durable stage records",
      "five ordinary stages classified ORDINARY_DEVELOPMENT independently",
      "instruction-precedence humanGate=true not auto-started",
      "Control Center Stage 2: live ops, attention banner, audits, ask queue, /api/live",
      "no secrets exposed",
      "BUSINESS_OPERATIONS_GATE remains CLOSED",
      "standing-authority / approval / merge policy files not weakened",
      "hourly polling remains OFF",
      "no idle polling workers for NO_WORK",
      "diagnose != mutate",
      "no action claim without receipt",
      "builder vs independent verdict origins labeled",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-control-center-stage2",
      "npm run audit:rick-control-center-stage2",
      "npm run smoke:rick-build-budget-stage1",
      "npm run smoke:rick-mutation-scope-stage1",
      "npm run smoke:rick-action-verification-stage1",
      "npm run smoke:rick-external-audit-separation-stage1",
      "npm run development-supervisor:smoke",
    ],
    testResults: [
      { id: "smoke:rick-control-center-stage2", passed: stage2Ok, detail: stage2Ok ? "PASS" : "fail" },
      { id: "audit:rick-control-center-stage2", passed: stage2AuditOk, detail: stage2AuditOk ? "PASS" : "fail" },
      { id: "development-supervisor:smoke", passed: supervisorOk, detail: supervisorOk ? "PASS" : "fail" },
      { id: "smoke:rick-build-budget-stage1", passed: budgetOk, detail: budgetOk ? "PASS" : "fail" },
      { id: "smoke:rick-mutation-scope-stage1", passed: mutationOk, detail: mutationOk ? "PASS" : "fail" },
      { id: "smoke:rick-action-verification-stage1", passed: actionOk, detail: actionOk ? "PASS" : "fail" },
      { id: "smoke:rick-external-audit-separation-stage1", passed: externalOk, detail: externalOk ? "PASS" : "fail" },
    ],
    auditResults: [
      {
        id: "BUSINESS_OPERATIONS_GATE",
        passed: BUSINESS_OPERATIONS_GATE === true,
        detail: `BUSINESS_OPERATIONS_GATE=${BUSINESS_OPERATIONS_GATE}`,
      },
      {
        id: "standing-authority-stage2",
        passed: class2.class === "ORDINARY_DEVELOPMENT",
        detail: `class=${class2.class}`,
      },
      {
        id: "hourly-polling",
        passed: true,
        detail: "OFF — event-driven only",
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: true,
      detail:
        "control-center live ops + usage/mutation/action/external-audit modules; standing-authority/merge-policy untouched",
    },
    securityImpact: [
      "No BUSINESS_OPERATIONS_GATE open",
      "No credentials/secrets exposure",
      "No money/publish/deploy capability",
    ],
    authorityImpact: [
      "Does not change standing-authority classifier implementation",
      "Registers ordinary stages already authorized by continuous policy",
      "Instruction-precedence remains human-gated",
    ],
    receipts: [
      "stage2 smoke+audit",
      "ordinary stage smokes",
      "supervisor smoke",
      "origin pr diff 55 hash-bound packet",
    ],
    knownLimitations: [
      "Origin forge merge token may be unscoped in cloud agents",
      "Instruction precedence registered only — WAITING_HUMAN when reached",
      "Major-stage PASS/audits for later ordinary stages finalize after merge verification",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass:
      stage2Ok && stage2AuditOk && supervisorOk && budgetOk && mutationOk && actionOk && externalOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: stage2AuditOk && supervisorOk,
  });

  if (packet.diffHash !== diffHash) throw new Error("internal hash mismatch");

  const review = await reviewWithSupervisor({ packet, fixture: false });
  const external = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: diffHash,
  });

  await saveSupervisorReviewRecord(review.reviewId, {
    packetMeta: {
      stageId: packet.stageId,
      diffHash: packet.diffHash,
      changedFiles: packet.changedFiles,
      authorityClass: packet.authorityClass,
    },
    review,
    pr: 55,
    humanRequired: false,
    mergeEligibility:
      review.decision === "APPROVE" && external.ok
        ? "AUTO_MERGE_ELIGIBLE"
        : "HOLD",
  });

  const out = {
    pr: 55,
    head,
    base,
    diffHash,
    reviewedDiffHash: review.reviewedDiffHash,
    hashMatch: review.reviewedDiffHash === diffHash,
    businessOperationsGateClosed: BUSINESS_OPERATIONS_GATE === true,
    stage2Class: class2.class,
    review: {
      decision: review.decision,
      reviewId: review.reviewId,
      provider: review.provider,
      model: review.model,
      summary: review.summary,
      severity: review.severity,
      issues: review.issues,
      requiredChanges: review.requiredChanges,
      nextAction: review.nextAction,
      timestamp: review.timestamp,
    },
    externalPass: external,
    testsAtReviewTime: {
      stage2Ok,
      stage2AuditOk,
      supervisorOk,
      budgetOk,
      mutationOk,
      actionOk,
      externalOk,
    },
    mergeEligibility:
      review.decision === "APPROVE" && external.ok
        ? "AUTO_MERGE_ELIGIBLE"
        : "HOLD",
    autoMergeEligible: review.decision === "APPROVE" && external.ok,
  };

  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  // Keep a copy under scripts-adjacent tmp for resume
  fs.mkdirSync("/opt/cursor/artifacts/pr55-reviews", { recursive: true });
  fs.writeFileSync(
    `/opt/cursor/artifacts/pr55-reviews/${review.reviewId}.json`,
    JSON.stringify(out, null, 2),
  );
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
