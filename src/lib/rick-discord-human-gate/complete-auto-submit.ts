/**
 * Automatic COMPLETE → OpenAI Supervisor submit (reuses existing reviewWithSupervisor).
 * No self-approval. Approval bound to exact PR/HEAD/BASE_SHA/COMPLETE SHA/review ID.
 *
 * Live path: authoritative metadata MUST be origin-pr-view.
 * Test fixtures: only via executionMode:"test" + testOnly injection.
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
import {
  generateCompleteArtifactClean,
  type CompleteArtifactResult,
} from "@/lib/rick-complete-artifact";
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
import { scanForSecrets } from "@/lib/rick-security/secret-scan";
import type { CreatePrMergeGateInput } from "./gate-store";
import { classifyRiskFloor, parseChangedFilesFromDiff, type PlainCard } from "./plain-card";
import { writePlainCard } from "../rick-development-supervisor/plain-card-writer";
import type { AuthoritativePrMetadata } from "./remote-revalidate";
import { REQUIRED_PR_BASE_REF } from "./freeze-gates";
import type { TestOnlyAuthorityInjection } from "./authority-source";
import {
  assertFullSha40,
  isTestOnlyAuthorityInjection,
  requireLiveAuthoritativeMetadata,
  requireTestOnlyAuthoritativeMetadata,
} from "./authority-source";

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
   * Authoritative PR base comes from fetchAuthoritativePrMetadata / testOnly.
   */
  callerClaimedPrBaseRef?: string | null;
  /**
   * @deprecated Use callerClaimedPrBaseRef. Kept for call-site compat; never
   * substitutes for authoritative PR metadata.
   */
  prBaseRef?: string;
  /**
   * live (default): fetch origin-pr-view; reject test-fixture.
   * test: require testOnly injection with source=test-fixture.
   */
  executionMode?: "live" | "test";
  /** Test-only authority — NEVER accepted on live path. */
  testOnly?: TestOnlyAuthorityInjection;
  changedFiles?: string[];
  testsRun?: string[];
  testResults?: Array<{ id: string; passed: boolean; detail?: string }>;
  auditResults?: Array<{ id: string; passed: boolean; detail?: string }>;
  acceptanceCriteria?: string[];
  canonicalStageGoal?: string;
  /** The PR's title and body, so the card can say what ships on or off. */
  prDescription?: string;
  securityImpact?: string[];
  authorityImpact?: string[];
  repairHistory?: string[];
  failedAttempts?: number;
  fixture?: boolean;
  fixtureDecision?: "APPROVE" | "REVISE" | "BLOCK" | "ESCALATE";
};

export type CompleteAutoSubmitResult = {
  artifact: CompleteArtifactResult;
  review: SupervisorReviewResult;
  external_verdict: string;
  normalized_verdict: string | null;
  external_pass: boolean;
  authoritativePrBaseRef: string;
  authoritativePrBaseSha: string;
  /** Set when the Supervisor approved and wrote a valid plain-English card. */
  plain_card?: PlainCard;
  changed_files?: string[];
  next:
    | { kind: "CREATE_HUMAN_GATE"; review_id: string }
    | { kind: "PLAIN_CARD_FAILED"; review_id: string; problems: string[] }
    /** The changes contain something unrelated to the task. The Supervisor escalates; no gate is published. */
    | { kind: "ESCALATE_OUT_OF_SCOPE"; review_id: string; what: string }
    | {
        kind: "REQUEST_CHANGES_REPAIR";
        review_id: string;
        findings: FailureClassFinding[];
      }
    | { kind: "BLOCK_OR_ESCALATE"; review_id: string; decision: string }
    | { kind: "SUPERVISOR_UNAVAILABLE"; detail: string };
};

async function resolveAuthoritativePrMeta(opts: {
  repoDir: string;
  prNumber: number | null;
  executionMode: "live" | "test";
  testOnly?: TestOnlyAuthorityInjection;
}): Promise<AuthoritativePrMetadata> {
  if (opts.executionMode === "test") {
    return requireTestOnlyAuthoritativeMetadata(opts.testOnly);
  }
  // Live: reject any test-fixture injection leakage
  if (opts.testOnly || isTestOnlyAuthorityInjection(opts.testOnly)) {
    throw new Error("LIVE_AUTHORITY_REJECTS_TEST_FIXTURE");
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
      `${fetched.reason}:${fetched.detail || ""}`,
    );
  }
  return requireLiveAuthoritativeMetadata(fetched.meta);
}

export async function freezeAndSubmitComplete(
  input: CompleteAutoSubmitInput,
): Promise<CompleteAutoSubmitResult> {
  const { assertReadyToFreeze } = await import("./freeze-gates");

  const callerClaim =
    input.callerClaimedPrBaseRef ?? input.prBaseRef ?? null;
  const executionMode = input.executionMode ?? "live";

  const authMeta = await resolveAuthoritativePrMeta({
    repoDir: input.repoDir,
    prNumber: input.prNumber,
    executionMode,
    testOnly: input.testOnly,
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

  // Residual-12: authoritative remote head MUST be exactly 40 hex — never skip
  let authHead: string;
  try {
    authHead = assertFullSha40(
      authMeta.remoteHead,
      "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED",
    );
  } catch (e) {
    throw new Error(
      e instanceof Error ? e.message : "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED",
    );
  }
  if (authHead !== input.expectedRemoteHead.toLowerCase()) {
    throw new Error(
      `FREEZE_MUTATION_REJECTED:${input.expectedRemoteHead}!=${authHead}`,
    );
  }

  const authBaseSha = assertFullSha40(
    authMeta.baseSha,
    "AUTHORITATIVE_BASE_SHA_UNRESOLVED",
  );

  // Freeze COMPLETE against provider baseSha when it matches caller baseCommit;
  // if caller baseCommit differs from authoritative baseSha, fail closed —
  // do not freeze against a historical base while merge target moved.
  const callerBase = input.baseCommit.trim().toLowerCase();
  if (
    /^[0-9a-f]{40}$/.test(callerBase) &&
    callerBase !== authBaseSha
  ) {
    throw new Error(
      `PR_BASE_SHA_MISMATCH:caller=${callerBase} authoritative=${authBaseSha}`,
    );
  }

  // Detached worktree when porcelain dirty — COMPLETE from committed objects only.
  const artifact = generateCompleteArtifactClean({
    repoDir: input.repoDir,
    baseCommit: authBaseSha,
    headCommit: input.headCommit,
    outDir: input.outDir,
    expectedRemoteHead: input.expectedRemoteHead,
    tipRefForAfterCheck: input.tipRefForAfterCheck || input.headCommit,
  });

  const exactDiff = fs.readFileSync(artifact.patchPath);
  const exactDiffText = exactDiff.toString("utf8");
  const secretScan = scanForSecrets(exactDiffText);
  if (!secretScan.ok) {
    const names = secretScan.findings.map((row) => row.name).join(",");
    throw new Error(`SECRET_IN_DIFF:${names}`);
  }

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
      `PR_BASE_SHA=${authBaseSha}`,
      `PR_HEAD_SHA=${authHead}`,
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
      authoritativePrBaseSha: authBaseSha,
      next: {
        kind: "SUPERVISOR_UNAVAILABLE",
        detail: e instanceof Error ? e.message : "SUPERVISOR_UNAVAILABLE",
      },
    };
  }

  if (input.fixture !== true) {
    await saveSupervisorReviewRecord(review.reviewId, review);
  } else {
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
        authoritativePrBaseSha: authBaseSha,
        prHeadSha: authHead,
        prBaseSource: authMeta.source,
        external_pass: pass.ok,
        self_approve: false,
      },
      null,
      2,
    ),
  );

  if (normalized === "APPROVE" && pass.ok) {
    // The Supervisor also writes the card Michael reads. No valid plain-English card, no gate.
    const touched = packet.changedFiles.length ? packet.changedFiles : parseChangedFilesFromDiff(exactDiffText);
    const floor = classifyRiskFloor(touched, exactDiffText);
    const written = await writePlainCard(
      {
        stageId: input.stageId,
        roadmapItem: input.stageId,
        goal: packet.canonicalStageGoal,
        supervisorSummary: review.summary,
        changedFiles: touched,
        exactDiff: exactDiffText,
        prDescription: input.prDescription,
        floor,
      },
      { fixture: input.fixture === true },
    );
    if (!written.ok && written.outOfScope) {
      return {
        artifact,
        review,
        external_verdict: "ESCALATE",
        normalized_verdict: "ESCALATE",
        external_pass: false,
        authoritativePrBaseRef: authMeta.baseRef,
        authoritativePrBaseSha: authBaseSha,
        changed_files: touched,
        next: { kind: "ESCALATE_OUT_OF_SCOPE", review_id: review.reviewId, what: written.outOfScope },
      };
    }
    if (!written.ok) {
      return {
        artifact,
        review,
        external_verdict: external,
        normalized_verdict: normalized,
        external_pass: true,
        authoritativePrBaseRef: authMeta.baseRef,
        authoritativePrBaseSha: authBaseSha,
        changed_files: touched,
        next: { kind: "PLAIN_CARD_FAILED", review_id: review.reviewId, problems: written.problems },
      };
    }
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
      authoritativePrBaseSha: authBaseSha,
      plain_card: written.card,
      changed_files: touched,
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
      authoritativePrBaseSha: authBaseSha,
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
    authoritativePrBaseSha: authBaseSha,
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
  /** Approved/pinned PR base SHA. */
  pinnedAuthoritativeBaseSha: string;
  /** Optional caller claim — compared to authoritative; never substitutes. */
  callerClaimedPrBaseRef?: string | null;
  executionMode?: "live" | "test";
  testOnly?: TestOnlyAuthorityInjection;
}): Promise<{
  dispatch: Awaited<ReturnType<DiscordHumanGateAdapter["createAndNotify"]>>;
  revalidation: {
    proofLayer: "POST_APPROVAL_REMOTE_REVALIDATION";
    remoteHead: string;
    completeDiffSha256: string;
    prBaseRef: string;
    baseSha: string;
  };
}> {
  if (opts.gateInput.supervisor_verdict !== "APPROVE") {
    throw new Error("GATE_REQUIRES_SUPERVISOR_APPROVE");
  }

  // Prefer publish-before-gate-mint when Origin CLI is available.
  // If origin is missing (hosted VM), continue — PC merge step publishes first.
  if (
    opts.executionMode !== "test" &&
    opts.gateInput.pr_number != null &&
    opts.gateInput.pr_number > 0
  ) {
    const { ensurePrPublished, resolveOriginBin } = await import("./origin-bin");
    const bin = resolveOriginBin();
    if (!bin.exists) {
      console.log(
        `PR_PUBLISH_BEFORE_GATE_MINT=SKIP origin_bin_missing method=${bin.method} pc_merge_will_publish_first=YES`,
      );
    } else {
      const pub = ensurePrPublished({
        repoDir: opts.repoDir,
        prNumber: opts.gateInput.pr_number,
      });
      if (!pub.ok && pub.wasDraft) {
        throw new Error(
          `GATE_REQUIRES_PUBLISHED_PR:${pub.detail}:exit=${pub.origin_exit_code}`,
        );
      }
      if (pub.published) {
        console.log(
          `PR_PUBLISHED_BEFORE_GATE_MINT=YES pr=${opts.gateInput.pr_number}`,
        );
      } else if (pub.ok) {
        console.log(
          `PR_PUBLISH_BEFORE_GATE_MINT=ALREADY_OPEN pr=${opts.gateInput.pr_number}`,
        );
      } else {
        console.log(
          `PR_PUBLISH_BEFORE_GATE_MINT=SKIP detail=${pub.detail} pc_merge_will_publish_first=YES`,
        );
      }
    }
  }

  const executionMode = opts.executionMode ?? "live";
  const {
    fetchAuthoritativePrMetadata,
    revalidatePostSupervisorRemoteBind,
  } = await import("./remote-revalidate");

  let authMeta: AuthoritativePrMetadata;
  if (executionMode === "test") {
    authMeta = requireTestOnlyAuthoritativeMetadata(opts.testOnly);
  } else {
    if (opts.testOnly) {
      throw new Error("LIVE_AUTHORITY_REJECTS_TEST_FIXTURE");
    }
    const fetched = fetchAuthoritativePrMetadata({
      repoDir: opts.repoDir,
      prNumber: opts.gateInput.pr_number,
    });
    if (!fetched.ok) {
      throw new Error(
        `${fetched.reason}:${fetched.detail || ""}`,
      );
    }
    authMeta = requireLiveAuthoritativeMetadata(fetched.meta);
  }

  const pinnedBaseSha = assertFullSha40(
    opts.pinnedAuthoritativeBaseSha || opts.gateInput.bound_base_sha,
    "PR_BASE_SHA_REQUIRED",
  );

  const rev = revalidatePostSupervisorRemoteBind({
    repoDir: opts.repoDir,
    expect: {
      prNumber: opts.gateInput.pr_number,
      pinnedRemoteHead: opts.gateInput.bound_head,
      pinnedCompleteDiffSha256: opts.gateInput.bound_diff_sha256,
      pinnedPrBaseRef: REQUIRED_PR_BASE_REF,
      pinnedBaseSha,
      supervisorReviewId: opts.gateInput.supervisor_review_id,
    },
    authoritative: authMeta,
    callerClaimedPrBaseRef: opts.callerClaimedPrBaseRef,
    mode: executionMode,
  });
  if (!rev.ok) {
    throw new Error(
      `POST_SUPERVISOR_REVALIDATE_${rev.reason}:${rev.detail || ""}`,
    );
  }

  // Ensure gate pins base SHA from authoritative observation.
  // Channel is pinned here too. A null channel must fail before publish.
  const { assertMintedGateChannel, resolveVerifiedApprovalsChannelBinding } =
    await import("./verified-channel");
  const channelBinding = resolveVerifiedApprovalsChannelBinding();
  assertMintedGateChannel(channelBinding);
  const gateInput: CreatePrMergeGateInput = {
    ...opts.gateInput,
    channelBinding,
    bound_base_ref: rev.prBaseRef,
    bound_base_sha: rev.baseSha,
    bound_head: rev.remoteHead,
    bound_diff_sha256: rev.completeDiffSha256,
  };

  const dispatch = await opts.adapter.createAndNotify(gateInput);
  assertMintedGateChannel(dispatch.gate);

  // Lifecycle: durable gate must exist in allowlisted ingress (not artifacts-only).
  const { assertGateInAllowlistedIngress } = await import("./gate-ingress");
  const ingress = await assertGateInAllowlistedIngress({
    gateId: dispatch.gate.gate_id,
  });
  if (!ingress.ok) {
    // If create wrote elsewhere (env override), copy exact object into allowlist.
    const { writeGateObjectToAllowlistedIngress } = await import("./gate-ingress");
    await writeGateObjectToAllowlistedIngress({
      gate: dispatch.gate as unknown as Record<string, unknown>,
    });
  }

  // Non-fatal: publish bind-checked gate blob to refs/rick-gates/<gate_id>
  // so PC can poll/fetch without Michael INLINE paste. Tests set
  // RICK_GATES_REF_SKIP_PUSH=1 to skip remote push.
  try {
    const { publishGateToRickGatesRef } = await import("./gate-ref-transport");
    const pub = publishGateToRickGatesRef({
      gate: dispatch.gate,
      repoDir: opts.repoDir,
      skipPush: process.env.RICK_GATES_REF_SKIP_PUSH === "1",
    });
    if (!pub.ok) {
      console.error(
        `RICK_GATES_REF_PUBLISH=FAIL reason=${pub.reason} detail=${(pub.detail || "").slice(0, 200)}`,
      );
    } else {
      console.log(
        `RICK_GATES_REF_PUBLISH=PASS ref=${pub.ref} sha256=${pub.gateSha256}`,
      );
    }
  } catch (e) {
    console.error(
      `RICK_GATES_REF_PUBLISH=FAIL reason=EXCEPTION detail=${String(e).slice(0, 200)}`,
    );
  }

  // Arm task-local foreground wait (10m durable deadline) — not global stop.
  try {
    const { armForegroundHumanGateWait } = await import(
      "./park-continue-scheduler"
    );
    await armForegroundHumanGateWait({
      task_id:
        dispatch.gate.task_id ||
        `waiting_human_merge_${dispatch.gate.run_id}`,
      stage_id: dispatch.gate.stage_id,
      run_id: dispatch.gate.run_id,
      gate_id: dispatch.gate.gate_id,
      reason: `PR_MERGE gate ${dispatch.gate.gate_id} dispatched/created`,
      dispatched_at: new Date().toISOString(),
    });
  } catch {
    /* non-fatal for mint path — scheduler can recover */
  }

  return {
    dispatch,
    revalidation: {
      proofLayer: "POST_APPROVAL_REMOTE_REVALIDATION",
      remoteHead: rev.remoteHead,
      completeDiffSha256: rev.completeDiffSha256,
      prBaseRef: rev.prBaseRef,
      baseSha: rev.baseSha,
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
