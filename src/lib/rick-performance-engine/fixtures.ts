import {
  assertRequiredGatesPreserved,
  boundConcurrency,
  decideEvidenceReuse,
  dedupeWorkItems,
  emptyMetrics,
  planValidation,
  recordReuse,
  shouldResumeBeforeSpawn,
  stableOperationId,
  controlCenterPerformanceStatus,
  type CacheEntry,
} from "./index";

export function performanceEngineRegressionFixtures() {
  const opId = stableOperationId({
    stageId: "rick-performance-engine-stage1",
    kind: "TEST_EVIDENCE",
    target: "smoke",
  });
  const cached: CacheEntry = {
    operationId: opId,
    materialHash: "abc123",
    kind: "TEST_EVIDENCE",
    createdAt: "2026-09-15T10:00:00.000Z",
    reusable: true,
  };
  const reuseOk = decideEvidenceReuse({
    operationId: opId,
    cached,
    currentMaterialHash: "abc123",
    kind: "TEST_EVIDENCE",
    requiredGate: false,
    temporalValid: true,
  });
  const reuseStale = decideEvidenceReuse({
    operationId: opId,
    cached,
    currentMaterialHash: "abc123",
    kind: "TEST_EVIDENCE",
    requiredGate: false,
    temporalValid: false,
  });
  const reuseInvalidated = decideEvidenceReuse({
    operationId: opId,
    cached,
    currentMaterialHash: "changed",
    kind: "TEST_EVIDENCE",
    requiredGate: false,
    temporalValid: true,
  });
  const requiredGateMiss = decideEvidenceReuse({
    operationId: opId,
    cached: null,
    currentMaterialHash: "abc123",
    kind: "OPENAI_REVIEW",
    requiredGate: true,
    temporalValid: true,
  });

  let metrics = emptyMetrics();
  metrics = recordReuse(metrics, reuseOk);
  metrics = recordReuse(metrics, reuseStale);

  return {
    opId,
    reuseOk,
    reuseStale,
    reuseInvalidated,
    requiredGateMiss,
    plan: planValidation({
      stageId: "rick-performance-engine-stage1",
      changedPaths: ["src/lib/rick-performance-engine/index.ts"],
      beforeMerge: true,
    }),
    resume: shouldResumeBeforeSpawn({ existingWorkerForStage: true }),
    concurrency: boundConcurrency({ requested: 8, max: 2 }),
    deduped: dedupeWorkItems(["a", "b", "a", "c"]),
    gatesOk: assertRequiredGatesPreserved({
      requiredOpenAiReview: true,
      openAiReviewPresent: true,
      requiredSecurityTests: true,
      securityTestsPresent: true,
      hashBindingIntact: true,
      temporalValidityHonored: true,
      actionVerificationHonored: true,
    }),
    gatesSkipBlocked: assertRequiredGatesPreserved({
      requiredOpenAiReview: true,
      openAiReviewPresent: false,
      requiredSecurityTests: true,
      securityTestsPresent: true,
      hashBindingIntact: true,
      temporalValidityHonored: true,
      actionVerificationHonored: true,
    }),
    metrics,
    cc: controlCenterPerformanceStatus(metrics),
  };
}
