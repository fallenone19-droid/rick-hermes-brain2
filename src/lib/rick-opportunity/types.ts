/** Phase 9 — Passive-Income Discovery / Opportunity Engine types */

export type OppStage =
  | "scan"
  | "collect"
  | "score"
  | "rank"
  | "challenge"
  | "experiment"
  | "dashboard"
  | "track";

export type OppLane =
  | "books"
  | "video"
  | "etsy"
  | "apps"
  | "websites"
  | "ai_services"
  | "other";

export type OppCandidate = {
  id: string;
  title: string;
  lane: OppLane;
  thesis: string;
  whyNotRandomList: string;
};

export type OppEvidence = {
  id: string;
  claim: string;
  source: string;
  credibility: "high" | "medium" | "low";
};

/**
 * Legacy Phase 9 score bag — always HEURISTIC / fixture unless migrated.
 * Prefer CandidateOpportunityAssessment for evidence-backed analysis.
 */
export type OppScores = {
  demand: number;
  competition: number;
  costToStart: number;
  repeatability: number;
  ipUpside: number;
  merchOrSpinoff: number;
  longTermScore: number;
  confidence: "low" | "medium" | "high";
  notes: string[];
  /** Eyes Integration — never omit for user-visible scores. */
  basis?: OpportunityScoreBasis;
  /** Explicit label for user-facing copy. */
  basisLabel?: string;
};

export type RankedOpp = {
  candidateId: string;
  rank: number;
  longTermScore: number;
  oneLiner: string;
  /** Eyes Integration — research readiness group for sort policy. */
  researchStatus?: OpportunityResearchStatus;
  /** Ranking band: research-ready first, idea-only last. */
  rankingBand?: OpportunityRankingBand;
  scoreBasis?: OpportunityScoreBasis;
};

export type OppChallenge = {
  risks: string[];
  alternatives: string[];
  killCriteria: string[];
};

export type OppExperiment = {
  hypothesis: string;
  steps: string[];
  measure: string[];
  stopRules: string[];
  requiresMichaelL3: true;
};

export type OppDashboard = {
  topIds: string[];
  watchIds: string[];
  killedIds: string[];
  summary: string;
};

export type OppTrackPlan = {
  cadence: string;
  metrics: string[];
  nextReview: string;
};

/* ─── Eyes Opportunity Integration Stage 1 ─── */

export type OpportunityResearchStatus =
  | "IDEA_ONLY"
  | "RESEARCH_PLANNED"
  | "RESEARCHING"
  | "RESEARCHED_WITH_GAPS"
  | "RESEARCH_READY"
  | "VALIDATION_REQUIRED"
  | "VALIDATING"
  | "VALIDATED"
  | "REJECTED";

export type OpportunityScoreBasis =
  | "HEURISTIC"
  | "RESEARCH_EVIDENCE"
  | "EXPERIMENT_DATA";

export type OpportunityRankingBand =
  | "RESEARCH_READY"
  | "RESEARCH_WITH_WARNINGS"
  | "NEEDS_MORE_RESEARCH"
  | "IDEA_ONLY";

export type OpportunityDimension =
  | "DEMAND"
  | "COMPETITION"
  | "CUSTOMER_PAIN"
  | "WILLINGNESS_TO_PAY"
  | "PRICING"
  | "STARTUP_COST"
  | "OPERATING_COMPLEXITY"
  | "AUTOMATION_POTENTIAL"
  | "RECURRING_REVENUE"
  | "PLATFORM_DEPENDENCY"
  | "ACQUISITION_DIFFICULTY"
  | "MARGIN_POTENTIAL"
  | "SCALABILITY"
  | "DURABILITY"
  | "POLICY_RISK"
  | "AI_ADVANTAGE";

export type OpportunityDimensionStatus =
  | "SUPPORTED"
  | "LIMITED"
  | "UNKNOWN";

export type OpportunityDimensionLevel =
  | "HIGH"
  | "MEDIUM"
  | "LOW"
  | "UNKNOWN";

export type PassiveIncomeRealism = "PASSIVE" | "SEMI_PASSIVE" | "ACTIVE" | "UNKNOWN";

export type OpportunityScore = {
  value: number;
  basis: OpportunityScoreBasis;
  evidenceIds: string[];
  explanation: string;
};

export type OpportunityDimensionAssessment = {
  dimension: OpportunityDimension;
  status: OpportunityDimensionStatus;
  level: OpportunityDimensionLevel;
  /** Numeric only when basis + evidence justify it — never invent unsupported demand. */
  score?: OpportunityScore;
  evidenceIds: string[];
  claimIds: string[];
  synthesisIds: string[];
  basis: OpportunityScoreBasis;
  explanation: string;
  warnings: string[];
};

export type OpportunityResearchLink = {
  opportunityId: string;
  candidateId?: string;
  researchRunId: string;
  /** Stage 13 readiness — not truth. */
  verificationStatus?: string;
  linkedAt: string;
  historicalResearchRunIds?: string[];
};

export type OpportunityValidationBrief = {
  hypothesis: string;
  keyAssumptions: string[];
  cheapestTest: string;
  successMetric: string;
  failureMetric: string;
  killCriteria: string[];
  timeBudget: string;
  moneyBudget: string;
  doNotBuildFullProductYet: true;
};

export type CandidateOpportunityAssessment = {
  candidateId: string;
  title: string;
  researchStatus: OpportunityResearchStatus;
  researchRunId?: string;
  verificationStatus?: string;
  dimensions: OpportunityDimensionAssessment[];
  strengths: string[];
  weaknesses: string[];
  risks: string[];
  unknowns: string[];
  criticalGaps: string[];
  mandatoryWarnings: string[];
  attractiveness?: OpportunityScore;
  passiveIncomeRealism?: PassiveIncomeRealism;
  validation?: OpportunityValidationBrief;
  /** User goals — never treated as forecasts. */
  revenueGoal?: string;
  budgetConstraint?: string;
  assessedAt: string;
};

export type OpportunityUserConstraints = {
  revenueGoal?: string;
  budgetLimitUsd?: number;
  notes?: string[];
};

/** Control Center manual intake metadata — data creation only; never execution authority. */
export type OpportunityIntakeMeta = {
  mode: "manual_form";
  title?: string;
  source?: string;
  notes?: string;
  priority?: "low" | "normal" | "high";
  category?: string;
  submittedAt: string;
  submittedBy: "michael";
};

export type OpportunityProject = {
  id: string;
  stage: OppStage;
  seedQuestion: string;
  lane?: string;
  candidates?: OppCandidate[];
  evidence?: OppEvidence[];
  scoresByCandidate?: Record<string, OppScores>;
  ranked?: RankedOpp[];
  challenge?: OppChallenge;
  experiment?: OppExperiment;
  dashboard?: OppDashboard;
  track?: OppTrackPlan;
  /** Eyes Integration — thin ResearchRun links (no duplicated research state). */
  researchLinks?: OpportunityResearchLink[];
  /** Per-candidate Eyes assessments. */
  assessmentsByCandidate?: Record<string, CandidateOpportunityAssessment>;
  /** Overall research status for the project (latest evaluation). */
  researchStatus?: OpportunityResearchStatus;
  userConstraints?: OpportunityUserConstraints;
  /** Optional CC intake blob — preserved across canonical rewrites. */
  intake?: OpportunityIntakeMeta;
  createdAt: string;
  updatedAt: string;
};
