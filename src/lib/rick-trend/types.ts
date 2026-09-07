/**
 * Rick Trend Intelligence Stage 1 — canonical contracts.
 * Trend ≠ search result count. No fabricated percentages.
 */
export type TrendTimeWindow =
  | "LAST_7_DAYS"
  | "LAST_30_DAYS"
  | "LAST_90_DAYS"
  | "LAST_12_MONTHS"
  | "YEAR_OVER_YEAR"
  | "CUSTOM";

export type TrendBucketGranularity = "day" | "week" | "month" | "quarter" | "year";

export type TrendSignalPolarity = "POSITIVE" | "NEGATIVE" | "NEUTRAL" | "UNKNOWN";
export type TrendSignalStrength = "STRONG" | "MODERATE" | "WEAK" | "UNKNOWN";

export type TrendSignalFamily =
  | "MEDIA_ACTIVITY"
  | "PRODUCT_LAUNCH_ACTIVITY"
  | "CUSTOMER_PAIN"
  | "PRICING_ACTIVITY"
  | "COMPETITOR_ACTIVITY"
  | "JOB_DEMAND"
  | "COMMUNITY_DISCUSSION"
  | "SEARCH_INTEREST_PROXY"
  | "MARKETPLACE_ACTIVITY_PROXY"
  | "POLICY_CHANGE"
  | "FUNDING_ACTIVITY"
  | "TECH_ADOPTION";

export type TrendDirection =
  | "RISING"
  | "FALLING"
  | "STABLE"
  | "VOLATILE"
  | "SEASONAL"
  | "EMERGING"
  | "MATURE"
  | "INSUFFICIENT_EVIDENCE";

export type TrendMomentum =
  | "ACCELERATING"
  | "STEADY"
  | "DECELERATING"
  | "REVERSING"
  | "UNKNOWN";

export type TrendDurability =
  | "TRANSIENT"
  | "EARLY"
  | "SUSTAINED"
  | "MATURE"
  | "DECLINING"
  | "UNKNOWN";

export type TrendConfidenceBand = "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export type TrendEvidenceBasis =
  | "QUANTITATIVE"
  | "QUALITATIVE"
  | "MIXED";

export type TrendAnalysisKind = "SNAPSHOT" | "TREND";

export type TrendReadiness =
  | "TREND_READY"
  | "TREND_READY_WITH_WARNINGS"
  | "TREND_INSUFFICIENT";

export type TrendObservationDataKind =
  | "LIVE"
  | "HISTORICAL"
  | "REPORTED_CLAIM"
  | "INFERENCE"
  | "UNKNOWN";

export type TrendMetricBasis = "REPORTED" | "DERIVED" | "QUALITATIVE";

export type TrendObservation = {
  id: string;
  topic: string;
  observedAt: string;
  /** When the underlying event occurred, if known. Never equals retrieval alone. */
  eventDate?: string;
  /** Source publication date if known. Distinct from observedAt/retrievedAt. */
  publishedAt?: string;
  /** Retrieval timestamp from evidence — NOT an event date. */
  retrievedAt?: string;
  sourceId: string;
  evidenceId: string;
  claimId?: string;
  url?: string;
  signalFamily: TrendSignalFamily;
  signal: TrendSignalPolarity;
  strength: TrendSignalStrength;
  dataKind: TrendObservationDataKind;
  metric?: {
    name: string;
    value?: number;
    unit?: string;
    basis: TrendMetricBasis;
  };
  /** What was observed (short). */
  observation: string;
  /** Why it matters / does not prove. */
  interpretation: string;
  doesNotProve: string;
  independenceKey: string;
  timeBucket?: string;
  metadata?: Record<string, unknown>;
};

export type TrendChannelSummary = {
  family: TrendSignalFamily;
  direction: TrendDirection;
  basis: TrendEvidenceBasis;
  observationIds: string[];
  note: string;
};

export type TrendVelocity = {
  metricName: string;
  unit: string;
  fromValue: number;
  toValue: number;
  fromAt: string;
  toAt: string;
  /** Absolute change (to - from). */
  delta: number;
  /** Relative change when from ≠ 0; otherwise undefined — never invent %. */
  relativeChange?: number;
  basis: "COMPARABLE_NUMERIC";
  warnings: string[];
};

export type TrendPeriod = {
  window: TrendTimeWindow;
  from: string;
  to: string;
  label: string;
};

export type TrendProfile = {
  id: string;
  topicId: string;
  topicName: string;
  analysisKind: TrendAnalysisKind;
  direction: TrendDirection;
  momentum: TrendMomentum;
  durability: TrendDurability;
  confidence: TrendConfidenceBand;
  readiness: TrendReadiness;
  evidenceBasis: TrendEvidenceBasis;
  period: TrendPeriod;
  competitionDensity: "LOW" | "MODERATE" | "HIGH" | "UNKNOWN";
  channels: TrendChannelSummary[];
  observations: TrendObservation[];
  supportingEvidenceIds: string[];
  conflictingEvidenceIds: string[];
  claimIds: string[];
  researchRunIds: string[];
  velocities: TrendVelocity[];
  limitations: string[];
  unknowns: string[];
  whatWouldInvalidate: string[];
  createdAt: string;
  updatedAt: string;
  mode: "live" | "fixture" | "mixed";
  warnings: string[];
};

export type TrendRunComparison = {
  olderProfileId: string;
  newerProfileId: string;
  directionChanged: boolean;
  previousDirection: TrendDirection;
  currentDirection: TrendDirection;
  momentumChanged: boolean;
  confidenceChanged: boolean;
  newEvidenceIds: string[];
  removedEvidenceIds: string[];
  notes: string[];
  likelyCause:
    | "MARKET_CHANGE"
    | "NEW_EVIDENCE"
    | "METHODOLOGY_CHANGE"
    | "SOURCE_MIX_CHANGE"
    | "UNKNOWN";
};

export type TrendOpportunityFit = {
  demandDirection: TrendDirection;
  competitionDirection: TrendDirection;
  painDirection: TrendDirection;
  pricingDirection: TrendDirection;
  adoptionDirection: TrendDirection;
  matrixLabel: string;
  caution: string;
  validationRequired: true;
};

export const TREND_SCHEMA_VERSION = 1;
