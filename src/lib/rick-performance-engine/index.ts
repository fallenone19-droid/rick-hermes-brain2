/**
 * Rick Performance Engine — Stage 1
 * OPTIMIZATION MAY REDUCE DUPLICATE WORK.
 * OPTIMIZATION MAY NOT REMOVE REQUIRED GATES.
 */
import { createHash } from "node:crypto";

export const PERFORMANCE_ENGINE_POLICY_VERSION = "performance-engine/stage1";

export type CacheKind = "TEST_EVIDENCE" | "OPENAI_REVIEW" | "CONTEXT" | "COMPUTE";

export type CacheEntry = {
  operationId: string;
  materialHash: string;
  kind: CacheKind;
  createdAt: string;
  reusable: boolean;
};

export type ReuseDecision = {
  reuse: boolean;
  reason: string;
  operationId: string;
  skippedWork: boolean;
};

export type ValidationPlan = {
  tier1: "TIER1_TARGETED" | null;
  tier2: "TIER2_STAGE";
  tier3: "TIER3_FULL_GATES" | null;
  commands: { tier1: string[]; tier2: string[]; tier3: string[] };
};

export type PerformanceMetrics = {
  cacheHits: number;
  cacheMisses: number;
  duplicatesAvoided: number;
  resumes: number;
  spawns: number;
  cursorCalls: number;
  openAiCalls: number;
  testsRun: number;
  testsReused: number;
  latencyMsSummary: { p50: number; p95: number; max: number };
};

function digest(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);
}

export function stableOperationId(parts: {
  stageId: string;
  kind: string;
  target: string;
}): string {
  return `op_${digest([parts.stageId, parts.kind, parts.target])}`;
}

export function decideEvidenceReuse(input: {
  operationId: string;
  cached: CacheEntry | null;
  currentMaterialHash: string;
  kind: CacheKind;
  requiredGate: boolean;
  temporalValid: boolean;
}): ReuseDecision {
  if (input.requiredGate && !input.cached) {
    return {
      reuse: false,
      reason: "required_gate_no_cached_evidence",
      operationId: input.operationId,
      skippedWork: false,
    };
  }
  if (!input.temporalValid) {
    return {
      reuse: false,
      reason: "stale_evidence_not_represented_as_current",
      operationId: input.operationId,
      skippedWork: false,
    };
  }
  if (!input.cached) {
    return {
      reuse: false,
      reason: "cache_miss",
      operationId: input.operationId,
      skippedWork: false,
    };
  }
  if (input.cached.materialHash !== input.currentMaterialHash) {
    return {
      reuse: false,
      reason: "material_state_changed_invalidate",
      operationId: input.operationId,
      skippedWork: false,
    };
  }
  if (input.kind === "OPENAI_REVIEW" && input.cached.kind !== "OPENAI_REVIEW") {
    return {
      reuse: false,
      reason: "openai_review_requires_exact_hash_review_evidence",
      operationId: input.operationId,
      skippedWork: false,
    };
  }
  return {
    reuse: true,
    reason: "unchanged_material_hash_reuse",
    operationId: input.operationId,
    skippedWork: true,
  };
}

export function planValidation(input: {
  stageId: string;
  changedPaths: string[];
  beforeMerge: boolean;
}): ValidationPlan {
  const smoke = `npm run smoke:${input.stageId}`;
  const audit = `npm run audit:${input.stageId}`;
  return {
    tier1: input.changedPaths.length > 0 ? "TIER1_TARGETED" : null,
    tier2: "TIER2_STAGE",
    tier3: input.beforeMerge ? "TIER3_FULL_GATES" : null,
    commands: {
      tier1: input.changedPaths.length > 0 ? [smoke] : [],
      tier2: [audit],
      tier3: input.beforeMerge
        ? ["npm run smoke:autonomy-enforcement", "npm run security:regression"]
        : [],
    },
  };
}

export function shouldResumeBeforeSpawn(input: {
  existingWorkerForStage: boolean;
}): { resume: boolean; reason: string } {
  if (input.existingWorkerForStage) {
    return { resume: true, reason: "resume_before_spawn" };
  }
  return { resume: false, reason: "no_existing_worker" };
}

export function boundConcurrency(input: {
  requested: number;
  max: number;
}): number {
  return Math.max(1, Math.min(input.requested, input.max));
}

export function dedupeWorkItems(ids: string[]): string[] {
  return [...new Set(ids)];
}

export function emptyMetrics(): PerformanceMetrics {
  return {
    cacheHits: 0,
    cacheMisses: 0,
    duplicatesAvoided: 0,
    resumes: 0,
    spawns: 0,
    cursorCalls: 0,
    openAiCalls: 0,
    testsRun: 0,
    testsReused: 0,
    latencyMsSummary: { p50: 0, p95: 0, max: 0 },
  };
}

export function recordReuse(
  metrics: PerformanceMetrics,
  decision: ReuseDecision,
): PerformanceMetrics {
  const next = { ...metrics, latencyMsSummary: { ...metrics.latencyMsSummary } };
  if (decision.reuse) {
    next.cacheHits += 1;
    next.duplicatesAvoided += 1;
    if (decision.skippedWork) next.testsReused += 1;
  } else {
    next.cacheMisses += 1;
  }
  return next;
}

/** Critical invariant: optimization never removes required gates. */
export function assertRequiredGatesPreserved(input: {
  requiredOpenAiReview: boolean;
  openAiReviewPresent: boolean;
  requiredSecurityTests: boolean;
  securityTestsPresent: boolean;
  hashBindingIntact: boolean;
  temporalValidityHonored: boolean;
  actionVerificationHonored: boolean;
}): { ok: boolean; reason: string } {
  if (input.requiredOpenAiReview && !input.openAiReviewPresent) {
    return { ok: false, reason: "cannot_skip_required_openai_review" };
  }
  if (input.requiredSecurityTests && !input.securityTestsPresent) {
    return { ok: false, reason: "cannot_skip_required_security_tests" };
  }
  if (!input.hashBindingIntact) {
    return { ok: false, reason: "cannot_weaken_hash_binding" };
  }
  if (!input.temporalValidityHonored) {
    return { ok: false, reason: "cannot_bypass_temporal_validity" };
  }
  if (!input.actionVerificationHonored) {
    return { ok: false, reason: "cannot_weaken_action_verification" };
  }
  return { ok: true, reason: "required_gates_preserved" };
}

export function controlCenterPerformanceStatus(metrics: PerformanceMetrics): {
  policy: string;
  motto: string;
  duplicatesAvoided: number;
  cacheHitRate: string;
  openAiCalls: number;
  cursorCalls: number;
} {
  const total = metrics.cacheHits + metrics.cacheMisses;
  const rate =
    total === 0 ? "n/a" : `${Math.round((metrics.cacheHits / total) * 100)}%`;
  return {
    policy: PERFORMANCE_ENGINE_POLICY_VERSION,
    motto: "OPTIMIZATION MAY NOT REMOVE REQUIRED GATES",
    duplicatesAvoided: metrics.duplicatesAvoided,
    cacheHitRate: rate,
    openAiCalls: metrics.openAiCalls,
    cursorCalls: metrics.cursorCalls,
  };
}
