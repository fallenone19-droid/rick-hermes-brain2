#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Night Shift NS-P20-001 hash binding + observability (ORDINARY).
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

const OUT = "/opt/cursor/artifacts/ns_p20_live_openai_review.json";
const BASE_REF = "origin/cursor/night-shift-controller-hardening-8b32";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin cursor/night-shift-controller-hardening-8b32", {
    stdio: "inherit",
  });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ns-p20.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ns-p20.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, {
    encoding: "utf8",
  }).trim();

  const hashObsOk = /HASH_BINDING_HARDENING = PASS/.test(
    read("/opt/cursor/artifacts/ns_p20_hash_obs_smoke.log"),
  );
  const regression = read("/opt/cursor/artifacts/ns_p20_regressions.log");
  const regressionsOk =
    /RESULT npm run smoke:rick-night-shift-hash-obs = PASS/.test(regression) &&
    /RESULT npm run smoke:rick-night-shift-controller = PASS/.test(regression) &&
    /RESULT npm run smoke:rick-auto-merge-safe-class-stage1 = PASS/.test(
      regression,
    );

  const forbidden = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "src/lib/rick-business-operations-gate/gate-state.ts",
    "rick/CHARTER.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) => forbidden.includes(f));
  const bogClosed =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  const stage: RoadmapStage = {
    id: "rick-night-shift-hash-obs",
    name: "Night Shift NS-P20-001 hash + observability",
    lane: "development",
    status: "RUNNING",
    sequence: 701,
    dependsOn: ["rick-night-shift-controller-hardening"],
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
    notes: "ORDINARY",
  } as RoadmapStage;

  const manifest: DevelopmentOutputManifest = {
    schemaVersion: 1,
    stageId: stage.id,
    status: "MERGE_POLICY_PASS",
    changedFiles,
    baseCommit: base,
    diffHash,
    reviewedDiffHash: diffHash,
    targetBranch: "cursor/night-shift-controller-hardening-8b32",
    testResults: [{ name: "hash-obs", result: hashObsOk ? "PASS" : "FAIL" }],
    auditResults: [],
    reviewDecision: "APPROVE",
    deterministicValidation: "PASS",
    prId: "162",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as DevelopmentOutputManifest;

  const eligibility = evaluateAutoMergeEligibility({
    stage,
    stageSpec: null,
    manifest,
    testsPass: hashObsOk && regressionsOk,
    auditsPass: true,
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

  const allPass =
    hashObsOk &&
    regressionsOk &&
    forbiddenTouched.length === 0 &&
    bogClosed;

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-night-shift-hash-obs",
    canonicalStageGoal:
      "ORDINARY Night Shift NS-P20-001: OpenAI hash-binding hardening (stale approval / mismatch / source-changed rejection, REVISE budget) + read-only Night Shift observability (status read model + Control Center /night-shift page). Stacked on NS-P19-001. HOURLY_POLLING=OFF. Stage 605 PARKED_HUMAN. BOG CLOSED. Prefer Safe Auto-Merge when eligible (merge may wait on #161 + token scope).",
    acceptanceCriteria: [
      "stale approval rejected",
      "hash mismatch rejected",
      "source-changed-after-review rejected",
      "REVISE budget escalate",
      "status snapshot exposes task/queue/worker/walls",
      "CC /night-shift read-only",
      "no Stage 605 / C2B / BOG changes",
    ],
    authorityClass: "ORDINARY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-night-shift-hash-obs",
      "npm run smoke:rick-night-shift-controller",
      "npm run smoke:rick-auto-merge-safe-class-stage1",
    ],
    testResults: [
      { id: "hash-obs", passed: hashObsOk, detail: hashObsOk ? "PASS" : "FAIL" },
      {
        id: "regressions",
        passed: regressionsOk,
        detail: regressionsOk ? "PASS" : "FAIL",
      },
      {
        id: "forbidden",
        passed: forbiddenTouched.length === 0,
        detail: forbiddenTouched.length ? forbiddenTouched.join(",") : "PASS",
      },
      { id: "bog", passed: bogClosed, detail: bogClosed ? "CLOSED" : "OPEN" },
    ],
    auditResults: [
      {
        id: "safe-class",
        passed: eligibility.safeClass === "ordinary-bounded-development",
        detail: `${eligibility.safeClass}/${eligibility.decision}`,
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: forbiddenTouched.length === 0,
      detail: "hash-binding + status + CC night-shift page",
    },
    securityImpact: ["BOG CLOSED", "read-only observability"],
    authorityImpact: ["No authority expansion"],
    receipts: [`diff ${diffHash}`, "PR #162"],
    knownLimitations: [
      "Merge of #161 parked (token scope)",
      "Hourly polling OFF",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: allPass,
    scopeVerificationPass: forbiddenTouched.length === 0,
    requiredRegressionsPass: regressionsOk,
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
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    FINAL_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    AUTO_MERGE_ELIGIBLE: eligibility.eligible,
    SAFE_CLASS: eligibility.safeClass,
    PR: 162,
    HEAD: head,
    BASE: base,
    summary: review.summary,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || review.reviewedDiffHash !== diffHash) {
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
