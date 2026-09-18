/**
 * Rick Development Automation Bridge Stage 1 — Auto-Review public API.
 *
 * Critical policies:
 * - Fail closed on timeout/malformed/unknown
 * - AI cannot override mandatory human gates
 * - Completing N does not auto-approve N+1 unless preauthorized
 * - Idempotent on inputHash + policyVersion
 */
import type {
  BuildRoadmap,
  StageRun,
  StageSpec,
  StopPacket,
} from "@/lib/rick-dev-orchestrator/contracts";
import {
  loadRoadmap,
  loadRuns,
  loadStageSpec,
} from "@/lib/rick-dev-orchestrator/persistence";
import { ensureCanonicalRoadmap, getStage } from "@/lib/rick-dev-orchestrator/roadmap";
import { loadEffectiveRoadmap } from "@/lib/rick-dev-orchestrator/stage-runtime";
import type { AutoReviewResult, ReviewDecision, ReviewRequest } from "./contracts";
import { REVIEW_POLICY_VERSION, REVIEW_PROVIDER_NOT_CONFIGURED } from "./contracts";
import { validateReviewDecision } from "./decision-validator";
import {
  findExistingReview,
  saveReviewRecord,
} from "./persistence";
import {
  canSpendReviewCall,
  recordReviewUsage,
} from "./review-budget";
import {
  createReviewProvider,
  type GetReviewProviderOptions,
  type ReviewProvider,
} from "./review-provider";
import { buildReviewRequest, hashReviewRequest } from "./review-request";
import { parseReviewProviderRaw } from "./review-response";
import { applyReviewDecision } from "./roadmap-bridge";

export type * from "./contracts";
export { REVIEW_POLICY_VERSION, REVIEW_PROVIDER_NOT_CONFIGURED } from "./contracts";
export {
  automatedReviewAllowed,
  forceHumanReview,
} from "./review-policy";
export { extractAuditEvidence } from "./audit-parser";
export { buildReviewRequest, hashReviewRequest } from "./review-request";
export { parseReviewProviderRaw } from "./review-response";
export { validateReviewDecision } from "./decision-validator";
export { applyReviewDecision } from "./roadmap-bridge";
export {
  FixtureReviewProvider,
  UnconfiguredReviewProvider,
  OpenAIReviewProvider,
  createReviewProvider,
  type ReviewProvider,
  type GetReviewProviderOptions,
} from "./review-provider";
export {
  openaiSecretStatus,
  resolveOpenAIReviewModel,
  probeOpenAINetwork,
  OPENAI_API_HOST,
} from "./openai-client";
export { openaiReviewerConnectionStatus } from "./providers/openai-review-provider";
export {
  getReviewBudgetSnapshot,
  recordReviewUsage,
  canSpendReviewCall,
} from "./review-budget";
export { buildReviewPromptPackage, REVIEW_SYSTEM_PROMPT } from "./review-prompt";
export { getReviewAutomationDashboard } from "./read-model";
export {
  __resetReviewStore,
  findExistingReview,
  loadLatestReview,
  listRecentReviews,
  REVIEWS_DIR,
} from "./persistence";

export function getReviewProvider(opts?: GetReviewProviderOptions): ReviewProvider {
  return createReviewProvider(opts);
}

export type RunAutoReviewOpts = {
  stageId: string;
  runId?: string;
  stopPacket?: StopPacket | null;
  run?: StageRun | null;
  roadmap?: BuildRoadmap;
  stageSpec?: StageSpec | null;
  /** Force FixtureReviewProvider */
  fixtureProvider?: boolean;
  provider?: ReviewProvider;
  /** Skip roadmap apply (dry) */
  dryRun?: boolean;
  /** Skip idempotent lookup */
  force?: boolean;
};

export async function runAutoReview(
  opts: RunAutoReviewOpts,
): Promise<AutoReviewResult> {
  const roadmap =
    opts.roadmap ||
    (await loadEffectiveRoadmap(
      (await loadRoadmap()) || (await ensureCanonicalRoadmap()),
    ));
  const stage = getStage(roadmap, opts.stageId);
  if (!stage) {
    const decision = failClosedDecision({
      reviewId: `rev_missing_${opts.stageId}`,
      stageId: opts.stageId,
      reason: `Stage not found: ${opts.stageId}`,
      provider: "none",
      inputHash: "missing-stage",
    });
    return {
      ok: false,
      decision,
      text: decision.reason,
      idempotentReplay: false,
      roadmapApplied: false,
      providerStatus: "ERROR",
    };
  }

  const runs = opts.run ? [opts.run] : await loadRuns();
  const run =
    opts.run ||
    (opts.runId ? runs.find((r) => r.runId === opts.runId) : null) ||
    runs.find((r) => r.stageId === opts.stageId) ||
    null;

  const stageSpec =
    opts.stageSpec !== undefined
      ? opts.stageSpec
      : await loadStageSpec(stage.id);

  const req = buildReviewRequest({
    stage,
    run,
    stopPacket: opts.stopPacket || null,
    roadmap,
    stageSpec,
  });

  const inputHash = hashReviewRequest(req);
  let stopPacketHash: string | null = null;
  if (opts.stopPacket) {
    try {
      const { hashStopPacket } = await import(
        "@/lib/rick-dev-orchestrator/notifications"
      );
      stopPacketHash = hashStopPacket(opts.stopPacket);
    } catch {
      stopPacketHash = null;
    }
  }

  if (!opts.force) {
    const existing = await findExistingReview(inputHash, REVIEW_POLICY_VERSION);
    if (existing) {
      await recordReviewUsage({
        provider: existing.provider || existing.decision.provider || "cache",
        model: existing.model || existing.decision.model,
        status: "CACHED",
        inputHash,
        stageId: existing.stageId,
        cached: true,
      });
      return {
        ok: existing.decision.decision === "APPROVE",
        decision: existing.decision,
        text: `Idempotent replay: ${existing.decision.decision} — ${existing.decision.reason}`,
        idempotentReplay: true,
        roadmapApplied: false,
        providerStatus: "OK",
      };
    }
  }

  const provider =
    opts.provider ||
    getReviewProvider({ fixture: Boolean(opts.fixtureProvider) });

  if (provider.name === "openai" && !opts.fixtureProvider) {
    const budget = await canSpendReviewCall();
    if (!budget.ok) {
      const decision = validateReviewDecision({
        req,
        partial: {
          decision: "HUMAN_REVIEW_REQUIRED",
          stageAccepted: false,
          scoreChangesAccepted: false,
          mayAutoApproveNextStage: false,
          humanActionRequired: true,
          reason: `REVIEW_PAUSED_RECOVERABLE — ${budget.detail}`,
          issues: [
            {
              code: "REVIEW_BUDGET_EXHAUSTED",
              severity: "blocker",
              message: budget.detail,
            },
          ],
          reviewEvidence: [],
        },
        inputHash,
        provider: provider.name,
        stage,
        stageSpec,
      });
      await persistUnlessDry(opts, req, decision, stopPacketHash);
      return {
        ok: false,
        decision,
        text: decision.reason,
        idempotentReplay: false,
        roadmapApplied: false,
        providerStatus: "ERROR",
      };
    }
  }

  let raw;
  try {
    raw = await withTimeout(provider.review(req), 60_000);
  } catch (e) {
    const decision = validateReviewDecision({
      req,
      partial: {
        decision: "HUMAN_REVIEW_REQUIRED",
        stageAccepted: false,
        scoreChangesAccepted: false,
        mayAutoApproveNextStage: false,
        humanActionRequired: true,
        reason: `Provider timeout/error: ${(e as Error).message}`,
        issues: [
          {
            code: "TIMEOUT",
            severity: "blocker",
            message: (e as Error).message,
          },
        ],
        reviewEvidence: [],
      },
      inputHash,
      provider: provider.name,
    });
    await persistUnlessDry(opts, req, decision, stopPacketHash);
    return {
      ok: false,
      decision,
      text: decision.reason,
      idempotentReplay: false,
      roadmapApplied: false,
      providerStatus: "TIMEOUT",
    };
  }

  if (raw.status === REVIEW_PROVIDER_NOT_CONFIGURED) {
    const decision = validateReviewDecision({
      req,
      partial: {
        decision: "HUMAN_REVIEW_REQUIRED",
        stageAccepted: false,
        scoreChangesAccepted: false,
        mayAutoApproveNextStage: false,
        humanActionRequired: true,
        reason: REVIEW_PROVIDER_NOT_CONFIGURED,
        issues: [
          {
            code: REVIEW_PROVIDER_NOT_CONFIGURED,
            severity: "blocker",
            message: "Review provider not configured",
          },
        ],
        reviewEvidence: [],
      },
      inputHash,
      provider: provider.name,
      stage,
      stageSpec,
    });
    await persistUnlessDry(opts, req, decision, stopPacketHash);
    return {
      ok: false,
      decision,
      text: decision.reason,
      idempotentReplay: false,
      roadmapApplied: false,
      providerStatus: REVIEW_PROVIDER_NOT_CONFIGURED,
    };
  }

  const parsed = parseReviewProviderRaw(raw);
  const decision = validateReviewDecision({
    req,
    partial: parsed.ok
      ? {
          ...parsed.partial,
          requiredChecks: (raw.raw as { requiredChecks?: unknown } | undefined)
            ?.requiredChecks,
        }
      : {
          decision: "HUMAN_REVIEW_REQUIRED",
          stageAccepted: false,
          scoreChangesAccepted: false,
          mayAutoApproveNextStage: false,
          humanActionRequired: true,
          reason: parsed.reason,
          issues: parsed.issues,
          reviewEvidence: [],
        },
    inputHash,
    provider: provider.name,
    model: raw.model,
    stage,
    stageSpec,
  });

  await persistUnlessDry(opts, req, decision, stopPacketHash);

  let roadmapApplied = false;
  if (!opts.dryRun) {
    const applied = await applyReviewDecision({ roadmap, decision });
    roadmapApplied = applied.applied;
  }

  return {
    ok: decision.decision === "APPROVE",
    decision,
    text: `${decision.decision}: ${decision.reason}`,
    idempotentReplay: false,
    roadmapApplied,
    providerStatus: raw.status || (raw.ok ? "OK" : "ERROR"),
  };
}

async function persistUnlessDry(
  opts: RunAutoReviewOpts,
  req: ReviewRequest,
  decision: ReviewDecision,
  stopPacketHash?: string | null,
): Promise<void> {
  if (opts.dryRun) return;
  await saveReviewRecord({
    req,
    decision,
    inputHash: decision.inputHash,
    stopPacketHash,
  });
}

function failClosedDecision(opts: {
  reviewId: string;
  stageId: string;
  reason: string;
  provider: string;
  inputHash: string;
}): ReviewDecision {
  return {
    reviewId: opts.reviewId,
    stageId: opts.stageId,
    decision: "HUMAN_REVIEW_REQUIRED",
    stageAccepted: false,
    scoreChangesAccepted: false,
    issues: [
      {
        code: "FAIL_CLOSED",
        severity: "blocker",
        message: opts.reason,
      },
    ],
    nextStageRecommendation: null,
    mayAutoApproveNextStage: false,
    humanActionRequired: true,
    reason: opts.reason,
    reviewEvidence: [],
    provider: opts.provider,
    timestamp: new Date().toISOString(),
    policyVersion: REVIEW_POLICY_VERSION,
    inputHash: opts.inputHash,
  };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error(`Review provider timeout after ${ms}ms`)),
      ms,
    );
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
