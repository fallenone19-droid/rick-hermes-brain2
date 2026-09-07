/**
 * Analytics Engine Stage 1 — contracts.
 * Provenance mandatory. UNKNOWN ≠ 0. No native marketplace APIs.
 */
export type MetricEntityType =
  | "PROJECT"
  | "OPPORTUNITY"
  | "BUSINESS"
  | "CHANNEL"
  | "PRODUCT"
  | "CAMPAIGN"
  | "CONTENT"
  | "SOFTWARE"
  | "EXPERIMENT";

export type MetricSource =
  | "LIVE_PLATFORM_DATA"
  | "CONTROL_DECK_DATA"
  | "MANUAL_INPUT"
  | "CSV_IMPORT"
  | "SYSTEM_RESULT"
  | "RESEARCH_EVIDENCE"
  | "DERIVED"
  | "ESTIMATE"
  | "UNKNOWN";

export type MetricQuality =
  | "VERIFIED"
  | "REPORTED"
  | "DERIVED"
  | "ESTIMATED"
  | "UNKNOWN";

export type AggregationMethod =
  | "SUM"
  | "AVG"
  | "LAST_VALUE"
  | "MAX"
  | "MIN"
  | "DERIVED"
  | "COUNT";

export type MetricCategory =
  | "FINANCIAL"
  | "SALES"
  | "CREATOR"
  | "MERCH"
  | "SOFTWARE"
  | "ADS"
  | "CONTENT"
  | "GENERAL";

export type ObservationStatus = "ACTIVE" | "SUPERSEDED" | "CORRECTED";

export type QualityFlag =
  | "COMPLETE"
  | "PARTIAL"
  | "LOW_SAMPLE"
  | "STALE"
  | "ATTRIBUTION_MISSING"
  | "ESTIMATED_INPUT"
  | "MANUAL_INPUT"
  | "SOURCE_CONFLICT"
  | "UNKNOWN"
  | "CURRENCY_CONVERSION_REQUIRED"
  | "PERCENT_CHANGE_UNDEFINED"
  | "NEW_ACTIVITY"
  | "ATTRIBUTION_UNAVAILABLE";

export type TimeWindow =
  | "TODAY"
  | "YESTERDAY"
  | "LAST_7_DAYS"
  | "LAST_30_DAYS"
  | "THIS_MONTH"
  | "LAST_MONTH"
  | "QUARTER"
  | "YEAR_TO_DATE"
  | "CUSTOM";

export type MetricDefinition = {
  metricName: string;
  category: MetricCategory;
  unit: string;
  aggregationMethod: AggregationMethod;
  higherIsBetter: boolean;
  requiresAttribution?: boolean;
  derivedFrom?: string[];
  allowedSourceTypes: MetricSource[];
  allowNegative: boolean;
  description: string;
};

export type MetricDimensions = {
  platform?: string;
  channel?: string;
  product?: string;
  campaign?: string;
  content?: string;
  region?: string;
  device?: string;
  currency?: string;
};

export type MetricObservation = {
  id: string;
  metricName: string;
  entityType: MetricEntityType;
  entityId: string;
  /** null means UNKNOWN — never confuse with 0 */
  value: number | null;
  unit?: string;
  periodStart?: string;
  periodEnd?: string;
  observedAt: string;
  source: MetricSource;
  sourceRef?: string;
  quality: MetricQuality;
  limitations: string[];
  dimensions?: MetricDimensions;
  status: ObservationStatus;
  supersedesId?: string;
  idempotencyKey?: string;
  inputMetricIds?: string[];
  formulaVersion?: string;
  calculatedAt?: string;
  qualityFlags: QualityFlag[];
};

export type MetricValue = {
  metricName: string;
  value: number | null;
  unit?: string;
  quality: MetricQuality;
  source: MetricSource;
  qualityFlags: QualityFlag[];
  observationId?: string;
  note?: string;
};

export type AnalyticsSnapshot = {
  id: string;
  entityType: MetricEntityType;
  entityId: string;
  periodStart: string;
  periodEnd: string;
  metrics: MetricValue[];
  qualityFlags: QualityFlag[];
  generatedAt: string;
  kpiBundle?: string;
};

export type PortfolioRow = {
  entityId: string;
  entityType: MetricEntityType;
  label: string;
  revenue: number | null;
  costs: number | null;
  contributionProfit: number | null;
  profit: number | null;
  status: string;
  qualityFlags: QualityFlag[];
};

export type AnalyticsGoal = {
  id: string;
  entityId: string;
  entityType: MetricEntityType;
  metricName: string;
  targetValue: number;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
};

export type GoalStatus =
  | "ON_TRACK"
  | "AT_RISK"
  | "OFF_TRACK"
  | "MET"
  | "EXCEEDED"
  | "INSUFFICIENT_DATA";

export type GoalEvaluation = {
  goalId: string;
  status: GoalStatus;
  currentValue: number | null;
  targetValue: number;
  progressRatio: number | null;
  note: string;
};

export type AnomalyKind =
  | "REVENUE_SPIKE"
  | "REVENUE_DROP"
  | "CONVERSION_DROP"
  | "REFUND_SPIKE"
  | "AD_SPEND_SPIKE"
  | "TRAFFIC_COLLAPSE"
  | "VIEW_SPIKE"
  | "WATCH_TIME_DROP"
  | "COST_SPIKE";

export type AnalyticsAnomaly = {
  id: string;
  kind: AnomalyKind;
  entityId: string;
  metricName: string;
  message: string;
  detectedAt: string;
  magnitude?: number;
};

export type PeriodComparison = {
  metricName: string;
  current: number | null;
  previous: number | null;
  difference: number | null;
  percentChange: number | null;
  percentChangeState?: "OK" | "PERCENT_CHANGE_UNDEFINED" | "NEW_ACTIVITY";
  note: string;
};

export const SOURCE_PRIORITY: Record<MetricSource, number> = {
  LIVE_PLATFORM_DATA: 100,
  CONTROL_DECK_DATA: 80,
  SYSTEM_RESULT: 70,
  CSV_IMPORT: 60,
  MANUAL_INPUT: 40,
  RESEARCH_EVIDENCE: 35,
  DERIVED: 30,
  ESTIMATE: 20,
  UNKNOWN: 0,
};
