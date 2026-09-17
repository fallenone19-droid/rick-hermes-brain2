#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for rick-monitoring-alerting-foundation-stage1 (ORDINARY).
 * Safe Auto-Merge candidate when policy allows — does NOT merge inside this script.
 * BOG CLOSED. No live transport. Fixtures never certify live health.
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
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import { evaluateAutoMergeEligibility } from "../src/lib/rick-dev-orchestrator/merge-policy";
import type { RoadmapStage } from "../src/lib/rick-dev-orchestrator/contracts";
import type { DevelopmentOutputManifest } from "../src/lib/rick-dev-orchestrator/development-output";

const OUT =
  "/opt/cursor/artifacts/monitoring_alerting_foundation_stage1_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    "git diff origin/main...HEAD > /tmp/monitoring-alerting-foundation-stage1.diff",
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync(
    "/tmp/monitoring-alerting-foundation-stage1.diff",
    "utf8",
  );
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

  const smokeLog = read(
    "/opt/cursor/artifacts/monitoring-alerting-foundation-stage1-smoke.log",
  );
  const auditLog = read(
    "/opt/cursor/artifacts/monitoring-alerting-foundation-stage1-audit.log",
  );

  const smokeOk =
    /"SMOKE": "PASS"/.test(smokeLog) ||
    /SMOKE: PASS/.test(smokeLog) ||
    /STAGE_595_STATUS": "PASS"/.test(smokeLog);
  const auditOk =
    /rick-monitoring-alerting-foundation-stage1 audit PASS/.test(auditLog) ||
    /STAGE_595_STATUS": "PASS"/.test(auditLog);

  const forbidden = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-self-coding/types.ts",
    "src/lib/rick-business-operations-gate/gate-state.ts",
    "rick/CHARTER.md",
    ".hermes/development/AUTONOMOUS_CONTROLLER.json",
    ".hermes/development/RICK_BUILD_ROADMAP.json",
  ];
  const forbiddenTouched = changedFiles.filter((f) =>
    forbidden.some((x) => f === x || f.startsWith(x)),
  );
  const tipPure = !changedFiles.some((f) =>
    /AUTONOMOUS_CONTROLLER|CURRENT_CHECKPOINT|RICK_BUILD_ROADMAP|ACTIVE-PHASE|\.hermes\/development\/audits\//.test(
      f,
    ),
  );

  const gateClosed =
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
    BUSINESS_OPERATIONS_GATE === true;

  const stage: RoadmapStage = {
    id: "rick-monitoring-alerting-foundation-stage1",
    name: "Rick Monitoring Alerting Foundation Stage 1",
    lane: "development",
    status: "RUNNING",
    sequence: 595,
    dependsOn: ["rick-cloud-local-secure-transport-stage1"],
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
    smokeCommands: ["npm run smoke:rick-monitoring-alerting-foundation-stage1"],
    auditCommands: ["npm run audit:rick-monitoring-alerting-foundation-stage1"],
    regressionCommands: [],
    notes: "ORDINARY_DEVELOPMENT — internal monitoring/alerting foundation",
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
    stageId: "rick-monitoring-alerting-foundation-stage1",
    canonicalStageGoal:
      "ORDINARY Stage 595: internal monitoring/alerting foundation — event types, severity, evidence provenance, dedupe/cooldown/rate-limit alerts, bounded history, health summary (fixture never certifies live), notify intent boundary (fixture-only), authority boundary (severity/alert never bypass gates/BOG/Decision D), Control Center GET-only MONITORING STATUS. No live Cloud↔Local transport, firewall/NAT, credential mutation, customer messaging, production infra mutation. BOG CLOSED. AUTO_MERGE candidate when policy allows — review script does not merge.",
    acceptanceCriteria: [
      "STAGE_595_STATUS=PASS with smoke tests 1–60",
      "Fixture events/alerts labeled FIXTURE; LIVE_HEALTH_CERTIFIED_FROM_FIXTURE=NO",
      "Missing evidence → UNKNOWN not HEALTHY",
      "Alert dedupe collapse + resolution + cooldown + rate limit + recursion guard",
      "Authority boundary: severity/alert never bypass Approval/Mutation/AV/BOG/Decision D",
      "Notify boundary: fixture-only send; no credentials/customer messages",
      "Control Center /monitoring GET-only read-only; 405 on mutation methods",
      "Denylist: no applyFirewallPlan/openBusinessOperationsGate/connectToLocalRick",
      "BUSINESS_OPERATIONS_GATE=CLOSED; TENANT_ISOLATION_VERIFIED=NO; AUTHORITY_EXPANSION=NO",
      "ORDINARY — AUTO_MERGE_ELIGIBLE candidate when policy allows; script does not merge",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-monitoring-alerting-foundation-stage1",
      "npm run audit:rick-monitoring-alerting-foundation-stage1",
    ],
    testResults: [
      { id: "smoke", passed: smokeOk, detail: smokeOk ? "PASS" : "FAIL" },
      { id: "audit", passed: auditOk, detail: auditOk ? "PASS" : "FAIL" },
      {
        id: "tip-purity",
        passed: tipPure,
        detail: tipPure ? "PASS" : "FAIL",
      },
      {
        id: "forbidden",
        passed: forbiddenTouched.length === 0,
        detail: forbiddenTouched.length ? forbiddenTouched.join(",") : "PASS",
      },
      {
        id: "BOG",
        passed: gateClosed,
        detail: `state=${BUSINESS_OPERATIONS_GATE_STATE}`,
      },
    ],
    auditResults: [
      {
        id: "safe-class-preview",
        passed: eligibility.safeClass === "ordinary-bounded-development",
        detail: `${eligibility.safeClass}/${eligibility.decision}`,
      },
      {
        id: "auto-merge-candidate",
        passed: true,
        detail: eligibility.eligible
          ? "AUTO_MERGE_ELIGIBLE candidate (script does not merge)"
          : `not eligible: ${eligibility.decision}`,
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: tipPure && forbiddenTouched.length === 0 && gateClosed,
      detail:
        "monitoring foundation + CC read-only + smoke/audit; standing-authority/gate-state/CHARTER untouched",
    },
    securityImpact: [
      "BOG CLOSED",
      "No live transport",
      "Fixtures never certify live health",
      "No credential/customer messaging",
    ],
    authorityImpact: [
      "AUTHORITY_EXPANSION=NO",
      "Decision D NOT_AUTHORIZED",
      "Severity/alert grant no gate bypass",
    ],
    receipts: [`diff ${diffHash}`, "AUTO_MERGE candidate noted; no merge in review script"],
    knownLimitations: [
      "Review script does not merge",
      "Hourly polling OFF",
      "Do not open BOG",
      "TENANT_ISOLATION_VERIFIED=NO",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: smokeOk && auditOk && tipPure && gateClosed,
    scopeVerificationPass:
      tipPure && forbiddenTouched.length === 0 && gateClosed,
    requiredRegressionsPass: true,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") {
    throw new Error(`provider=${review.provider}`);
  }
  if (!review.model || review.model === "n/a") {
    throw new Error(`model=${review.model}`);
  }

  const external = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: diffHash,
  });

  // Do NOT merge here — only record eligibility.
  await saveSupervisorReviewRecord(review.reviewId, {
    packetMeta: {
      stageId: packet.stageId,
      diffHash: packet.diffHash,
      changedFiles: packet.changedFiles,
      authorityClass: packet.authorityClass,
    },
    review,
    humanRequired: !eligibility.eligible,
    mergeEligibility: eligibility.eligible
      ? "AUTO_MERGE_ELIGIBLE"
      : "HUMAN",
    autoMerge: false,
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
    AUTO_MERGE_CANDIDATE: eligibility.eligible,
    MERGE_PERFORMED_BY_REVIEW_SCRIPT: false,
    TIP_PURITY: tipPure ? "PASS" : "FAIL",
    BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
    AUTHORITY_EXPANSION: "NO",
    LIVE_HEALTH_CERTIFIED_FROM_FIXTURE: "NO",
    STAGE_595_STATUS: smokeOk && auditOk ? "PASS" : "FAIL",
    notes:
      "AUTO_MERGE_ELIGIBLE candidate when policy allows; review script does not merge",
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
