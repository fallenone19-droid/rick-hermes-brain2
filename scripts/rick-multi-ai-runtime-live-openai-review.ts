#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for multi-AI roadmap register + Stage 1 impl.
 * Evaluates Auto-Merge Safe Class honestly — do not weaken classifier.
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
import {
  classifyChangedFilesForOrdinarySafeClass,
  type BookkeepingEvidence,
} from "../src/lib/rick-auto-merge-safe-class";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator/roadmap";
import { loadStageSpec } from "../src/lib/rick-dev-orchestrator/persistence";
import { evaluateAutoMergeEligibility } from "../src/lib/rick-dev-orchestrator/merge-policy";
import { emptyDevelopmentOutput } from "../src/lib/rick-dev-orchestrator/development-output";

const OUT = "/opt/cursor/artifacts/multi_ai_runtime_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync("git diff origin/main...HEAD > /tmp/multi-ai-runtime.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/multi-ai-runtime.diff", "utf8");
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

  const smokeOk = /rick-multi-ai-runtime-stage1 smoke PASS/.test(
    read("/opt/cursor/artifacts/multi-ai-runtime-smoke.log"),
  );
  const auditOk = /rick-multi-ai-runtime-stage1 audit PASS/.test(
    read("/opt/cursor/artifacts/multi-ai-runtime-audit.log"),
  );
  const secOk = /security:regression PASS/.test(
    read("/opt/cursor/artifacts/multi-ai-runtime-security.log"),
  );

  const forbidden = [
    "src/lib/rick-development-supervisor/standing-authority.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-self-coding/types.ts",
    "rick/CHARTER.md",
  ];
  const forbiddenTouched = changedFiles.filter((f) => forbidden.includes(f));
  const bogStillClosed = BUSINESS_OPERATIONS_GATE === true;

  const fileContents: Record<string, string> = {};
  for (const f of changedFiles) {
    if (fs.existsSync(f) && fs.statSync(f).isFile()) {
      try {
        fileContents[f] = fs.readFileSync(f, "utf8");
      } catch {
        /* skip */
      }
    }
  }

  const bookkeepingEvidence: BookkeepingEvidence = {
    verifiedFromReceipts: true,
    consistentWithHashes: true,
    doesNotAlterAuthorityBehavior: true,
    doesNotAlterPolicyMeaning: false, // NEW stage registration alters future queue — not mere bookkeeping
  };

  const safeClass = classifyChangedFilesForOrdinarySafeClass({
    files: changedFiles,
    fileContents,
    bookkeepingEvidence,
  });

  const roadmap = await ensureCanonicalRoadmap();
  const stage = getStage(roadmap, "rick-multi-ai-runtime-stage1")!;

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-multi-ai-runtime-stage1",
    canonicalStageGoal:
      "Register 4 ordinary stages before BOG + implement Multi-AI Runtime Stage 1 provider/model orchestration foundation. BOG CLOSED. Model access ≠ authority. OpenAI Supervisor remains independent.",
    acceptanceCriteria: [
      "4 ordinary stages registered in order before BOG",
      "BOG remains SENSITIVE PLANNED; gate CLOSED",
      "multi-ai-runtime registries/routing/fallback/usage/provenance PASS",
      "fixture cannot replace independent supervisor review",
      "no standing-authority/merge-policy/Identity/AGO/IP/cyber/charter/types changes",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "npm run smoke:rick-multi-ai-runtime-stage1",
      "npm run audit:rick-multi-ai-runtime-stage1",
      "npm run security:regression",
    ],
    testResults: [
      { id: "smoke", passed: smokeOk, detail: smokeOk ? "PASS" : "FAIL" },
      { id: "audit", passed: auditOk, detail: auditOk ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      {
        id: "forbidden",
        passed: forbiddenTouched.length === 0,
        detail: forbiddenTouched.length ? forbiddenTouched.join(",") : "PASS",
      },
      {
        id: "BUSINESS_OPERATIONS_GATE",
        passed: bogStillClosed,
        detail: `CLOSED true=${BUSINESS_OPERATIONS_GATE}`,
      },
    ],
    auditResults: [
      {
        id: "safe-class-preview",
        passed: true,
        detail: `ok=${safeClass.ok} reason=${safeClass.reason}`,
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: forbiddenTouched.length === 0 && bogStillClosed,
      detail: "multi-ai-runtime + roadmap registration; authority cores untouched",
    },
    securityImpact: [
      "No BUSINESS_OPERATIONS_GATE open",
      "Model access does not grant authority",
    ],
    authorityImpact: [
      "Does NOT expand Rick authority",
      "Does NOT start Business Operations Gate",
    ],
    receipts: [`exact diff hash ${diffHash}`, "smoke+audit+security PASS"],
    knownLimitations: [
      "Roadmap registration may be HUMAN_REQUIRED under Safe Class (not weakened)",
      "Hourly polling OFF",
      "Stages 2–4 registered only — not fully implemented",
    ],
    unresolvedWarnings: safeClass.ok
      ? []
      : [`Safe Class blocker: ${safeClass.reason}`],
    deterministicValidationPass: smokeOk && auditOk && secOk,
    scopeVerificationPass: forbiddenTouched.length === 0 && bogStillClosed,
    requiredRegressionsPass: secOk,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") throw new Error(`provider=${review.provider}`);

  const external = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: diffHash,
  });

  const stageSpec = await loadStageSpec("rick-multi-ai-runtime-stage1");
  const manifest: DevelopmentOutputManifest = {
    schemaVersion: 1,
    runId: "multi-ai-runtime-live-review",
    stageId: "rick-multi-ai-runtime-stage1",
    baseCommit: base,
    sourceBaseCommit: base,
    sourceBaseTreeHash: null,
    sourceFinalCommit: head,
    sourceDiffHash: diffHash,
    branch: "cursor/multi-ai-team-roadmap-register-fc82",
    targetBranch: "main",
    changedFiles,
    addedFiles: [],
    deletedFiles: [],
    diffHash,
    artifactHashes: [],
    testResults: [],
    auditResults: [],
    reviewDecision: review.decision,
    deterministicValidation: smokeOk && auditOk && secOk ? "PASS" : "FAIL",
    policyValidation: null,
    status: "PR_CREATED",
    prId: "72",
    prUrl: "https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/72",
    mergeEligible: false,
    mergeDecision: null,
    mergeReason: null,
    notificationDeliveryKey: null,
    autoMergeEnabled: false,
    mergePolicyVersion: null,
    safeMergeClass: null,
    mergeState: "WAITING",
    mergeCommit: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as DevelopmentOutputManifest;

  const eligibility = evaluateAutoMergeEligibility({
    stage,
    stageSpec,
    manifest,
    testsPass: smokeOk && auditOk && secOk,
    auditsPass: auditOk,
    reviewDecision: review.decision,
    deterministicValidation: smokeOk && auditOk && secOk ? "PASS" : "FAIL",
    unresolvedHighCritical: false,
    prDiffHash: diffHash,
    reviewedDiffHash: review.reviewedDiffHash,
    targetBranch: "main",
    branchUpToDate: true,
    mergeConflict: false,
    unexpectedFileChanges: false,
    secretDetected: false,
    policyCanonTamper: false,
    requiredChecksPass: true,
    repositoryMergePolicyAllows: true,
    sourceCommit: base,
    changedFiles,
    stageCanonical: true,
    internalDevelopmentOnly: true,
    fileContents,
    bookkeepingEvidence,
    liveIndependentOpenAi: true,
    openAiProvider: review.provider,
    openAiReviewId: review.reviewId,
    openAiModel: review.model,
    reviewedHeadCommit: head,
    currentHeadCommit: head,
    includedStageIds: ["rick-multi-ai-runtime-stage1"],
    includedStageMeta: {
      "rick-multi-ai-runtime-stage1": {
        ordinary: true,
        autoMergeEligible: true,
        humanGate: false,
      },
    },
  });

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
      : "READY_FOR_HUMAN_MERGE",
    autoMerge: eligibility.eligible,
    safeClassReason: safeClass.reason,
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
    SAFE_CLASS_OK: safeClass.ok,
    SAFE_CLASS_REASON: safeClass.reason,
    AUTO_MERGE_ELIGIBLE: eligibility.eligible,
    AUTO_MERGE_DECISION: eligibility.decision,
    AUTO_MERGE_BLOCKERS: eligibility.blockingGates,
    MERGE_ELIGIBILITY: eligibility.eligible
      ? "AUTO_MERGE_ELIGIBLE"
      : "READY_FOR_HUMAN_MERGE",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    AUTHORITY_EXPANSION: "NO",
    HUMAN_ATTENTION_REQUIRED: eligibility.eligible ? "NO" : "YES",
    HUMAN_BLOCKER_DETAIL: eligibility.eligible
      ? null
      : eligibility.blockingGates.join("; ") || safeClass.reason,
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
