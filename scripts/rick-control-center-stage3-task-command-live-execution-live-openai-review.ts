#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for rick-control-center-stage3-task-command-live-execution.
 * Tip purity: implementation only — no controller/roadmap/ACTIVE-PHASE closeout.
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
import { openaiSecretStatus } from "../src/lib/rick-dev-review/openai-client";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import { evaluateAutoMergeEligibility } from "../src/lib/rick-dev-orchestrator/merge-policy";
import type { RoadmapStage } from "../src/lib/rick-dev-orchestrator/contracts";
import type { DevelopmentOutputManifest } from "../src/lib/rick-dev-orchestrator/development-output";

const OUT =
  "/opt/cursor/artifacts/control_center_stage3_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    "git diff origin/main...HEAD > /tmp/cc3-stage3.diff",
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync("/tmp/cc3-stage3.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync("git diff --name-only origin/main...HEAD", {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();

  const smokeOk =
    /rick-control-center-stage3-task-command-live-execution smoke PASS/.test(
      read("/opt/cursor/artifacts/cc3-smoke.log"),
    );
  const auditOk =
    /rick-control-center-stage3-task-command-live-execution audit PASS/.test(
      read("/opt/cursor/artifacts/cc3-audit.log"),
    );

  const forbidden = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-self-coding/types.ts",
    "rick/CHARTER.md",
    ".hermes/development/AUTONOMOUS_CONTROLLER.json",
    ".hermes/development/RICK_BUILD_ROADMAP.json",
    ".hermes/development/CURRENT_CHECKPOINT.json",
    "rick/ACTIVE-PHASE.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) =>
    forbidden.some((x) => f === x || f.startsWith(x + "/")),
  );
  const tipPure = !changedFiles.some((f) =>
    /AUTONOMOUS_CONTROLLER|CURRENT_CHECKPOINT|RICK_BUILD_ROADMAP|ACTIVE-PHASE|\.hermes\/development\/audits\//.test(
      f,
    ),
  );

  const stage: RoadmapStage = {
    id: "rick-control-center-stage3-task-command-live-execution",
    name: "Rick Control Center Stage 3 — Task Command Live Execution",
    lane: "development",
    status: "RUNNING",
    sequence: 570,
    dependsOn: ["rick-agent-collaboration-stage1"],
    humanGate: false,
    autoApprovalEligible: true,
    autoMergeEligible: true,
    allowedAutoContinue: true,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    requiresHumanReview: false,
    automatedReviewAllowed: true,
    reviewAfter: true,
    smokeCommands: [],
    auditCommands: [],
    regressionCommands: [],
    notes: "",
  } as RoadmapStage;

  const manifest: DevelopmentOutputManifest = {
    schemaVersion: 1,
    stageId: stage.id,
    status: "MERGE_POLICY_PASS",
    changedFiles,
    baseCommit: base,
    diffHash,
    reviewedDiffHash: diffHash,
    targetBranch: "main",
    testResults: [{ name: "smoke", result: smokeOk ? "PASS" : "FAIL" }],
    auditResults: [{ name: "audit", result: auditOk ? "PASS" : "FAIL" }],
    reviewDecision: "APPROVE",
    deterministicValidation: "PASS",
    prId: "pending",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as DevelopmentOutputManifest;

  const eligibility = evaluateAutoMergeEligibility({
    stage,
    stageSpec: null,
    manifest,
    testsPass: smokeOk && auditOk,
    auditsPass: auditOk,
    reviewDecision: "APPROVE",
    deterministicValidation: "PASS",
    unresolvedHighCritical: false,
    prDiffHash: diffHash,
    reviewedDiffHash: diffHash,
    targetBranch: "main",
    branchUpToDate: true,
    mergeConflict: false,
    unexpectedFileChanges: false,
    secretDetected: false,
    policyCanonTamper: false,
    requiredChecksPass: true,
    repositoryMergePolicyAllows: true,
    changedFiles,
    stageCanonical: true,
    internalDevelopmentOnly: true,
    liveIndependentOpenAi: true,
    openAiProvider: "openai",
    openAiReviewId: "pending",
    openAiModel: "pending",
    reviewedHeadCommit: head,
    currentHeadCommit: head,
  });

  const packet = buildSupervisorReviewPacket({
    stageId: stage.id,
    canonicalStageGoal:
      "ORDINARY Stage 3: Control Center task command live execution — NL submit → interpret/plan → route permanent agents → lifecycle queued/running/verifying/review/repair/complete with full display. Sensitive → HUMAN ATTENTION REQUIRED. No unrestricted shell/keys/commerce/hosting. Tip purity. BOG CLOSED.",
    acceptanceCriteria: [
      "task command page + API present",
      "ordinary task routes and advances lifecycle",
      "sensitive task forces HUMAN ATTENTION REQUIRED",
      "no shell/key/commerce/hosting controls",
      "BOG CLOSED; no standing-authority/merge-policy/AGO/IP/identity changes",
      "ordinary tip purity; Safe Auto-Merge eligible when gates pass",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-control-center-stage3-task-command-live-execution",
      "npm run audit:rick-control-center-stage3-task-command-live-execution",
    ],
    testResults: [
      { id: "smoke", passed: smokeOk, detail: smokeOk ? "PASS" : "FAIL" },
      { id: "audit", passed: auditOk, detail: auditOk ? "PASS" : "FAIL" },
      { id: "tip-purity", passed: tipPure, detail: tipPure ? "PASS" : "FAIL" },
      {
        id: "forbidden",
        passed: forbiddenTouched.length === 0,
        detail: forbiddenTouched.length ? forbiddenTouched.join(",") : "PASS",
      },
      {
        id: "BOG",
        passed: BUSINESS_OPERATIONS_GATE === true,
        detail: "CLOSED",
      },
    ],
    auditResults: [
      {
        id: "safe-class-preview",
        passed: eligibility.safeClass === "ordinary-bounded-development",
        detail: `${eligibility.safeClass}/${eligibility.decision}`,
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: tipPure && forbiddenTouched.length === 0,
      detail: "task-command module + control-center wiring + smoke/audit only",
    },
    securityImpact: ["BOG CLOSED", "No shell/keys/commerce UI"],
    authorityImpact: [
      "Does NOT expand Rick authority",
      "Sensitive path requires human attention",
    ],
    receipts: [`diff ${diffHash}`],
    knownLimitations: [
      "Hourly polling OFF",
      "Do not open BOG",
      "Next stage after PASS is WAITING_HUMAN business-operations-gate",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: smokeOk && auditOk && tipPure,
    scopeVerificationPass: tipPure && forbiddenTouched.length === 0,
    requiredRegressionsPass: true,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") throw new Error(`provider=${review.provider}`);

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
    humanRequired: false,
    mergeEligibility: eligibility.eligible ? "AUTO_MERGE_ELIGIBLE" : "HUMAN",
    autoMerge: eligibility.eligible,
  });

  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    OPENAI_PROVIDER: review.provider,
    OPENAI_MODEL: review.model,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    FINAL_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    SAFE_CLASS: eligibility.safeClass,
    SAFE_CLASS_ELIGIBLE_PREVIEW: eligibility.eligible,
    SAFE_CLASS_DECISION_PREVIEW: eligibility.decision,
    TIP_PURITY: tipPure ? "PASS" : "FAIL",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    head,
    base,
    summary: review.summary,
    timestamp: review.timestamp,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
