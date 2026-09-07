/**
 * Rick Feedback Loops Stage 1 — public API.
 */
export * from "./types";
export {
  createExpectation,
  getExpectation,
  listExpectations,
  recordOutcome,
  getOutcome,
  listOutcomes,
  getProfile,
  saveProfile,
  listProfiles,
  listConfidenceChanges,
  listDecisions,
  listEvaluations,
  listLessons,
  __resetFeedbackStore,
  newFeedbackId,
} from "./persistence";
export { compareExpectationToOutcome } from "./compare";
export {
  decideConfidenceChange,
  decideFeedbackAction,
  killCriterionMet,
  bumpConfidence,
} from "./confidence";
export {
  captureExpectationFromValidation,
  ingestOutcome,
  processFeedback,
  formatStrategyFeedbackBrief,
} from "./engine";
export { emitFeedbackEvent, listFeedbackEvents } from "./events";
export { queueBoundedResearchRefresh } from "./refresh";
export {
  scoutFeedbackCaution,
  shouldBlockScoutPromotion,
  listFailedOpportunityIds,
} from "./scout-bridge";
export {
  listRecentOutcomes,
  listExpectationMisses,
  listConfidenceChangesRead,
  listKillRecommendations,
  listRevisitRecommendations,
  listFeedbackAttention,
  getOpportunityFeedbackHistory,
  getFeedbackDashboardSnapshot,
} from "./read-model";
export {
  projectFeedbackProfile,
  formatFeedbackNote,
  feedbackNoteRelPath,
} from "./obsidian";
export {
  MANUAL_OUTCOME_ADAPTER,
  FUTURE_PLATFORM_ADAPTER_IDS,
  resolveOutcomeAdapter,
  type OutcomeIngestAdapter,
} from "./adapters";
