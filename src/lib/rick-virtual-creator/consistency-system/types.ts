/**
 * Virtual Creator — Consistency System types.
 * Detects/repairs drift vs Character Engine canon + Content Factory packages.
 * No live platform writes / spend / publish / deploy.
 */

export type ConsistencySeverity =
  | "INFO"
  | "LOW"
  | "MEDIUM"
  | "HIGH"
  | "CRITICAL";

export type ConsistencyDimension =
  | "IDENTITY"
  | "VISUAL"
  | "VOICE"
  | "CANON"
  | "SERIES"
  | "PLATFORM_PRESENTATION"
  | "TRANSPARENCY";

export type ConsistencyDecision =
  | "PASS"
  | "PASS_WITH_WARNINGS"
  | "REPAIR_REQUIRED"
  | "BLOCKED";

export type ConsistencyConstraintState =
  | "MATCH"
  | "MISMATCH"
  | "ALLOWED_VARIATION"
  | "UNKNOWN"
  | "NOT_CONSTRAINED";

export type ConsistencyRuleId =
  | "CANON_EXACT_MISMATCH"
  | "FORBIDDEN_PHRASE"
  | "REQUIRED_DISCLOSURE_MISSING"
  | "NAME_MISMATCH"
  | "VISUAL_ATTRIBUTE_CONFLICT"
  | "VOICE_STYLE_DRIFT"
  | "SERIES_FORMAT_MISMATCH"
  | "DUPLICATE_CANON_CONTRADICTION"
  | "TIMELINE_CONFLICT"
  | "UNSUPPORTED_CREATOR_FACT"
  | "FICTIONAL_TRANSPARENCY_CONFLICT"
  | "IDENTITY_TRAIT_CONFLICT"
  | "PLATFORM_FORMAT_DRIFT";

export type ConsistencyRule = {
  ruleId: ConsistencyRuleId;
  dimension: ConsistencyDimension;
  severity: ConsistencySeverity;
  description: string;
  source: "character-engine" | "content-factory" | "consistency-system";
  version: string;
  deterministic: true;
  repairable: boolean;
};

export type ConsistencyProfile = {
  profileId: string;
  creatorId: string;
  rulesVersion: string;
  characterProfileVersion: number;
  visualBibleVersion: number;
  voiceBibleVersion: number;
  canonVersion: number;
  createdAt: string;
  updatedAt: string;
  hash: string;
};

export type ConsistencyIssue = {
  issueId: string;
  ruleId: ConsistencyRuleId;
  dimension: ConsistencyDimension;
  severity: ConsistencySeverity;
  constraintState: ConsistencyConstraintState;
  detail: string;
  evidence: string[];
  targetField: string;
  repairable: boolean;
  deterministic: true;
};

export type ConsistencyScore = {
  identityScore: number;
  visualScore: number;
  voiceScore: number;
  canonScore: number;
  seriesScore: number;
  transparencyScore: number;
  overallScore: number;
};

export type ConsistencyCheck = {
  checkId: string;
  creatorId: string;
  contentPackageId: string;
  characterProfileVersion: number;
  contentVersion: number;
  rulesVersion: string;
  evaluatedAt: string;
  decision: ConsistencyDecision;
  scores: ConsistencyScore;
  issues: ConsistencyIssue[];
  warnings: ConsistencyIssue[];
  blockingIssues: ConsistencyIssue[];
  inputHash: string;
  resultHash: string;
  provenance: ConsistencyProvenance;
};

export type ConsistencyProvenance = {
  characterSourceIds: string[];
  characterEngineVersion: number;
  visualBibleVersion: number;
  voiceBibleVersion: number;
  canonVersion: number;
  contentFactoryPackageId: string;
  contentPackageVersion: number;
  ruleIds: ConsistencyRuleId[];
  rulesVersion: string;
  inputHash: string;
  resultHash: string;
  contextRecordIds: string[];
};

export type ConsistencyRepairAction = {
  actionId: string;
  issueId: string;
  targetField: string;
  reason: string;
  suggestedAction: string;
  severity: ConsistencySeverity;
  requiresHumanReview: boolean;
  originalHash: string;
};

export type ConsistencyRepairPlan = {
  planId: string;
  checkId: string;
  creatorId: string;
  contentPackageId: string;
  contentVersion: number;
  actions: ConsistencyRepairAction[];
  createdAt: string;
  hash: string;
  /** Repairs produce a NEW content version suggestion — never mutate original. */
  preservesOriginal: true;
};

export type ConsistencySnapshot = {
  snapshotId: string;
  creatorId: string;
  characterProfileVersion: number;
  visualBibleVersion: number;
  voiceBibleVersion: number;
  canonVersion: number;
  rulesVersion: string;
  canonHash: string;
  createdAt: string;
};

export type ConsistencyComparison = {
  comparisonId: string;
  creatorId: string;
  packageAId: string;
  packageBId: string;
  stableAttributes: string[];
  changedAttributes: string[];
  allowedVariation: string[];
  suspiciousDrift: string[];
  directContradictions: ConsistencyIssue[];
  createdAt: string;
  hash: string;
};

export type ConsistencyHistoryEntry = {
  entryId: string;
  creatorId: string;
  checkId: string;
  contentPackageId: string;
  contentVersion: number;
  characterProfileVersion: number;
  rulesVersion: string;
  decision: ConsistencyDecision;
  overallScore: number;
  issueSummary: string[];
  repairPlanId: string | null;
  inputHash: string;
  resultHash: string;
  evaluatedAt: string;
};

export type DriftKind = "ALLOWED_VARIATION" | "CANON_DRIFT";

export type ConsistencyDriftFinding = {
  id: string;
  kind: DriftKind;
  dimension: ConsistencyDimension;
  detail: string;
  evidence: string[];
};

export type AllowedVariationRule = {
  ruleId: string;
  dimension: ConsistencyDimension;
  attribute: string;
  description: string;
  locked: boolean;
};

export type ConsistencyContext = {
  creatorId: string;
  characterName: string;
  fictional: true;
  transparencyRequired: boolean;
  ageBand: "adult" | "UNKNOWN";
  personality: string[];
  background: string;
  speakingStyle: string;
  humorStyle: string;
  catchphrases: string[];
  bannedBehaviors: string[];
  vocabulary: string[];
  toneBoundaries: string[];
  visual: {
    hair: string | null;
    face: string | null;
    clothing: string | null;
    makeupAccessories: string | null;
    bodyPose: string | null;
    motifs: string[];
    imageDescriptors: string[];
    negativeConstraints: string[];
    present: boolean;
  };
  voicePresent: boolean;
  canonFacts: Array<{ key: string; value: string; category: string }>;
  characterProfileVersion: number;
  visualBibleVersion: number;
  voiceBibleVersion: number;
  canonVersion: number;
  loadedRecordIds: string[];
  loadedAt: string;
};

export type ConsistencySystemStore = {
  schemaVersion: 1;
  profiles: Record<string, ConsistencyProfile>;
  checks: Record<string, ConsistencyCheck>;
  history: ConsistencyHistoryEntry[];
  snapshots: ConsistencySnapshot[];
  repairs: ConsistencyRepairPlan[];
  comparisons: ConsistencyComparison[];
  seriesProfiles: Record<
    string,
    {
      creatorId: string;
      seriesKey: string;
      titleFormat: string;
      openingPattern: string;
      ctaStyle: string;
      format: string;
      version: number;
    }
  >;
  updatedAt: string;
};

export const CONSISTENCY_RULES_VERSION = "1.0.0";

export const CONSISTENCY_SYSTEM_SAFETY = {
  livePlatformWrites: "DISABLED",
  autonomousSpending: "DISABLED",
  autonomousPublishing: "DISABLED",
  productionDeploy: "DISABLED",
  moneyGate: "NOT_CLEARED",
  hardwareGate: "NOT_CLEARED",
  accountCreation: "DISABLED",
  paidAds: "DISABLED",
  directPlatformWritePath: false,
  mutatesCharacterEngine: false,
  mutatesContentFactoryOnEvaluate: false,
} as const;
