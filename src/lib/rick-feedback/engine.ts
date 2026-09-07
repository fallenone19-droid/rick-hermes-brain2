/**
 * Feedback processing engine — idempotent expected-vs-actual learning.
 */
import { compareExpectationToOutcome } from "./compare";
import {
  decideConfidenceChange,
  decideFeedbackAction,
  killCriterionMet,
} from "./confidence";
import {
  appendConfidenceChange,
  appendDecision,
  appendLesson,
  createExpectation,
  getExpectation,
  getProfile,
  listEvaluations,
  listOutcomes,
  markExpectationEvaluated,
  newFeedbackId,
  recordOutcome,
  saveEvaluation,
  saveProfile,
} from "./persistence";
import { emitFeedbackEvent, raiseFeedbackAttention } from "./events";
import { queueBoundedResearchRefresh } from "./refresh";
import type {
  ConfidenceBand,
  FeedbackAction,
  OpportunityFeedbackProfile,
  ProcessFeedbackResult,
  RickExpectation,
  RickOutcome,
} from "./types";
import {
  getOpportunityMemory,
  listOpportunityMemory,
  upsertOpportunityMemory,
} from "@/lib/rick-scout/memory";

async function findMemoryForOpportunity(opportunityId: string) {
  const byId = await getOpportunityMemory(opportunityId);
  if (byId) return byId;
  const all = await listOpportunityMemory();
  return (
    all.find(
      (m) =>
        m.identity === opportunityId ||
        m.aliases.includes(opportunityId) ||
        m.normalizedKey === opportunityId.toLowerCase().replace(/\s+/g, " "),
    ) ?? null
  );
}

export async function captureExpectationFromValidation(opts: {
  opportunityId: string;
  opportunityTitle?: string;
  metricName: string;
  successThreshold?: number;
  expectedRange?: { min?: number; max?: number };
  expectedValue?: number;
  qualitativeExpectation?: string;
  unit?: string;
  failureThreshold?: string | number;
  killCriteria?: string[];
  confidence?: ConfidenceBand;
  evidenceRefs?: string[];
  rationale?: string;
  whatWouldChangeMind?: string;
  dueAt?: string;
  createdBy?: string;
}): Promise<RickExpectation> {
  const threshold =
    opts.successThreshold ??
    opts.expectedValue ??
    opts.expectedRange?.min;
  const exp = await createExpectation({
    opportunityId: opts.opportunityId,
    createdBy: opts.createdBy ?? "rick",
    metricName: opts.metricName,
    expectedValue: opts.expectedValue ?? opts.successThreshold,
    expectedRange: opts.expectedRange,
    qualitativeExpectation: opts.qualitativeExpectation,
    successThreshold: threshold,
    failureThreshold: opts.failureThreshold ?? "Below success threshold",
    unit: opts.unit,
    evidenceRefs: opts.evidenceRefs ?? [],
    confidence: opts.confidence ?? "MEDIUM",
    rationale: opts.rationale,
    whatWouldChangeMind: opts.whatWouldChangeMind,
    killCriteria: opts.killCriteria ?? [],
    dueAt: opts.dueAt,
  });
  const expectLabel =
    opts.expectedRange != null
      ? `${opts.expectedRange.min ?? "?"}–${opts.expectedRange.max ?? "?"}`
      : opts.qualitativeExpectation
        ? opts.qualitativeExpectation
        : `>= ${threshold}`;
  await emitFeedbackEvent({
    kind: "EXPECTATION_CREATED",
    message: `Expectation created: ${opts.metricName} ${expectLabel}`,
    opportunityId: opts.opportunityId,
    expectationId: exp.id,
    significance: "notable",
  });
  const profile = await ensureProfile(opts.opportunityId, opts.opportunityTitle);
  profile.expectationIds.push(exp.id);
  profile.killCriteria = [
    ...new Set([...profile.killCriteria, ...(opts.killCriteria ?? [])]),
  ];
  await saveProfile(profile);
  return exp;
}

async function ensureProfile(
  opportunityId: string,
  title?: string,
): Promise<OpportunityFeedbackProfile> {
  const existing = await getProfile(opportunityId);
  if (existing) return existing;
  return {
    opportunityId,
    opportunityTitle: title,
    expectationIds: [],
    outcomeIds: [],
    evaluationIds: [],
    confidenceHistory: [],
    statusHistory: [],
    validationStatus: "UNVALIDATED",
    currentConfidence: "UNKNOWN",
    lessons: [],
    killCriteria: [],
    revisitCriteria: [
      "Trend reversal with independent evidence",
      "New enabling technology",
      "Competition decreases",
      "Platform policy change",
      "New unmet customer pain",
    ],
    latestAction: "NONE",
    updatedAt: new Date().toISOString(),
  };
}

export async function ingestOutcome(opts: {
  expectationId?: string;
  opportunityId?: string;
  metricName?: string;
  actualValue?: number;
  actualUnit?: string;
  qualitativeResult?: string;
  source: RickOutcome["source"];
  sourceRefs?: string[];
  sampleSize?: number;
  visitors?: number;
  conversions?: number;
  revenue?: number;
  cost?: number;
  limitations?: string[];
  failureClass?: RickOutcome["failureClass"];
  timeWindow?: string;
  idempotencyKey?: string;
  observedAt?: string;
}): Promise<{ outcome: RickOutcome; duplicate: boolean }> {
  const { outcome, duplicate } = await recordOutcome({
    expectationId: opts.expectationId,
    opportunityId: opts.opportunityId,
    metricName: opts.metricName,
    actualValue: opts.actualValue,
    actualUnit: opts.actualUnit,
    qualitativeResult: opts.qualitativeResult,
    source: opts.source,
    sourceRefs: opts.sourceRefs ?? [],
    sampleSize: opts.sampleSize,
    visitors: opts.visitors,
    conversions: opts.conversions,
    revenue: opts.revenue,
    cost: opts.cost,
    limitations: opts.limitations ?? [],
    failureClass: opts.failureClass,
    timeWindow: opts.timeWindow,
    idempotencyKey: opts.idempotencyKey,
    observedAt: opts.observedAt,
  });
  if (!duplicate) {
    await emitFeedbackEvent({
      kind: "OUTCOME_RECORDED",
      message: `Outcome recorded (${opts.source}): ${opts.metricName ?? "result"}=${opts.actualValue ?? opts.qualitativeResult ?? "?"}`,
      opportunityId: opts.opportunityId,
      expectationId: opts.expectationId,
      outcomeId: outcome.id,
      significance: "notable",
    });
    if (opts.opportunityId) {
      const profile = await ensureProfile(opts.opportunityId);
      if (!profile.outcomeIds.includes(outcome.id)) {
        profile.outcomeIds.push(outcome.id);
        await saveProfile(profile);
      }
    }
  }
  return { outcome, duplicate };
}

export async function processFeedback(opts: {
  expectationId: string;
  outcomeId: string;
  opportunityTitle?: string;
  trendDirection?: string;
  revisitSignal?: boolean;
  skipResearchRefresh?: boolean;
}): Promise<ProcessFeedbackResult> {
  const expectation = await getExpectation(opts.expectationId);
  if (!expectation) throw new Error(`Expectation not found: ${opts.expectationId}`);
  const outcomes = await listOutcomes({ expectationId: opts.expectationId });
  const outcome = outcomes.find((o) => o.id === opts.outcomeId);
  if (!outcome) throw new Error(`Outcome not found: ${opts.outcomeId}`);

  // Anti-hindsight: expectation createdAt must predate outcome
  if (Date.parse(expectation.createdAt) > Date.parse(outcome.observedAt)) {
    throw new Error(
      "ANTI_HINDSIGHT: expectation timestamp must predate outcome",
    );
  }

  const idempotencyKey = `eval:${expectation.id}:${outcome.id}`;
  const compare = compareExpectationToOutcome(expectation, outcome);
  const evaluation = {
    id: newFeedbackId("eval"),
    expectationId: expectation.id,
    outcomeIds: [outcome.id],
    evaluatedAt: new Date().toISOString(),
    result: compare.result,
    validationQuality: compare.validationQuality,
    flags: compare.flags,
    reason: compare.reason,
    failureClass: compare.failureClass,
    evidenceClass:
      outcome.source === "MANUAL_INPUT" || outcome.source === "LIVE_PLATFORM_DATA"
        ? ("EXPERIMENT_VALIDATED" as const)
        : outcome.source === "RESEARCH_EVIDENCE"
          ? ("RESEARCH_EVIDENCE" as const)
          : ("OBSERVED_OUTCOME" as const),
    idempotencyKey,
  };

  const { record, duplicate } = await saveEvaluation(evaluation);
  if (duplicate) {
    const profile = await ensureProfile(
      expectation.opportunityId ?? "unknown",
      opts.opportunityTitle,
    );
    return {
      evaluation: record,
      action: profile.latestAction,
      researchRefreshQueued: false,
      trendRefreshQueued: false,
      events: [],
      attentionIds: [],
      profile,
      text: `Idempotent skip — already evaluated ${idempotencyKey}`,
    };
  }

  await markExpectationEvaluated(expectation.id);

  const opportunityId = expectation.opportunityId ?? "unknown";
  const profile = await ensureProfile(opportunityId, opts.opportunityTitle);
  profile.evaluationIds.push(record.id);
  if (!profile.outcomeIds.includes(outcome.id)) profile.outcomeIds.push(outcome.id);

  const priorMisses = (await listEvaluations()).filter(
    (e) =>
      e.expectationId !== expectation.id &&
      profile.expectationIds.includes(e.expectationId) &&
      e.result === "MISSED",
  ).length;

  const killTriggered = killCriterionMet(expectation, compare.result, {
    force:
      compare.result === "MISSED" &&
      Boolean(expectation.killCriteria?.length) &&
      compare.validationQuality !== "INCONCLUSIVE",
  });

  const conf = decideConfidenceChange({
    current: profile.currentConfidence,
    result: compare.result,
    quality: compare.validationQuality,
    priorMisses,
  });

  let confidenceChange;
  if (conf.change !== "NO_CHANGE" || conf.next !== profile.currentConfidence) {
    confidenceChange = {
      id: newFeedbackId("conf"),
      opportunityId,
      expectationId: expectation.id,
      evaluationId: record.id,
      at: new Date().toISOString(),
      oldConfidence: profile.currentConfidence,
      newConfidence: conf.next,
      change: conf.change,
      reason: conf.reason,
      outcomeIds: [outcome.id],
      evidenceIds: expectation.evidenceRefs,
    };
    await appendConfidenceChange(confidenceChange);
    profile.confidenceHistory.push(confidenceChange);
    profile.currentConfidence = conf.next;
  }

  let action = decideFeedbackAction({
    result: compare.result,
    expectation,
    quality: compare.validationQuality,
    killTriggered,
    revisitSignal: opts.revisitSignal,
    priorMisses,
  });

  // Trend disagreement: preserve both — may recommend trend refresh, not force reconcile
  if (
    opts.trendDirection === "RISING" &&
    (compare.result === "MISSED" || compare.validationQuality === "WEAK")
  ) {
    profile.trendDirection = opts.trendDirection;
    profile.validationResultSummary = `Trend ${opts.trendDirection} vs validation ${compare.result} — both preserved`;
    if (action === "NONE") action = "TREND_REFRESH_RECOMMENDED";
  }

  // Validation status
  if (compare.result === "EXCEEDED" || compare.result === "MET") {
    profile.validationStatus =
      compare.validationQuality === "STRONG" ? "VALIDATED" : "PARTIALLY_VALIDATED";
  } else if (compare.result === "MISSED") {
    profile.validationStatus = "FAILED_VALIDATION";
  } else if (compare.result === "INCONCLUSIVE") {
    profile.validationStatus = "INCONCLUSIVE";
  } else if (compare.result === "PENDING") {
    profile.validationStatus = "VALIDATING";
  }

  const events = [];
  const eventKind =
    compare.result === "EXCEEDED"
      ? "EXPECTATION_EXCEEDED"
      : compare.result === "MET"
        ? "EXPECTATION_MET"
        : compare.result === "MISSED"
          ? "EXPECTATION_MISSED"
          : compare.result === "INCONCLUSIVE"
            ? "OUTCOME_INCONCLUSIVE"
            : compare.result === "MIXED_RESULTS"
              ? "MIXED_RESULTS"
              : "OUTCOME_RECORDED";
  events.push(
    await emitFeedbackEvent({
      kind: eventKind as never,
      message: `${compare.result}: ${compare.reason}`,
      opportunityId,
      expectationId: expectation.id,
      outcomeId: outcome.id,
      significance:
        compare.result === "MISSED" || compare.result === "EXCEEDED"
          ? "important"
          : "notable",
    }),
  );

  if (confidenceChange) {
    events.push(
      await emitFeedbackEvent({
        kind: "CONFIDENCE_CHANGED",
        message: `Confidence ${confidenceChange.oldConfidence} → ${confidenceChange.newConfidence} (${confidenceChange.change})`,
        opportunityId,
        expectationId: expectation.id,
        significance: "important",
      }),
    );
  }

  const attentionIds: string[] = [];
  if (action === "KILL_RECOMMENDED") {
    events.push(
      await emitFeedbackEvent({
        kind: "KILL_RECOMMENDED",
        message: `Kill recommended for ${opportunityId}`,
        opportunityId,
        significance: "important",
      }),
    );
    attentionIds.push(
      await raiseFeedbackAttention({
        kind: "KILL_RECOMMENDED",
        title: `Kill recommended: ${opts.opportunityTitle ?? opportunityId}`,
        detail: compare.reason,
        opportunityId,
      }),
    );
    // Update scout memory if present — recommend only, no external shutdown
    const mem = await findMemoryForOpportunity(opportunityId);
    if (mem) {
      await upsertOpportunityMemory({
        existingId: mem.id,
        identity: mem.identity,
        category: mem.category,
        status: "KILLED",
        rejectionReason: compare.reason,
        killCriteria: expectation.killCriteria,
      });
    }
  } else if (action === "PROMOTION_RECOMMENDED") {
    events.push(
      await emitFeedbackEvent({
        kind: "OPPORTUNITY_PROMOTED",
        message: `Promotion recommended for ${opportunityId}`,
        opportunityId,
        significance: "important",
      }),
    );
  } else if (action === "DEMOTION_RECOMMENDED") {
    events.push(
      await emitFeedbackEvent({
        kind: "OPPORTUNITY_DEMOTED",
        message: `Demotion recommended for ${opportunityId}`,
        opportunityId,
        significance: "important",
      }),
    );
    attentionIds.push(
      await raiseFeedbackAttention({
        kind: "VALIDATION_FAILED",
        title: `Validation miss: ${opts.opportunityTitle ?? opportunityId}`,
        detail: compare.reason,
        opportunityId,
      }),
    );
  } else if (action === "REVISIT_RECOMMENDED") {
    events.push(
      await emitFeedbackEvent({
        kind: "REVISIT_RECOMMENDED",
        message: `Revisit recommended for ${opportunityId}`,
        opportunityId,
        significance: "important",
      }),
    );
  } else if (action === "AWAITING_DATA") {
    attentionIds.push(
      await raiseFeedbackAttention({
        kind: "MANUAL_DATA_REQUIRED",
        title: `Data needed: ${opts.opportunityTitle ?? opportunityId}`,
        detail: "Expectation due/pending without outcome data",
        opportunityId,
      }),
    );
  } else if (compare.result === "INCONCLUSIVE") {
    attentionIds.push(
      await raiseFeedbackAttention({
        kind: "OUTCOME_INCONCLUSIVE",
        title: `Inconclusive: ${opts.opportunityTitle ?? opportunityId}`,
        detail: compare.reason,
        opportunityId,
      }),
    );
  }

  let researchRefreshQueued = false;
  let trendRefreshQueued = false;
  if (
    !opts.skipResearchRefresh &&
    (action === "RESEARCH_REFRESH_RECOMMENDED" ||
      action === "TREND_REFRESH_RECOMMENDED" ||
      (compare.result === "MISSED" && compare.validationQuality !== "INCONCLUSIVE"))
  ) {
    const refresh = await queueBoundedResearchRefresh({
      opportunityId,
      reason: compare.reason,
      kind: action === "TREND_REFRESH_RECOMMENDED" ? "TREND" : "RESEARCH",
    });
    researchRefreshQueued = refresh.queued && refresh.kind === "RESEARCH";
    trendRefreshQueued = refresh.queued && refresh.kind === "TREND";
    if (refresh.queued) {
      events.push(
        await emitFeedbackEvent({
          kind:
            refresh.kind === "TREND"
              ? "TREND_REFRESH_TRIGGERED"
              : "RESEARCH_REFRESH_TRIGGERED",
          message: refresh.message,
          opportunityId,
          significance: "notable",
        }),
      );
    }
  }

  const decision = {
    id: newFeedbackId("dec"),
    at: new Date().toISOString(),
    opportunityId,
    oldState: profile.validationStatus,
    newState: `${profile.validationStatus}:${action}`,
    trigger: compare.result,
    action,
    outcomeIds: [outcome.id],
    evidenceIds: expectation.evidenceRefs,
    evaluationIds: [record.id],
    reason: compare.reason,
  };
  await appendDecision(decision);
  profile.statusHistory.push(decision);
  profile.latestAction = action;
  profile.updatedAt = new Date().toISOString();

  let lesson;
  if (
    compare.result === "MET" ||
    compare.result === "MISSED" ||
    compare.result === "EXCEEDED"
  ) {
    lesson = {
      id: newFeedbackId("lesson"),
      at: new Date().toISOString(),
      opportunityId,
      text: compare.reason,
      scope: "OPPORTUNITY_SPECIFIC" as const,
      strength:
        compare.validationQuality === "STRONG"
          ? ("STRONG_LEARNING" as const)
          : compare.validationQuality === "MODERATE"
            ? ("MODERATE_LEARNING" as const)
            : ("WEAK_LEARNING" as const),
      outcomeIds: [outcome.id],
      evidenceIds: expectation.evidenceRefs,
    };
    await appendLesson(lesson);
    profile.lessons.push(lesson.text);
    events.push(
      await emitFeedbackEvent({
        kind: "LESSON_RECORDED",
        message: lesson.text,
        opportunityId,
        significance: "routine",
      }),
    );
  }

  await saveProfile(profile);

  const text = [
    `## Feedback: ${opts.opportunityTitle ?? opportunityId}`,
    `Expectation: ${expectation.metricName ?? "?"} (created ${expectation.createdAt})`,
    `Outcome: ${outcome.actualValue ?? outcome.qualitativeResult ?? "?"} [${outcome.source}]`,
    `Result: ${compare.result} · Quality: ${compare.validationQuality}`,
    `Flags: ${compare.flags.join(", ") || "none"}`,
    `Confidence: ${confidenceChange ? `${confidenceChange.oldConfidence} → ${confidenceChange.newConfidence}` : profile.currentConfidence}`,
    `Action: ${action}`,
    `Validation status: ${profile.validationStatus}`,
    profile.validationResultSummary
      ? `Note: ${profile.validationResultSummary}`
      : "",
    `REAL MONEY ACTIONS: DISABLED`,
    `AUTONOMOUS PUBLISHING: DISABLED`,
    `Kill/shutdown of live systems: NOT executed (recommend only)`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    evaluation: record,
    confidenceChange,
    decision,
    action,
    lesson,
    researchRefreshQueued,
    trendRefreshQueued,
    events,
    attentionIds,
    profile,
    text,
  };
}

export function formatStrategyFeedbackBrief(
  profile: OpportunityFeedbackProfile,
): string {
  const latestConf = profile.confidenceHistory.at(-1);
  const latestDec = profile.statusHistory.at(-1);
  return [
    "## Business strategy — feedback brief",
    `Opportunity: ${profile.opportunityTitle ?? profile.opportunityId}`,
    `Current confidence: ${profile.currentConfidence}`,
    `Validation status: ${profile.validationStatus}`,
    `Latest action: ${profile.latestAction}`,
    latestConf
      ? `Confidence change: ${latestConf.oldConfidence} → ${latestConf.newConfidence} (${latestConf.reason})`
      : "Confidence change: none yet",
    latestDec ? `Decision: ${latestDec.reason}` : "Decision: none yet",
    `Lessons:`,
    ...(profile.lessons.length
      ? profile.lessons.map((l) => `- ${l}`)
      : ["- (none)"]),
    `Kill criteria: ${profile.killCriteria.join("; ") || "none"}`,
    `Revisit criteria: ${profile.revisitCriteria.join("; ") || "none"}`,
    profile.trendDirection
      ? `Trend vs validation: trend=${profile.trendDirection}; ${profile.validationResultSummary ?? ""}`
      : "",
    "VALIDATED ≠ GUARANTEED future revenue",
    "REAL MONEY ACTIONS: DISABLED · AUTONOMOUS PUBLISHING: DISABLED",
  ]
    .filter(Boolean)
    .join("\n");
}
