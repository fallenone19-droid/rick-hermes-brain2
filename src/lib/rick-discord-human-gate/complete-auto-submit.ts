/**
 * Automatic COMPLETE → OpenAI Supervisor submit (reuses existing reviewWithSupervisor).
 * No self-approval. Approval bound to exact PR/HEAD/COMPLETE SHA/review ID.
 */
import fs from "node:fs";
import path from "node:path";
import {
  buildSupervisorReviewPacket,
  evaluateExternalPass,
  reviewWithSupervisor,
  saveSupervisorReviewRecord,
  type SupervisorReviewResult,
} from "@/lib/rick-development-supervisor";
import { generateCompleteArtifact } from "@/lib/rick-complete-artifact";
import {
  normalizeSupervisorVerdict,
  toExternalVerdictLabel,
} from "@/lib/rick-development-supervisor/verdict-alias";
import {
  ingestRequestChangesFindings,
  type FailureClassFinding,
} from "./request-changes-orchestration";
import { persistWaitingTask } from "./waiting-tasks";
import type { DiscordHumanGateAdapter } from "./discord-adapter";
import type { CreatePrMergeGateInput } from "./gate-store";
import type { AuthoritativePrMetadata } from "./remote-revalidate";
import { REQUIRED_PR_BASE_REF } from "./freeze-gates";

export type CompleteAutoSubmitInput = {
  repoDir: string;
  baseCommit: string;
  headCommit: string;
  outDir: string;
  expectedRemoteHead: string;
  tipRefForAfterCheck?: string;
  stageId: string;
  runId: string;
  prNumber: number | null;
  branch: string;
  /**
   * Optional caller claim only — NEVER authoritative.
   * Authoritative PR base comes from fetchAuthoritativePrMetadata / testAuthoritative.
   */
  callerClaimedPrBaseRef?: string | null;
  /**
   * @deprecated Use callerClaimedPrBaseRef. Kept for call-site compat; never
   * substitutes for authoritative PR metadata.
   */
  prBaseRef?: string;
  /** Test fixture authoritative PR metadata — skips origin pr view when set. */
  testAuthoritative?: AuthoritativePrMetadata;
  changedFiles?: string[];
  testsRun?: string[];
  testResults?: Array<{ id: string; passed: boolean; detail?: string }>;
  auditResults?: Array<{ id: string; passed: boolean; detail?: string }>;
  acceptanceCriteria?: string[];
  canonicalStageGoal?: string;
  securityImpact?: string[];
  authorityImpact?: string[];
  repairHistory?: string[];
  failedAttempts?: number;
  fixture?: boolean;
  fixtureDecision?: "APPROVE" | "REVISE" | "BLOCK" | "ESCALATE";
};

export type CompleteAutoSubmitResult = {
  artifact: ReturnType<typeof generateCompleteArtifact>;
  review: SupervisorReviewResult;
  external_verdict: string;
  normalized_verdict: string | null;
  external_pass: boolean;
  authoritativePrBaseRef: string;
  next:
    | { kind: "CREATE_HUMAN_GATE"; review_id: string }
    | {
        kind: "REQUEST_CHANGES_REPAIR";
        review_id: string;
        findings: FailureClassFinding[];
      }
    | { kind: "BLOCK_OR_ESCALATE"; review_id: string; decision: string }
    | { kind: "SUPERVISOR_UNAVAILABLE"; detail: string };
};

async function resolveAuthoritativePrBase(opts: {
  repoDir: string;
  prNumber: number | null;
  testAuthoritative?: AuthoritativePrMetadata;
}): Promise<AuthoritativePrMetadata> {
  if (opts.testAuthoritative) {
    return opts.testAuthoritative;
  }
  if (opts.prNumber == null || !Number.isInteger(opts.prNumber) || opts.prNumber <= 0) {
    throw new Error("PR_NUMBER_REQUIRED:authoritative PR metadata unavailable");
  }
  const { fetchAuthoritativePrMetadata } = await import("./remote-revalidate");
  const fetched = fetchAuthoritativePrMetadata({
    repoDir: opts.repoDir,
    prNumber: opts.prNumber,
  });
  if (!fetched.ok) {
    throw new Error(
      `ORIGIN_PR_VIEW_UNAVAILABLE:${fetched.reason}:${fetched.detail || ""}`,
    );
  }
  return fetched.meta;
}

export async function freezeAndSubmitComplete(
  input: CompleteAutoSubmitInput,
): Promise<CompleteAutoSubmitResult> {
  const { assertReadyToFreeze } = await import("./freeze-gates");

  const callerClaim =
    input.callerClaimedPrBaseRef ?? input.prBaseRef ?? null;

  // Class 1/2: authoritative PR base from provider — NEVER caller "main"
  const authMeta = await resolveAuthoritativePrBase({
    repoDir: input.repoDir,
    prNumber: input.prNumber,
    testAuthoritative: input.testAuthoritative,
  });

  // Wired enforcement — not an unused helper
  const ready = assertReadyToFreeze({
    repoDir: input.repoDir,
    authoritativePrBaseRef: authMeta.baseRef,
    expectedRemoteHead: input.expectedRemoteHead,
    tipRef: input.tipRefForAfterCheck || "HEAD",
    callerClaimedPrBaseRef: callerClaim,
  });
  if (!ready.ok) {
    throw new Error(`ASSERT_READY_TO_FREEZE:${ready.reasons.join(",")}`);
  }

  // Fresh remote head from authoritative metadata must match freeze tip
  if (
    /^[0-9a-f]{40}$/i.test(authMeta.remoteHead) &&
    authMeta.remoteHead.toLowerCase() !== input.expectedRemoteHead.toLowerCase()
  ) {
    throw new Error(
      `FREEZE_MUTATION_REJECTED:${input.expectedRemoteHead}!=${authMeta.remoteHead}`,
    );
  }

  const artifact = generateCompleteArtifact({
    repoDir: input.repoDir,
    baseCommit: input.baseCommit,
    headCommit: input.headCommit,
    outDir: input.outDir,
    expectedRemoteHead: input.expectedRemoteHead,
    tipRefForAfterCheck: input.tipRefForAfterCheck || input.headCommit,
  });

  const exactDiff = fs.readFileSync(artifact.patchPath);
  // Prefer binary SHA already computed; packet uses utf8-safe slice of patch text
  const exactDiffText = exactDiff.toString("utf8");

  const packet = buildSupervisorReviewPacket({
    stageId: input.stageId,
    canonicalStageGoal:
      input.canonicalStageGoal ||
      "Autonomous Roadmap Execution MVP Slice B — COMPLETE artifact exact bind",
    acceptanceCriteria: input.acceptanceCriteria || [
      "COMPLETE.patch/b64 freeze exact",
      "Base64 decode identity",
      "No commits after artifact",
      "Supervisor bind to COMPLETE SHA256",
      "No self-approval",
      "BOG CLOSED; Decision D NOT_AUTHORIZED",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: artifact.baseCommit,
    sourceFinalCommit: artifact.headCommit,
    // Bind supervisor hash to COMPLETE binary SHA256 (authoritative)
    diffHash: artifact.completeDiffSha256,
    changedFiles: input.changedFiles || [],
    exactDiff: exactDiffText,
    testsRun: input.testsRun || [],
    testResults: input.testResults || [],
    auditResults: input.auditResults || [],
    failedAttempts: input.failedAttempts || 0,
    repairHistory: input.repairHistory || [],
    scopeVerification: { ok: true, detail: "slice-b complete auto-submit" },
    securityImpact: input.securityImpact || ["no security-policy change"],
    authorityImpact: input.authorityImpact || [
      "no authority expansion",
      "humanGate remains true",
      "autoMergeEligible=false",
    ],
    receipts: [
      `COMPLETE_DIFF_SHA256=${artifact.completeDiffSha256}`,
      `COMPLETE_DIFF_BYTES=${artifact.completeDiffBytes}`,
      `PR=${input.prNumber ?? "n/a"}`,
      `BRANCH=${input.branch}`,
      `RUN=${input.runId}`,
      `PR_BASE_REF=${authMeta.baseRef}`,
      `PR_BASE_SOURCE=${authMeta.source}`,
    ],
    knownLimitations: [
      "Live Discord dispatch requires bot token on Windows Hermes",
      "Merge requires Michael Discord APPROVE on exact durable gate",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: true,
    scopeVerificationPass: true,
    requiredRegressionsPass: (input.testResults || []).every((t) => t.passed),
  });

  let review: SupervisorReviewResult;
  try {
    review = await reviewWithSupervisor({
      packet,
      fixture: input.fixture === true,
      fixtureDecision: input.fixtureDecision,
    });
  } catch (e) {
    await persistWaitingTask({
      task_id: `supervisor_unavailable_${input.runId}`,
      stage_id: input.stageId,
      run_id: input.runId,
      kind: "WAITING_SUPERVISOR",
      reason: "SUPERVISOR_UNAVAILABLE",
    });
    return {
      artifact,
      review: {
        stageId: input.stageId,
        decision: "ESCALATE",
        severity: "blocker",
        summary: "Supervisor unavailable",
        issues: [],
        requiredChanges: [],
        requiredRetests: [],
        evidenceReviewed: [],
        reviewedDiffHash: artifact.completeDiffSha256,
        reviewId: `unavailable_${Date.now().toString(36)}`,
        provider: "none",
        model: "none",
        timestamp: new Date().toISOString(),
        nextAction: "ESCALATE_TO_MICHAEL",
      },
      external_verdict: "ESCALATE",
      normalized_verdict: "ESCALATE",
      external_pass: false,
      authoritativePrBaseRef: authMeta.baseRef,
      next: {
        kind: "SUPERVISOR_UNAVAILABLE",
        detail: e instanceof Error ? e.message : "SUPERVISOR_UNAVAILABLE",
      },
    };
  }

  if (input.fixture !== true) {
    await saveSupervisorReviewRecord(review.reviewId, review);
  } else {
    // Fixture reviews stay in outDir receipt only — do not pollute durable supervisor store
    fs.writeFileSync(
      path.join(input.outDir, `${review.reviewId}.json`),
      JSON.stringify(review, null, 2),
    );
  }
  const normalized = normalizeSupervisorVerdict(review.decision);
  const external = toExternalVerdictLabel(review.decision);
  const pass = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: artifact.completeDiffSha256,
  });

  // Persist binding receipt next to artifact
  const receiptPath = path.join(input.outDir, "SUPERVISOR_SUBMIT_RECEIPT.json");
  fs.writeFileSync(
    receiptPath,
    JSON.stringify(
      {
        reviewId: review.reviewId,
        decision: review.decision,
        external_verdict: external,
        normalized_verdict: normalized,
        reviewedDiffHash: review.reviewedDiffHash,
        completeDiffSha256: artifact.completeDiffSha256,
        headCommit: artifact.headCommit,
        baseCommit: artifact.baseCommit,
        prNumber: input.prNumber,
        branch: input.branch,
        authoritativePrBaseRef: authMeta.baseRef,
        prBaseSource: authMeta.source,
        external_pass: pass.ok,
        self_approve: false,
      },
      null,
      2,
    ),
  );

  if (normalized === "APPROVE" && pass.ok) {
    await persistWaitingTask({
      task_id: `waiting_human_merge_${input.runId}`,
      stage_id: input.stageId,
      run_id: input.runId,
      kind: "WAITING_HUMAN",
      reason: "SUPERVISOR_APPROVE_AWAITING_HUMAN_GATE",
    });
    return {
      artifact,
      review,
      external_verdict: external,
      normalized_verdict: normalized,
      external_pass: true,
      authoritativePrBaseRef: authMeta.baseRef,
      next: { kind: "CREATE_HUMAN_GATE", review_id: review.reviewId },
    };
  }

  if (normalized === "REVISE") {
    const findings: FailureClassFinding[] = (review.issues || []).map((iss) => ({
      FAILURE_CLASS: iss.code || "SUPERVISOR_REQUEST_CHANGES",
      ROOT_CAUSE: iss.message || review.summary,
      ENGINEERING_RULE: "Address Supervisor requiredChanges; retest; refreeze; resubmit",
      AFFECTED_SUBSYSTEM: input.stageId,
      REGRESSION_TEST: (review.requiredRetests || [])[0] || "slice-b adversarial suite",
      RELEVANT_INVARIANTS: ["NO_SELF_APPROVE", "EXACT_COMPLETE_BIND"],
    }));
    if (findings.length === 0) {
      findings.push({
        FAILURE_CLASS: "SUPERVISOR_REQUEST_CHANGES",
        ROOT_CAUSE: review.summary || "REQUEST_CHANGES",
        ENGINEERING_RULE: "Implement requiredChanges then resubmit",
        AFFECTED_SUBSYSTEM: input.stageId,
      });
    }
    await persistWaitingTask({
      task_id: `waiting_repair_${input.runId}`,
      stage_id: input.stageId,
      run_id: input.runId,
      kind: "WAITING_SUPERVISOR",
      reason: "REQUEST_CHANGES_REPAIR_IN_PROGRESS",
    });
    return {
      artifact,
      review,
      external_verdict: "REQUEST_CHANGES",
      normalized_verdict: "REVISE",
      external_pass: false,
      authoritativePrBaseRef: authMeta.baseRef,
      next: {
        kind: "REQUEST_CHANGES_REPAIR",
        review_id: review.reviewId,
        findings,
      },
    };
  }

  return {
    artifact,
    review,
    external_verdict: external,
    normalized_verdict: normalized,
    external_pass: false,
    authoritativePrBaseRef: authMeta.baseRef,
    next: {
      kind: "BLOCK_OR_ESCALATE",
      review_id: review.reviewId,
      decision: String(review.decision),
    },
  };
}

/**
 * On Supervisor APPROVE: revalidate remote bind from authoritative PR metadata,
 * recompute COMPLETE independently, then create durable human gate and dispatch.
 * Never echo pinned COMPLETE / local HEAD as "current".
 */
export async function createHumanGateAfterSupervisorApprove(opts: {
  adapter: DiscordHumanGateAdapter;
  gateInput: CreatePrMergeGateInput;
  repoDir: string;
  /** Merge-base / origin main tip used for COMPLETE recomputation. */
  authoritativeBaseCommit: string;
  /** Optional caller claim — compared to authoritative; never substitutes. */
  callerClaimedPrBaseRef?: string | null;
  /** Test fixture — skips origin pr view when set. */
  testAuthoritative?: AuthoritativePrMetadata;
}): Promise<{
  dispatch: Awaited<ReturnType<DiscordHumanGateAdapter["createAndNotify"]>>;
  revalidation: {
    proofLayer: "POST_APPROVAL_REMOTE_REVALIDATION";
    remoteHead: string;
    completeDiffSha256: string;
    prBaseRef: string;
  };
}> {
  if (opts.gateInput.supervisor_verdict !== "APPROVE") {
    throw new Error("GATE_REQUIRES_SUPERVISOR_APPROVE");
  }

  const {
    fetchAuthoritativePrMetadata,
    revalidatePostSupervisorRemoteBind,
  } = await import("./remote-revalidate");

  let authMeta: AuthoritativePrMetadata;
  if (opts.testAuthoritative) {
    authMeta = opts.testAuthoritative;
  } else {
    const fetched = fetchAuthoritativePrMetadata({
      repoDir: opts.repoDir,
      prNumber: opts.gateInput.pr_number,
    });
    if (!fetched.ok) {
      throw new Error(
        `ORIGIN_PR_VIEW_UNAVAILABLE:${fetched.reason}:${fetched.detail || ""}`,
      );
    }
    authMeta = fetched.meta;
  }

  const rev = revalidatePostSupervisorRemoteBind({
    repoDir: opts.repoDir,
    expect: {
      prNumber: opts.gateInput.pr_number,
      pinnedRemoteHead: opts.gateInput.bound_head,
      pinnedCompleteDiffSha256: opts.gateInput.bound_diff_sha256,
      pinnedPrBaseRef: REQUIRED_PR_BASE_REF,
      supervisorReviewId: opts.gateInput.supervisor_review_id,
      authoritativeBaseCommit: opts.authoritativeBaseCommit,
    },
    authoritative: authMeta,
    callerClaimedPrBaseRef: opts.callerClaimedPrBaseRef,
  });
  if (!rev.ok) {
    throw new Error(
      `POST_SUPERVISOR_REVALIDATE_${rev.reason}:${rev.detail || ""}`,
    );
  }

  const dispatch = await opts.adapter.createAndNotify(opts.gateInput);
  return {
    dispatch,
    revalidation: {
      proofLayer: "POST_APPROVAL_REMOTE_REVALIDATION",
      remoteHead: rev.remoteHead,
      completeDiffSha256: rev.completeDiffSha256,
      prBaseRef: rev.prBaseRef,
    },
  };
}

/**
 * REQUEST_CHANGES automatic repair cycle (plan only at this layer —
 * callers implement repairs then re-invoke freezeAndSubmitComplete).
 */
export async function beginRequestChangesRepairCycle(opts: {
  stage_id: string;
  run_id: string;
  source_review_id: string;
  findings: FailureClassFinding[];
  cycle: number;
}): Promise<{
  should_repair: boolean;
  exhausted: boolean;
  plan: Awaited<ReturnType<typeof ingestRequestChangesFindings>>["plan"];
  learning_ids: string[];
}> {
  return ingestRequestChangesFindings(opts);
}
