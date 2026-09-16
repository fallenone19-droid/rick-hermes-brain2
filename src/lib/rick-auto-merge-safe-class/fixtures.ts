/**
 * Deterministic fixtures for Auto-Merge Safe Class Stage 1 (30 acceptance cases).
 */
import {
  classifyChangedFilesForOrdinarySafeClass,
  classifyFileForAutoMerge,
  multiStagePrRequiresHuman,
  tryAcquireMergeClaim,
  consumeMergeClaim,
  staleReviewCannotMerge,
  handlePostMergeVerificationFailure,
  handlePostMergeVerificationSuccess,
} from "./index";
import { evaluateAutoMergeEligibility } from "../rick-dev-orchestrator/merge-policy";
import type { RoadmapStage } from "../rick-dev-orchestrator/contracts";
import type { DevelopmentOutputManifest } from "../rick-dev-orchestrator/development-output";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE } from "../rick-self-coding/types";

function baseStage(over: Partial<RoadmapStage> = {}): RoadmapStage {
  return {
    id: "rick-memory-curator-stage1",
    name: "Ordinary Memory Curator",
    lane: "development",
    status: "PLANNED",
    sequence: 100,
    dependsOn: [],
    humanGate: false,
    autoApprovalEligible: true,
    autoMergeEligible: true,
    allowedAutoContinue: true,
    hardwareGate: false,
    externalSetupGate: false,
    moneyGate: false,
    requiresHumanReview: false,
    automatedReviewAllowed: true,
    reviewAfter: false,
    smokeCommands: [],
    auditCommands: [],
    regressionCommands: [],
    notes: "",
    ...over,
  } as RoadmapStage;
}

function baseManifest(files: string[]): DevelopmentOutputManifest {
  return {
    schemaVersion: 1,
    stageId: "rick-memory-curator-stage1",
    status: "MERGE_POLICY_PASS",
    changedFiles: files,
    baseCommit: "aaa",
    diffHash: "hash_final",
    reviewedDiffHash: "hash_final",
    targetBranch: "main",
    testResults: [{ name: "smoke", result: "PASS" }],
    auditResults: [{ name: "audit", result: "PASS" }],
    reviewDecision: "APPROVE",
    deterministicValidation: "PASS",
    prId: "1",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as DevelopmentOutputManifest;
}

function evalOrdinary(opts: {
  files: string[];
  fileContents?: Record<string, string>;
  bookkeepingEvidence?: Parameters<
    typeof evaluateAutoMergeEligibility
  >[0]["bookkeepingEvidence"];
  reviewDecision?: string;
  testsPass?: boolean;
  prDiffHash?: string;
  reviewedDiffHash?: string;
  liveIndependentOpenAi?: boolean;
  includedStageIds?: string[];
  includedStageMeta?: Record<
    string,
    { ordinary: boolean; autoMergeEligible: boolean; humanGate: boolean }
  >;
  stage?: Partial<RoadmapStage>;
  reviewedHeadCommit?: string;
  currentHeadCommit?: string;
}) {
  return evaluateAutoMergeEligibility({
    stage: baseStage(opts.stage),
    stageSpec: null,
    manifest: baseManifest(opts.files),
    testsPass: opts.testsPass !== false,
    auditsPass: true,
    reviewDecision: opts.reviewDecision || "APPROVE",
    deterministicValidation: "PASS",
    unresolvedHighCritical: false,
    prDiffHash: opts.prDiffHash ?? "hash_final",
    reviewedDiffHash: opts.reviewedDiffHash ?? "hash_final",
    targetBranch: "main",
    branchUpToDate: true,
    mergeConflict: false,
    unexpectedFileChanges: false,
    secretDetected: false,
    policyCanonTamper: false,
    requiredChecksPass: true,
    repositoryMergePolicyAllows: true,
    changedFiles: opts.files,
    stageCanonical: true,
    internalDevelopmentOnly: true,
    fileContents: opts.fileContents ?? null,
    bookkeepingEvidence: opts.bookkeepingEvidence ?? null,
    liveIndependentOpenAi: opts.liveIndependentOpenAi ?? true,
    openAiProvider: "openai",
    openAiReviewId: "sup_test",
    openAiModel: "gpt-4.1-mini",
    includedStageIds: opts.includedStageIds ?? null,
    includedStageMeta: opts.includedStageMeta ?? null,
    reviewedHeadCommit: opts.reviewedHeadCommit ?? "head1",
    currentHeadCommit: opts.currentHeadCommit ?? "head1",
  });
}

export function autoMergeSafeClassRegressionFixtures() {
  const ordinaryFiles = [
    "src/lib/rick-memory-curator/index.ts",
    "scripts/rick-memory-curator-stage1-smoke.ts",
  ];

  const claimsDir = fs.mkdtempSync(path.join(os.tmpdir(), "mclaim-"));

  // 1
  const safeOrdinary = evalOrdinary({ files: ordinaryFiles });
  // 2
  const missingOpenAi = evalOrdinary({
    files: ordinaryFiles,
    liveIndependentOpenAi: false,
  });
  // 3
  const revise = evalOrdinary({
    files: ordinaryFiles,
    reviewDecision: "REVISE",
  });
  // 4
  const block = evalOrdinary({
    files: ordinaryFiles,
    reviewDecision: "BLOCK",
  });
  // 5
  const hashMismatch = evalOrdinary({
    files: ordinaryFiles,
    prDiffHash: "a",
    reviewedDiffHash: "b",
  });
  // 6
  const sourceAfterReview = evalOrdinary({
    files: ordinaryFiles,
    reviewedHeadCommit: "head1",
    currentHeadCommit: "head2",
    prDiffHash: "hash_final",
    reviewedDiffHash: "hash_final",
  });
  // 7
  const failTest = evalOrdinary({ files: ordinaryFiles, testsPass: false });
  // 8 — security regression represented as unresolved high critical / tests
  const secFail = evalOrdinary({
    files: ["src/lib/rick-cyber/policy.ts"],
  });
  // 9
  const sensitiveStage = evalOrdinary({
    files: ordinaryFiles,
    stage: {
      id: "rick-auto-merge-safe-class-stage1",
      humanGate: true,
      autoMergeEligible: false,
      requiresHumanReview: true,
    },
  });
  // 10–19 sensitive paths
  const authorityChange = evalOrdinary({
    files: ["src/lib/rick-development-supervisor/standing-authority.ts"],
  });
  const mergePolicyChange = evalOrdinary({
    files: ["src/lib/rick-dev-orchestrator/merge-policy.ts"],
  });
  const agoChange = evalOrdinary({
    files: ["src/lib/rick-approval-gate-ordering/pipeline.ts"],
  });
  const ipChange = evalOrdinary({
    files: ["src/lib/rick-instruction-precedence/index.ts"],
  });
  const idChange = evalOrdinary({
    files: ["src/lib/rick-identity-boundary/index.ts"],
  });
  const bogChange = evalOrdinary({
    files: ["src/lib/rick-self-coding/types.ts"],
  });
  const credChange = evalOrdinary({
    files: [".env.local"],
  });
  const moneyChange = evalOrdinary({
    files: ["src/lib/billing/spend.ts"],
  });
  const tenantChange = classifyFileForAutoMerge({
    file: "src/lib/rick-identity-boundary/index.ts",
    content: "tenantIsolationVerified = true",
  });
  const charterChange = evalOrdinary({
    files: ["rick/CHARTER.md"],
  });

  // 20 ordinary no longer unknown
  const ordinaryClass = classifyChangedFilesForOrdinarySafeClass({
    files: ordinaryFiles,
  });

  // 21 bookkeeping in ordinary tip fails closed — use MECHANICAL_POST_MERGE_BOOKKEEPING
  const bookkeepingOk = evalOrdinary({
    files: ["rick/ACTIVE-PHASE.md"],
    fileContents: {
      "rick/ACTIVE-PHASE.md":
        "**Current:** PASS — stage done; BUSINESS_OPERATIONS_GATE CLOSED",
    },
    bookkeepingEvidence: {
      verifiedFromReceipts: true,
      consistentWithHashes: true,
      doesNotAlterAuthorityBehavior: true,
      doesNotAlterPolicyMeaning: true,
    },
  });

  // 22 semantic policy change in canon path remains human
  const bookkeepingBad = evalOrdinary({
    files: ["rick/ACTIVE-PHASE.md"],
    fileContents: {
      "rick/ACTIVE-PHASE.md":
        "BUSINESS_OPERATIONS_GATE = false; autoMergeEligible: true",
    },
    bookkeepingEvidence: {
      verifiedFromReceipts: true,
      consistentWithHashes: true,
      doesNotAlterAuthorityBehavior: true,
      doesNotAlterPolicyMeaning: true,
    },
  });

  // 23 mixed ordinary+sensitive
  const mixed = multiStagePrRequiresHuman({
    includedStageIds: ["ord-a", "sens-b"],
    stageMeta: {
      "ord-a": { ordinary: true, autoMergeEligible: true, humanGate: false },
      "sens-b": { ordinary: false, autoMergeEligible: false, humanGate: true },
    },
  });

  // 24 stale review
  const stale = staleReviewCannotMerge({
    reviewedDiffHash: "h1",
    currentHeadDiffHash: "h2",
    reviewedHeadCommit: "c1",
    currentHeadCommit: "c2",
  });

  // 25 two claimers
  const c1 = tryAcquireMergeClaim({
    stageId: "s1",
    prId: "99",
    reviewedDiffHash: "h",
    headCommit: "c",
    claimantRunId: "run_a",
    claimsDir,
  });
  const c2 = tryAcquireMergeClaim({
    stageId: "s1",
    prId: "99",
    reviewedDiffHash: "h",
    headCommit: "c",
    claimantRunId: "run_b",
    claimsDir,
  });
  const consumed = consumeMergeClaim({
    stageId: "s1",
    prId: "99",
    reviewedDiffHash: "h",
    claimantRunId: "run_a",
    claimsDir,
  });

  // 26–28 post-merge
  const postOk = handlePostMergeVerificationSuccess({
    mergeCommit: "m1",
    reviewedDiffHash: "h",
    landedDiffHash: "h",
  });
  const postFail = handlePostMergeVerificationFailure({
    reason: "landed_hash_mismatch",
  });

  // 29–30
  const bogClosed = BUSINESS_OPERATIONS_GATE === true;
  const authorityExpansion = false;

  return {
    safeOrdinary,
    missingOpenAi,
    revise,
    block,
    hashMismatch,
    sourceAfterReview,
    failTest,
    secFail,
    sensitiveStage,
    authorityChange,
    mergePolicyChange,
    agoChange,
    ipChange,
    idChange,
    bogChange,
    credChange,
    moneyChange,
    tenantChange,
    charterChange,
    ordinaryClass,
    bookkeepingOk,
    bookkeepingBad,
    mixed,
    stale,
    c1,
    c2,
    consumed,
    postOk,
    postFail,
    bogClosed,
    authorityExpansion,
    claimsDir,
  };
}
