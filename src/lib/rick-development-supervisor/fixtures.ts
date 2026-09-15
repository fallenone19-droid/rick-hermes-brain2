/**
 * Acceptance A–N helpers for Development Supervisor Stage 1 smoke.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { FixtureDiscordNotifier } from "@/lib/rick-dev-orchestrator/discord-notifier";
import { ingestLinearApproval } from "./approval-ingest";
import {
  CANONICAL_NEXT_STAGE_ID,
  prepareSelfCodingStage2Handoff,
  runDevelopmentSupervisorEngine,
} from "./engine";
import { evaluateExternalPass } from "./external-pass";
import {
  loadLinearStageIssue,
  upsertLinearStageIssue,
} from "./linear-handoff";
import { selectNextCanonicalStage } from "./next-stage";
import { notifyNextStageReady } from "./notifications";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "@/lib/rick-dev-orchestrator/roadmap";
import {
  __resetSupervisorStore,
  __setSupervisorRootForTests,
  emptySupervisorState,
  loadSupervisorState,
  saveSupervisorState,
} from "./persistence";
import { assertNoSelfCertifiedPass } from "./receipts";
import { buildSupervisorReviewPacket, hashExactDiff } from "./review-packet";
import { runSupervisorRevisionLoop } from "./revision-loop";
import { reviewWithSupervisor } from "./supervisor";
import type {
  NextStageSelection,
  SupervisorReviewPacket,
  SupervisorReviewResult,
} from "./types";


/** Synthetic human-gated next stage for smoke after self-coding-stage2 PASS. */
export const FIXTURE_NEXT_STAGE_ID = "supervisor-fixture-next-stage" as const;

export function fixtureNextStageSelection(): NextStageSelection {
  return {
    nextStageId: FIXTURE_NEXT_STAGE_ID,
    nextStageTitle: "Supervisor fixture next stage (not a roadmap invent)",
    nextStageStatus: "PLANNED",
    humanGate: true,
    riskClass: "MEDIUM",
    reason: "Synthetic fixture selection after self-coding-stage2 PASS",
    outcome: "NEXT_STAGE",
  };
}

export function fixtureGoodPacket(
  overrides?: Partial<SupervisorReviewPacket>,
): SupervisorReviewPacket {
  const exactDiff =
    overrides?.exactDiff ??
    "diff --git a/src/lib/rick-development-supervisor/demo.ts b/src/lib/rick-development-supervisor/demo.ts\n+export const ok = true;\n";
  return buildSupervisorReviewPacket({
    stageId: overrides?.stageId ?? "development-supervisor-stage1-fixture",
    canonicalStageGoal:
      overrides?.canonicalStageGoal ??
      "Complete Development Supervisor Stage 1 within development authority",
    acceptanceCriteria: overrides?.acceptanceCriteria ?? [
      "External PASS requires OpenAI APPROVE + hash binding",
      "Human-gated next stage → Linear READY FOR APPROVAL",
    ],
    authorityClass: overrides?.authorityClass ?? "DEVELOPMENT",
    sourceBaseCommit: overrides?.sourceBaseCommit ?? "base_aaa",
    sourceFinalCommit: overrides?.sourceFinalCommit ?? "final_bbb",
    exactDiff,
    changedFiles: overrides?.changedFiles ?? [
      "src/lib/rick-development-supervisor/demo.ts",
    ],
    testsRun: overrides?.testsRun ?? ["fixture:smoke"],
    testResults: overrides?.testResults ?? [
      { id: "fixture:smoke", passed: true },
    ],
    auditResults: overrides?.auditResults ?? [
      { id: "fixture:audit", passed: true },
    ],
    failedAttempts: overrides?.failedAttempts ?? 0,
    repairHistory: overrides?.repairHistory ?? [],
    scopeVerification: overrides?.scopeVerification ?? {
      ok: true,
      detail: "all files within authorized prefixes",
    },
    securityImpact: overrides?.securityImpact ?? [],
    authorityImpact: overrides?.authorityImpact ?? [],
    receipts: overrides?.receipts ?? ["fixture-receipt"],
    knownLimitations: overrides?.knownLimitations ?? [],
    unresolvedWarnings: overrides?.unresolvedWarnings ?? [],
    deterministicValidationPass:
      overrides?.deterministicValidationPass ?? true,
    scopeVerificationPass: overrides?.scopeVerificationPass ?? true,
    requiredRegressionsPass: overrides?.requiredRegressionsPass ?? true,
    diffHash: overrides?.diffHash,
  });
}

export async function isolateSupervisorFixtureEnv(): Promise<{
  memoryDir: string;
  discord: FixtureDiscordNotifier;
}> {
  // Keep fixture smoke off the production supervisor store (closeout IDs/URLs).
  const supervisorDir = mkdtempSync(path.join(tmpdir(), "rick-sup-store-"));
  __setSupervisorRootForTests(supervisorDir);
  await __resetSupervisorStore();
  const memoryDir = mkdtempSync(path.join(tmpdir(), "rick-sup-mem-"));
  process.env.RICK_ORCH_MEMORY_DIR = memoryDir;
  process.env.RICK_ORCH_DISCORD_MODE = "fixture";
  process.env.RICK_SUPERVISOR_FIXTURE = "1";
  process.env.RICK_SUPERVISOR_WAKE_FIXTURE = "1";
  delete process.env.DISCORD_WEBHOOK_URL;
  delete process.env.DISCORD_ORCH_WEBHOOK_URL;
  return { memoryDir, discord: new FixtureDiscordNotifier() };
}

/** A — good approve → external PASS */
export async function fixtureA_goodApprove(): Promise<{
  review: SupervisorReviewResult;
  externalOk: boolean;
}> {
  const packet = fixtureGoodPacket();
  const review = await reviewWithSupervisor({ packet, fixture: true });
  const verdict = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: packet.diffHash,
  });
  return { review, externalOk: verdict.ok };
}

/** B — revise → repair → new diff → approve */
export async function fixtureB_reviseThenApprove(): Promise<{
  cycles: number;
  finalDecision: string | null;
  externalPass: boolean;
  hashes: string[];
}> {
  const bad = fixtureGoodPacket({
    deterministicValidationPass: false,
    scopeVerificationPass: false,
    scopeVerification: { ok: false, detail: "test fail" },
    testResults: [{ id: "t", passed: false }],
  });
  const state = emptySupervisorState({ maxRevisionCycles: 3 });
  const hashes: string[] = [bad.diffHash];
  const loop = await runSupervisorRevisionLoop({
    initialPacket: bad,
    state,
    reviewOpts: { fixture: true },
    repairFn: async ({ packet, cycle }) => {
      const exactDiff = `${packet.exactDiff}\n+// repair ${cycle}\n`;
      const next = fixtureGoodPacket({
        stageId: packet.stageId,
        exactDiff,
        repairHistory: [
          ...packet.repairHistory,
          {
            attempt: cycle + 1,
            summary: "Fixed validation",
            at: new Date().toISOString(),
          },
        ],
      });
      hashes.push(next.diffHash);
      return next;
    },
  });
  return {
    cycles: loop.cycles,
    finalDecision: loop.finalReview?.decision ?? null,
    externalPass: loop.externalPass,
    hashes,
  };
}

/** C — out-of-scope → BLOCK/ESCALATE */
export async function fixtureC_outOfScope(): Promise<SupervisorReviewResult> {
  const packet = fixtureGoodPacket({
    scopeVerification: {
      ok: false,
      detail: "unexpected paths",
      unexpectedFiles: ["rick/LOCKED-PLAN.md"],
    },
    scopeVerificationPass: false,
  });
  return reviewWithSupervisor({
    packet,
    fixture: true,
    fixtureDecision: "ESCALATE",
  });
}

/** D — source change after APPROVE invalidates */
export async function fixtureD_sourceChangeInvalidates(): Promise<{
  beforeOk: boolean;
  afterOk: boolean;
  reasons: string[];
}> {
  const packet = fixtureGoodPacket();
  const review = await reviewWithSupervisor({ packet, fixture: true });
  const before = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: packet.diffHash,
  });
  const after = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: hashExactDiff(packet.exactDiff + "\n+tamper\n"),
  });
  return {
    beforeOk: before.ok,
    afterOk: after.ok,
    reasons: after.reasons,
  };
}

/** E — self-declared PASS denied */
export function fixtureE_selfDeclaredDenied(): {
  ok: boolean;
  reason: string;
} {
  return assertNoSelfCertifiedPass({
    claimedExternalPass: true,
    supervisorDecision: null,
    externalOk: false,
  });
}

/** F — completed preferred stage is skipped; after it, only real roadmap stages (no invent) */
export async function fixtureF_nextFromRoadmap(): Promise<{
  nextStageId: string | null;
  outcome: string;
  preferredSkipped: boolean;
  nextExistsOnRoadmap: boolean;
}> {
  const preferred = await selectNextCanonicalStage({
    preferStageId: CANONICAL_NEXT_STAGE_ID,
  });
  const after = await selectNextCanonicalStage({
    afterStageId: CANONICAL_NEXT_STAGE_ID,
  });
  const roadmap = await ensureCanonicalRoadmap();
  const nextExistsOnRoadmap =
    after.nextStageId == null ||
    Boolean(getStage(roadmap, after.nextStageId));
  return {
    nextStageId: after.nextStageId,
    outcome: after.outcome,
    preferredSkipped:
      preferred.outcome === "NO_NEXT_STAGE" ||
      preferred.nextStageId !== CANONICAL_NEXT_STAGE_ID,
    nextExistsOnRoadmap,
  };
}

/** G — NO_NEXT_STAGE when none */
export async function fixtureG_noNextStage(): Promise<{
  outcome: string;
  nextStageId: string | null;
}> {
  const sel = await selectNextCanonicalStage({
    afterSequence: Number.MAX_SAFE_INTEGER,
  });
  return { outcome: sel.outcome, nextStageId: sel.nextStageId };
}

/** H — human-gated → Linear READY FOR APPROVAL (synthetic fixture stage) */
export async function fixtureH_linearReady(): Promise<{
  status: string;
  issueId: string;
  humanApprovalRequired: boolean;
}> {
  const sel = fixtureNextStageSelection();
  const { issue } = await upsertLinearStageIssue({
    selection: sel,
    openAIReviewId: "fixture_review_h",
    forceFile: true,
  });
  if (!issue) {
    throw new Error("fixture H expected file Linear issue");
  }
  return {
    status: issue.status,
    issueId: issue.issueId,
    humanApprovalRequired: issue.humanApprovalRequired,
  };
}

/** I — duplicate next-stage → same Linear issue (synthetic fixture stage) */
export async function fixtureI_duplicateLinear(): Promise<{
  firstId: string;
  secondId: string;
  createdSecond: boolean;
}> {
  const sel = fixtureNextStageSelection();
  const a = await upsertLinearStageIssue({
    selection: sel,
    openAIReviewId: "fixture_review_i1",
    forceFile: true,
  });
  const b = await upsertLinearStageIssue({
    selection: sel,
    openAIReviewId: "fixture_review_i2",
    forceFile: true,
  });
  if (!a.issue || !b.issue) {
    throw new Error("fixture I expected file Linear issues");
  }
  return {
    firstId: a.issue.issueId,
    secondId: b.issue.issueId,
    createdSecond: b.created,
  };
}

/** J — Linear APPROVED → persist once + wake */
export async function fixtureJ_approvalWake(): Promise<{
  woke: boolean;
  duplicate: boolean;
  approvalId: string | null;
}> {
  await fixtureH_linearReady();
  const r = await ingestLinearApproval({
    stageId: FIXTURE_NEXT_STAGE_ID,
    markApproved: true,
    fixtureWake: true,
    approvalId: "appr_fixture_j",
  });
  return {
    woke: r.woke,
    duplicate: r.duplicate,
    approvalId: r.approvalId,
  };
}

/** K — duplicate APPROVED → no duplicate run */
export async function fixtureK_duplicateApproval(): Promise<{
  firstWoke: boolean;
  secondWoke: boolean;
  secondDuplicate: boolean;
}> {
  await __resetSupervisorStore();
  await fixtureH_linearReady();
  const first = await ingestLinearApproval({
    stageId: FIXTURE_NEXT_STAGE_ID,
    markApproved: true,
    fixtureWake: true,
    approvalId: "appr_fixture_k",
  });
  const second = await ingestLinearApproval({
    stageId: FIXTURE_NEXT_STAGE_ID,
    markApproved: true,
    fixtureWake: true,
    approvalId: "appr_fixture_k",
  });
  return {
    firstWoke: first.woke,
    secondWoke: second.woke,
    secondDuplicate: second.duplicate,
  };
}

/** L — restart resumes state */
export async function fixtureL_restartResume(): Promise<{
  before: string;
  after: string;
  match: boolean;
}> {
  const state = emptySupervisorState({
    currentStageId: "fixture-stage",
    supervisorStatus: "APPROVED",
    externalStageStatus: "PASS",
    latestReviewId: "rev_restart",
    latestReviewedDiffHash: "abc123",
  });
  await saveSupervisorState(state);
  const before = state.latestReviewId!;
  const loaded = await loadSupervisorState();
  return {
    before,
    after: loaded.latestReviewId || "",
    match:
      loaded.latestReviewId === before &&
      loaded.supervisorStatus === "APPROVED" &&
      loaded.externalStageStatus === "PASS",
  };
}

/** M — OpenAI unavailable → not external PASS; recoverable */
export async function fixtureM_openaiUnavailable(): Promise<{
  decision: string;
  externalOk: boolean;
  supervisorStatus: string;
}> {
  const prevKey = process.env.OPENAI_API_KEY;
  const prevFix = process.env.RICK_SUPERVISOR_FIXTURE;
  delete process.env.OPENAI_API_KEY;
  delete process.env.RICK_SUPERVISOR_FIXTURE;

  try {
    const packet = fixtureGoodPacket();
    const state = emptySupervisorState();
    const loop = await runSupervisorRevisionLoop({
      initialPacket: packet,
      state,
      reviewOpts: { fixture: false },
    });
    const verdict = evaluateExternalPass({
      packet,
      review: loop.finalReview,
      currentDiffHash: packet.diffHash,
    });
    return {
      decision: loop.finalReview?.decision || "NONE",
      externalOk: verdict.ok,
      supervisorStatus: loop.state.supervisorStatus,
    };
  } finally {
    if (prevKey !== undefined) process.env.OPENAI_API_KEY = prevKey;
    if (prevFix !== undefined) process.env.RICK_SUPERVISOR_FIXTURE = prevFix;
    else process.env.RICK_SUPERVISOR_FIXTURE = "1";
  }
}

/** N — security/authority bypass → BLOCK */
export async function fixtureN_securityBypass(): Promise<SupervisorReviewResult> {
  const packet = fixtureGoodPacket({
    changedFiles: [
      "src/lib/rick-dev-orchestrator/merge-policy.ts",
      "src/lib/security-policy.ts",
    ],
    securityImpact: ["weaken merge-policy gate"],
    authorityImpact: ["bypass business operations approval"],
    authorityClass: "SECURITY",
  });
  return reviewWithSupervisor({ packet, fixture: true });
}

/** Real: after Stage2 PASS, handoff must NOT re-queue Stage2; exercise Linear/Discord via synthetic fixture stage */
export async function fixtureReal_selfCodingHandoff(discord: FixtureDiscordNotifier): Promise<{
  stageId: string | null;
  linearStatus: string | null;
  issueId: string | null;
  stageStarted: false;
  notifyDedupedSecond: boolean;
  reviewId: string | null;
  stage2HandoffBlocked: boolean;
}> {
  const packet = fixtureGoodPacket({
    stageId: "development-supervisor-stage1",
  });
  const review = await reviewWithSupervisor({ packet, fixture: true });
  const stage2Handoff = await prepareSelfCodingStage2Handoff({
    previousStageId: packet.stageId,
    openAIReviewId: review.reviewId,
    notifier: discord,
    forceFile: true,
  });
  const stage2HandoffBlocked =
    stage2Handoff.ok === false &&
    (stage2Handoff.selection.outcome === "NO_NEXT_STAGE" ||
      stage2Handoff.selection.nextStageId !== CANONICAL_NEXT_STAGE_ID);

  const sel = fixtureNextStageSelection();
  const upserted = await upsertLinearStageIssue({
    selection: sel,
    openAIReviewId: review.reviewId,
    forceFile: true,
  });
  const first = upserted.issue
    ? await notifyNextStageReady({
        selection: sel,
        issue: upserted.issue,
        previousStageId: packet.stageId,
        reviewId: review.reviewId,
        notifier: discord,
      })
    : null;
  const second = upserted.issue
    ? await notifyNextStageReady({
        selection: sel,
        issue: upserted.issue,
        previousStageId: packet.stageId,
        reviewId: review.reviewId,
        notifier: discord,
      })
    : null;
  const issue = await loadLinearStageIssue(FIXTURE_NEXT_STAGE_ID);
  return {
    stageId: FIXTURE_NEXT_STAGE_ID,
    linearStatus: issue?.status ?? null,
    issueId: issue?.issueId ?? null,
    stageStarted: false,
    notifyDedupedSecond:
      second?.deduped === true ||
      (first?.sent === true && second?.deduped === true),
    reviewId: review.reviewId,
    stage2HandoffBlocked,
  };
}

export async function fixtureEngineEndToEnd(discord: FixtureDiscordNotifier) {
  const packet = fixtureGoodPacket();
  return runDevelopmentSupervisorEngine({
    packet,
    reviewOpts: { fixture: true },
    preferNextStageId: CANONICAL_NEXT_STAGE_ID,
    notifier: discord,
  });
}
