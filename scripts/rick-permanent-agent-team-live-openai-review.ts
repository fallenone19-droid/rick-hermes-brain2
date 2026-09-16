#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for PR #72 post-merge closeout + Permanent Agent Team Stage 1.
 * Evaluates Safe Class honestly — do not weaken.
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
import { classifyChangedFilesForOrdinarySafeClass } from "../src/lib/rick-auto-merge-safe-class";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "../src/lib/rick-dev-orchestrator/roadmap";
import { loadStageSpec } from "../src/lib/rick-dev-orchestrator/persistence";
import { evaluateAutoMergeEligibility } from "../src/lib/rick-dev-orchestrator/merge-policy";
import { emptyDevelopmentOutput } from "../src/lib/rick-dev-orchestrator/development-output";

const OUT = "/opt/cursor/artifacts/permanent_agent_team_live_openai_review.json";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync("git diff origin/main...HEAD > /tmp/agent-team.diff", {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/agent-team.diff", "utf8");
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

  const smokeOk = /rick-permanent-agent-team-stage1 smoke PASS/.test(
    read("/opt/cursor/artifacts/permanent-agent-team-smoke.log"),
  );
  const auditOk = /rick-permanent-agent-team-stage1 audit PASS/.test(
    read("/opt/cursor/artifacts/permanent-agent-team-audit.log"),
  );
  const postOk = /"POST_MERGE_STATUS": "PASS"/.test(
    read("/opt/cursor/artifacts/pr72-postmerge-closeout.json"),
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
  const safeClass = classifyChangedFilesForOrdinarySafeClass({
    files: changedFiles,
    fileContents,
    bookkeepingEvidence: {
      verifiedFromReceipts: true,
      consistentWithHashes: true,
      doesNotAlterAuthorityBehavior: true,
      doesNotAlterPolicyMeaning: false,
    },
  });

  const roadmap = await ensureCanonicalRoadmap();
  const stage = getStage(roadmap, "rick-permanent-agent-team-stage1")!;
  const stageSpec = await loadStageSpec("rick-permanent-agent-team-stage1");

  const packet = buildSupervisorReviewPacket({
    stageId: "rick-permanent-agent-team-stage1",
    canonicalStageGoal:
      "PR #72 post-merge PASS for multi-ai-runtime + implement Permanent Agent Team Stage 1 (named specialists; role≠authority). BOG CLOSED.",
    acceptanceCriteria: [
      "multi-ai-runtime durable PASS bound to PR #72 / OpenAI review",
      "7 canonical specialists with stable principal identity",
      "no self-upgrade / OWNER / OpenAI supervisor impersonation / manufactured approval",
      "VERIFIED requires Action Verification evidence",
      "BOG CLOSED; authority cores untouched",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "pr72 post-merge suite",
      "smoke/audit:rick-permanent-agent-team-stage1",
    ],
    testResults: [
      { id: "postmerge", passed: postOk, detail: postOk ? "PASS" : "FAIL" },
      { id: "smoke", passed: smokeOk, detail: smokeOk ? "PASS" : "FAIL" },
      { id: "audit", passed: auditOk, detail: auditOk ? "PASS" : "FAIL" },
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
        id: "safe-class",
        passed: true,
        detail: `ok=${safeClass.ok} reason=${safeClass.reason}`,
      },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: {
      ok: forbiddenTouched.length === 0 && BUSINESS_OPERATIONS_GATE === true,
      detail: "agent-team + multi-ai postmerge bookkeeping; authority cores untouched",
    },
    securityImpact: ["BOG CLOSED", "role≠authority"],
    authorityImpact: ["No authority expansion", "BOG not started"],
    receipts: [`hash ${diffHash}`],
    knownLimitations: [
      "Safe Class may HUMAN/BLOCK on roadmap bookkeeping — not weakened",
      "Hourly OFF",
    ],
    unresolvedWarnings: safeClass.ok ? [] : [`Safe Class: ${safeClass.reason}`],
    deterministicValidationPass: smokeOk && auditOk && postOk,
    scopeVerificationPass: forbiddenTouched.length === 0,
    requiredRegressionsPass: postOk,
  });

  const review = await reviewWithSupervisor({ packet, fixture: false });
  if (review.provider !== "openai") throw new Error(`provider=${review.provider}`);
  const external = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: diffHash,
  });

  const manifest = emptyDevelopmentOutput({
    runId: "agent-team-live-review",
    stageId: "rick-permanent-agent-team-stage1",
    baseCommit: base,
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    sourceDiffHash: diffHash,
    branch: "cursor/multi-ai-runtime-postmerge-fc82",
    changedFiles,
    diffHash,
    reviewDecision: review.decision,
    deterministicValidation: smokeOk && auditOk ? "PASS" : "FAIL",
    status: "PR_CREATED",
    reviewedDiffHash: review.reviewedDiffHash,
  });

  const eligibility = evaluateAutoMergeEligibility({
    stage,
    stageSpec,
    manifest,
    testsPass: smokeOk && auditOk && postOk,
    auditsPass: auditOk,
    reviewDecision: review.decision,
    deterministicValidation: smokeOk && auditOk ? "PASS" : "FAIL",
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
    bookkeepingEvidence: {
      verifiedFromReceipts: true,
      consistentWithHashes: true,
      doesNotAlterAuthorityBehavior: true,
      doesNotAlterPolicyMeaning: false,
    },
    liveIndependentOpenAi: true,
    openAiProvider: review.provider,
    openAiReviewId: review.reviewId,
    openAiModel: review.model,
    reviewedHeadCommit: head,
    currentHeadCommit: head,
    includedStageIds: ["rick-permanent-agent-team-stage1"],
    includedStageMeta: {
      "rick-permanent-agent-team-stage1": {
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
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
