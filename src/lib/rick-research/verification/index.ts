/**
 * Stage 13 — research completeness / verification gate public API.
 */
export {
  assessSubquestionCoverage,
  isSubquestionSufficientlyCovered,
  isSubquestionStronglyCovered,
  isPrimarySourceClass,
  isCommunitySourceClass,
} from "@/lib/rick-research/verification/coverage";
export {
  evaluateEvidenceRequirement,
  evaluateAllRequirements,
} from "@/lib/rick-research/verification/requirements";
export {
  verifyResearchRun,
  attachVerification,
  isVerificationStale,
  type VerifyResearchOpts,
} from "@/lib/rick-research/verification/gate";
export {
  canProduceResearchAnswer,
  decideAnswerGate,
  enforceAnswerGate,
  formatGatedResearchAnswer,
  type AnswerGateDecision,
} from "@/lib/rick-research/verification/answer-gate";
export {
  formatResearchVerification,
  formatVerificationMarkdownSection,
} from "@/lib/rick-research/verification/format";
