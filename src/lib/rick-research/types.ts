/**
 * Phase 2 research types + Rick Eyes Stage 1 data contract.
 *
 * ResearchMode = how the RUN was executed.
 * ResearchDataKind = nature of each PIECE of information.
 * Never merge those two concepts.
 */

export type CredibilityTier = "high" | "medium" | "low" | "unknown";

/** Run-level mode — not interchangeable with ResearchDataKind. */
export type ResearchMode = "live" | "mixed" | "fixture";

/**
 * Canonical provenance class for every piece of research information.
 * UPPERCASE to match Eyes plan semantics (LIVE ≠ FIXTURE ≠ HEURISTIC).
 */
export type ResearchDataKind =
  | "LIVE"
  | "CACHED"
  | "FIXTURE"
  | "HEURISTIC"
  | "ESTIMATE"
  | "REPORTED_CLAIM"
  | "INFERENCE"
  | "UNKNOWN";

export type ResearchSourceType =
  | "web"
  | "api"
  | "marketplace"
  | "social"
  | "news"
  | "database"
  | "user"
  | "internal"
  | "unknown";

/**
 * Research capabilities Rick may request.
 * Declaring a capability ≠ an enabled adapter currently provides it.
 */
export type ResearchCapability =
  | "GENERAL_WEB_SEARCH"
  | "PAGE_FETCH"
  | "NEWS_SEARCH"
  | "MARKET_RESEARCH"
  | "TREND_RESEARCH"
  | "COMPETITOR_RESEARCH"
  | "PRICE_RESEARCH"
  | "YOUTUBE_RESEARCH"
  | "ETSY_RESEARCH"
  | "BOOK_MARKET_RESEARCH"
  | "SOFTWARE_MARKET_RESEARCH"
  | "CUSTOMER_PAIN_RESEARCH";

/** Fallback policy for routing — Stage 2 default is none (no silent fixture). */
export type ResearchFallbackPolicy = "none" | "cached" | "mixed";

export type ResearchRunStatus =
  | "planned"
  | "running"
  | "completed"
  | "partial"
  | "failed";

/**
 * Numeric signal with provenance — never a naked float.
 * Range is always 0.0 – 1.0. Precision does not imply statistical certainty.
 */
export type EvidenceScore = {
  value: number;
  basis: ResearchDataKind;
  explanation?: string;
};

/**
 * Stage 2 source descriptor — capability advertisement + availability metadata.
 * Does NOT store secret values; only env var *names*.
 */
export type ResearchSourceDescriptor = {
  id: string;
  name: string;
  sourceType: ResearchSourceType;
  /** Legacy Phase 2 kind — used by collect/pipeline. */
  kind: "fixture" | "web" | "manual" | "queue";
  capabilities: ResearchCapability[];
  enabled: boolean;
  supportsModes: ResearchMode[];
  outputDataKinds: ResearchDataKind[];
  requiresCredentials: boolean;
  /** Env var NAMES only — never values. */
  credentialEnvVars?: string[];
  /**
   * Routing preference 0–1. HEURISTIC only — not an objective probability.
   * Prefer trustScore when available.
   */
  trustWeight?: number;
  trustScore?: EvidenceScore;
  expectedFreshness?: {
    maxAgeMinutes?: number;
    maxAgeHours?: number;
    maxAgeDays?: number;
  };
  rateLimitNotes?: string;
  description?: string;
  credibility: CredibilityTier;
  url?: string;
  notes?: string;
  metadata?: Record<string, unknown>;
};

export type SourceAvailabilityReason =
  | "OK"
  | "DISABLED"
  | "MISSING_CREDENTIALS"
  | "CAPABILITY_NOT_SUPPORTED"
  | "MODE_NOT_SUPPORTED"
  | "REQUIRE_LIVE_REJECTS_FIXTURE"
  | "REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT"
  | "BELOW_MIN_TRUST"
  | "NOT_PREFERRED";

export type SourceAvailability = {
  sourceId: string;
  available: boolean;
  reasons: SourceAvailabilityReason[];
  detail?: string[];
};

export type ResearchRouteRequest = {
  capability: ResearchCapability;
  mode: ResearchMode;
  preferredSourceIds?: string[];
  requireLive?: boolean;
  minimumTrustWeight?: number;
  /** Default "none" — never silently fall back to fixtures for live. */
  fallbackPolicy?: ResearchFallbackPolicy;
};

export type ResearchRouteRejection = {
  sourceId: string;
  reasons: SourceAvailabilityReason[];
  detail?: string[];
};

export type ResearchRouteResult = {
  status: "READY" | "PARTIAL" | "UNAVAILABLE";
  capability: ResearchCapability;
  mode: ResearchMode;
  selectedSources: ResearchSourceDescriptor[];
  rejectedSources: ResearchRouteRejection[];
  warnings: string[];
};

export type CapabilityIntrospection = {
  capability: ResearchCapability;
  declared: true;
  /** Requested mode this introspection was computed for. */
  mode: ResearchMode;
  registeredAdapters: number;
  enabledAdapters: number;
  /** Available under the requested mode (and credentials/enabled). */
  availableAdapters: number;
  /** Enabled fixture adapters that support the requested mode. */
  fixtureAdapters: number;
  /** Enabled LIVE-output adapters that support the requested mode + credentials. */
  liveAdapters: number;
  /**
   * Available adapters (mode/credentials/enabled) whose output includes CACHED.
   * Not the same as merely registering CACHED capability.
   */
  cachedAdapters: number;
  /** Registered adapters that list CACHED in outputDataKinds (may be disabled/unavailable). */
  registeredCachedCapableAdapters: number;
  status: "AVAILABLE" | "FIXTURE_ONLY" | "UNAVAILABLE";
  sourceIds: string[];
};

export type ResearchSource = {
  id: string;
  name: string;
  url?: string;
  kind: "fixture" | "web" | "manual" | "queue";
  credibility: CredibilityTier;
  notes?: string;
  /** Eyes source class (Stage 2). */
  sourceType?: ResearchSourceType;
};

/**
 * Legacy collected document (Phase 2). Prefer ResearchEvidence for new work.
 * Convert via normalizeResearchEvidence().
 */
export type CollectedDoc = {
  sourceId: string;
  title: string;
  url?: string;
  text: string;
  collectedAt: string;
  ok: boolean;
  error?: string;
  /** Optional provenance when known; fixture collectors should set FIXTURE. */
  dataKind?: ResearchDataKind;
};

export type ExtractedSignal = {
  key: string;
  value: string;
  sourceId: string;
  confidence: number; // 0-1
  dataKind?: ResearchDataKind;
};

export type ScoreDimension =
  | "demand"
  | "competition"
  | "production_cost"
  | "rpm_potential"
  | "repeatability"
  | "ip_potential"
  | "merchandising"
  | "book_spinoff";

export type DimensionScore = {
  dimension: ScoreDimension;
  label: string;
  /** Legacy 0–10 display score (Phase 2 card shape). */
  score: number;
  rationale: string;
  evidenceSourceIds: string[];
  /**
   * Provenance of this number — computed dimensions are HEURISTIC,
   * never LIVE even when inputs were LIVE.
   */
  basis: ResearchDataKind;
  /** Normalized 0–1 view of score/10 with the same basis. */
  normalized: EvidenceScore;
};

export type OpportunityCard = {
  niche: string;
  lane?: string;
  dimensions: DimensionScore[];
  longTermScore: number; // 0-10 (legacy display)
  /** Normalized long-term score with HEURISTIC basis. */
  longTermScoreBasis: EvidenceScore;
  recommendation: string;
  confidence: "high" | "medium" | "low";
  sources: ResearchSource[];
  warnings: string[];
  createdAt: string;
};

export type ResearchClaim = {
  id: string;
  /** Research run this claim belongs to (Stage 6). */
  runId?: string;
  text: string;
  kind: "reported" | "inferred";
  /** Must never be empty for reported or inferred claims. */
  evidenceIds: string[];
  /**
   * @deprecated Prefer extractionConfidence — historically used for extraction fidelity,
   * NOT objective truth. Kept for Stage 1 compat.
   */
  confidence?: EvidenceScore;
  /**
   * How confident we are that this claim accurately reflects the source text.
   * NOT a truth score. Truth remains NOT_EVALUATED at Stage 6.
   */
  extractionConfidence?: EvidenceScore;
  /** Lightweight category for later synthesis. */
  category?: ClaimCategory;
  /** Optional subject (entity) the claim is about. */
  subject?: string;
  /** Concise supporting excerpt from the evidence text. */
  sourceText?: string;
  /** Stage 6 truth boundary — never TRUE/FALSE here. */
  truthStatus?: ClaimTruthStatus;
  /** HEURISTIC relevance to the research query (optional). */
  relevanceToQuery?: EvidenceScore;
  createdAt: string;
  metadata?: Record<string, unknown>;
};

export type ClaimCategory =
  | "FACT"
  | "NUMBER"
  | "PRICE"
  | "DATE"
  | "POLICY"
  | "FEATURE"
  | "TREND"
  | "MARKET"
  | "OPINION"
  | "CUSTOMER_PAIN"
  | "COMPARISON"
  | "FORECAST"
  | "UNKNOWN";

/** Stage 6 placeholder — do not add TRUE/FALSE yet. */
export type ClaimTruthStatus = "NOT_EVALUATED";

export type ClaimExtractionWarningCode =
  | "NO_EXTRACTABLE_CLAIMS"
  | "INVALID_EVIDENCE"
  | "UNSUPPORTED_EVIDENCE_KIND"
  | "MODEL_EXTRACTION_FAILED"
  | "VALIDATION_REJECTED"
  | "SEARCH_SNIPPET_NOT_PAGE_VERIFIED"
  | "DEDUPLICATED_CLAIMS";

export type ClaimExtractionMethod =
  | "DETERMINISTIC"
  | "MODEL_ASSISTED"
  | "MIXED";

export type ClaimExtractionContext = {
  query?: string;
  purpose?: CredibilityPurpose;
  maxClaims?: number;
};

export type ClaimExtractionResult = {
  evidenceId: string;
  claims: ResearchClaim[];
  warnings: string[];
  warningCodes: ClaimExtractionWarningCode[];
  extractionMethod: ClaimExtractionMethod;
  extractedAt: string;
};

/**
 * First-class evidence row.
 * Raw source material stays in rawEvidence / excerpt — not in interpretation.
 */
export type ResearchEvidence = {
  id: string;
  runId: string;
  query: string;
  title?: string;
  sourceName: string;
  sourceType: ResearchSourceType;
  url?: string;
  dataKind: ResearchDataKind;
  retrievedAt: string;
  publishedAt?: string;
  rawEvidence?: string;
  excerpt?: string;
  claims: ResearchClaim[];
  credibility?: EvidenceScore;
  relevance?: EvidenceScore;
  freshness?: EvidenceScore;
  metadata?: Record<string, unknown>;
};

/** Model/heuristic conclusion — never stored as rawEvidence. */
export type ResearchInterpretation = {
  id: string;
  text: string;
  evidenceIds: string[];
  dataKind: "INFERENCE";
  confidence?: EvidenceScore;
  createdAt: string;
};

export type ResearchUnknown = {
  id: string;
  question: string;
  reason: string;
  createdAt: string;
};

/**
 * Stage 1–12 conflict contract.
 * Stage 1 used claimAId/claimBId + unresolved|resolved.
 * Stage 12 extends with types, clusters, and explainable resolutions.
 * Resolution is reconciliation — not omniscient truth / truthProbability.
 */
export type ConflictType =
  | "NUMERIC"
  | "PRICE"
  | "POLICY"
  | "DATE"
  | "FEATURE"
  | "FORECAST"
  | "SCOPE"
  | "TEMPORAL"
  | "REGIONAL"
  | "METHODOLOGY"
  | "SEMANTIC"
  | "UNKNOWN";

export type ConflictStatus =
  | "DETECTED"
  | "RESOLVED"
  | "LIKELY_RESOLVED"
  | "UNRESOLVED"
  | "NOT_ACTUALLY_CONFLICTING"
  | "INSUFFICIENT_EVIDENCE"
  /** Stage 1 compat aliases */
  | "unresolved"
  | "resolved";

export type CorroborationLevel =
  | "NONE"
  | "LIMITED"
  | "MULTI_SOURCE"
  | "STRONG_PRIMARY_SUPPORT";

export type ConflictSeverity = "LOW" | "MEDIUM" | "HIGH";

/**
 * Contextual claim status after reconciliation — never TRUE/FALSE.
 */
export type ClaimResolutionStatus =
  | "CURRENTLY_SUPPORTED"
  | "HISTORICALLY_SUPPORTED"
  | "DISPUTED"
  | "UNRESOLVED"
  | "UNKNOWN"
  | "SUPERSEDED_FOR_CURRENT_USE";

export type ConflictResolution = {
  status:
    | "RESOLVED"
    | "LIKELY_RESOLVED"
    | "UNRESOLVED"
    | "NOT_ACTUALLY_CONFLICTING"
    | "INSUFFICIENT_EVIDENCE";
  preferredClaimIds?: string[];
  /** Outdated/replaced in context — not “false forever.” */
  supersededClaimIds?: string[];
  rationale: string[];
  supportingEvidenceIds: string[];
  warnings: string[];
  resolvedAt: string;
  corroboration?: CorroborationLevel;
  /** Optional follow-up evidence needs (feeds Stage 8 later). */
  evidenceNeeds?: string[];
  refreshNeeded?: boolean;
};

export type ResearchConflict = {
  id: string;
  runId?: string;
  /** Stage 1 pair fields (always set for pairwise conflicts). */
  claimAId: string;
  claimBId: string;
  /** Cluster of related claim IDs (includes A/B). */
  claimIds?: string[];
  evidenceIds?: string[];
  subject?: string;
  category?: ClaimCategory;
  conflictType?: ConflictType;
  description: string;
  status: ConflictStatus;
  /** Stage 1 string resolution (compat) — prefer resolutionObject. */
  resolution?: string;
  resolutionObject?: ConflictResolution;
  severity?: ConflictSeverity;
  historicalRunIds?: string[];
  createdAt?: string;
  updatedAt?: string;
  warnings?: string[];
};

export type ClaimComparison = {
  claimAId: string;
  claimBId: string;
  comparable: boolean;
  sameSubject: boolean;
  sameScope?: boolean;
  sameTimeframe?: boolean;
  sameRegion?: boolean;
  sameUnits?: boolean;
  samePlanTier?: boolean;
  sameCurrency?: boolean;
  warnings: string[];
};

/**
 * Research run — extends Phase 2 shape with Eyes Stage 1 fields.
 * docs/signals/card remain for backward compatibility.
 */
export type ResearchRun = {
  id: string;
  /**
   * Stage 9 — persisted schema version for ResearchRun documents.
   * Current: RESEARCH_RUN_SCHEMA_VERSION (1).
   */
  version?: number;
  question: string;
  /** Original user request when distinct from question/goal. */
  originalRequest?: string;
  lane?: string;
  mode: ResearchMode;
  status: ResearchRunStatus;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  /** Stage 9 — updated whenever canonical persisted state changes. */
  updatedAt?: string;
  queries: string[];
  /** Stage 9 — executed query log (plan vs execution). */
  executedQueries?: ExecutedResearchQuery[];
  /** Legacy collected docs (Phase 2). */
  docs: CollectedDoc[];
  signals: ExtractedSignal[];
  /** Normalized evidence contract (Stage 1). */
  evidence: ResearchEvidence[];
  /** Stage 5 — source credibility assessments (separate from raw evidence). */
  sourceCredibilityAssessments?: SourceCredibilityAssessment[];
  /** Stage 5 — evidence quality assessments (separate from raw evidence). */
  evidenceQualityAssessments?: EvidenceQualityAssessment[];
  /**
   * Stage 6 — extracted reported claims (separate from raw evidence).
   * Truth status remains NOT_EVALUATED.
   */
  extractedClaims?: ResearchClaim[];
  /** Stage 6 — per-evidence extraction results / warnings. */
  claimExtractionResults?: ClaimExtractionResult[];
  /**
   * Stage 7 — multi-source syntheses (separate from claims/evidence).
   * Does not determine objective truth or resolve conflicts.
   */
  syntheses?: ResearchSynthesis[];
  /**
   * Stage 8 — research plan / decomposition (separate from execution evidence).
   * Planning does not decide opportunity winners or truth.
   */
  researchPlan?: ResearchPlan;
  /** Stage 8 — per-subquestion evidence coverage (completeness, not truth). */
  subquestionCoverage?: SubquestionCoverage[];
  interpretations: ResearchInterpretation[];
  conflicts: ResearchConflict[];
  unknowns: ResearchUnknown[];
  warnings: string[];
  /** Stage 9 — structured run errors (failed attempts remain history). */
  errors?: ResearchRunError[];
  /** Stage 9 — load-time validation warnings (corrupt refs, etc.). */
  persistenceWarnings?: string[];
  /**
   * Stage 11 — freshness assessments (beside evidence; evidence remains immutable).
   */
  freshnessAssessments?: FreshnessAssessment[];
  /**
   * Stage 11 — historical reuse decisions for candidates considered in this run.
   */
  historicalReuseDecisions?: HistoricalReuseDecision[];
  /**
   * Stage 11 — references to historical evidence reused into this run.
   * Does not mutate the source run.
   */
  reusedEvidenceRefs?: ReusedEvidenceReference[];
  /**
   * Stage 11 — content refresh outcomes (same URL re-fetch results).
   */
  contentRefreshOutcomes?: ContentRefreshOutcome[];
  /**
   * Cost Optimization Stage 1 — tier routing decisions (non-secret).
   */
  routeDecisions?: import("@/lib/rick-research/cost/types").RouteDecision[];
  /**
   * Cost Optimization Stage 1 — usage accounting for this run.
   */
  costAccounting?: import("@/lib/rick-research/cost/types").ResearchCostAccounting;
  /**
   * Cost Optimization Stage 1 — model-facing selected chunks (evidence preserved separately).
   */
  modelFacingChunks?: import("@/lib/rick-research/cost/types").TextChunk[];
  /**
   * Stage 12 — optional per-claim contextual resolution status
   * (CURRENTLY_SUPPORTED / HISTORICALLY_SUPPORTED / … — never TRUE/FALSE).
   */
  claimResolutionStatuses?: Record<string, ClaimResolutionStatus>;
  /**
   * Stage 13 — research completeness / verification gate
   * (answer readiness — not objective truth probability).
   */
  verification?: ResearchVerificationGate;
  card: OpportunityCard;
  queueId?: string;
  error?: string;
  metadata?: Record<string, unknown>;
};

/** Current ResearchRun persistence schema version (Stage 9). */
export const RESEARCH_RUN_SCHEMA_VERSION = 1;

/* ─── Stage 11 — freshness / historical reuse ─── */

export type FreshnessClass =
  | "FRESH"
  | "AGING"
  | "STALE"
  | "TIMELESS"
  | "UNKNOWN";

export type FreshnessBasis =
  | "RETRIEVED_AT"
  | "PUBLISHED_AT"
  | "BOTH"
  | "UNKNOWN";

export type FreshnessAssessment = {
  id: string;
  evidenceId: string;
  assessedAt: string;
  /** Age relative to currentDate from retrievedAt (ms). */
  ageMs?: number;
  /** Age relative to currentDate from publishedAt when known (ms). */
  publishedAgeMs?: number;
  freshnessClass: FreshnessClass;
  basis: FreshnessBasis;
  purpose: ResearchPurpose;
  /** Always HEURISTIC for scored thresholds. */
  score?: EvidenceScore;
  warnings: string[];
  explanation: string;
};

export type HistoricalReuseDecisionKind =
  | "REUSE"
  | "REUSE_WITH_WARNING"
  | "REFRESH_REQUIRED"
  | "DO_NOT_REUSE"
  | "UNKNOWN";

export type HistoricalReuseDecision = {
  id: string;
  evidenceId: string;
  sourceRunId?: string;
  decision: HistoricalReuseDecisionKind;
  reason: string;
  assessedAt: string;
  purpose: ResearchPurpose;
  freshnessClass?: FreshnessClass;
  /** HEURISTIC relevance when scored. */
  relevance?: EvidenceScore;
};

export type ReusedEvidenceReference = {
  sourceRunId: string;
  sourceEvidenceId: string;
  reusedAt: string;
  originalRetrievedAt: string;
  originalDataKind: ResearchDataKind;
  reuseDecision: HistoricalReuseDecision;
  freshness?: FreshnessAssessment;
};

export type ContentRefreshStatus =
  | "UNCHANGED"
  | "CONTENT_CHANGED"
  | "SOURCE_NO_LONGER_AVAILABLE"
  | "REDIRECTED"
  | "FETCH_FAILED"
  | "SKIPPED";

export type ContentRefreshOutcome = {
  id: string;
  sourceRunId: string;
  sourceEvidenceId: string;
  requestedUrl?: string;
  finalUrl?: string;
  status: ContentRefreshStatus;
  oldContentHash?: string;
  newContentHash?: string;
  newEvidenceId?: string;
  assessedAt: string;
  warnings: string[];
};

export type HistoricalEvidenceCandidate = {
  sourceRunId: string;
  evidenceId: string;
  evidence: ResearchEvidence;
  relevance: EvidenceScore;
  freshness: FreshnessAssessment;
  reuseDecision: HistoricalReuseDecision;
};

export type FreshnessPolicy = {
  purpose: ResearchPurpose;
  /** Age under this → FRESH (heuristic). */
  freshForMs?: number;
  /** Age under this → AGING; above → STALE (heuristic). */
  agingForMs?: number;
  /** After this age, current questions require refresh. */
  refreshRequiredAfterMs?: number;
  timeless?: boolean;
};

export type ExecutedResearchQuery = {
  id: string;
  planQueryId?: string;
  subquestionId?: string;
  query: string;
  capability: ResearchCapability;
  sourceAdapter?: string;
  startedAt: string;
  completedAt?: string;
  status: "completed" | "failed" | "no_results";
  resultEvidenceIds: string[];
  warning?: string;
};

export type ResearchRunError = {
  code: string;
  message: string;
  at: string;
};

export type ResearchRunSummary = {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: ResearchRunStatus;
  mode: ResearchMode;
  goal?: string;
  originalRequest?: string;
  evidenceCount: number;
  claimCount: number;
  synthesisCount: number;
  warningCount: number;
  tags?: string[];
  /** Derived — running after process restart may surface as interrupted. */
  derivedStatus?: ResearchRunStatus | "interrupted";
};

export type ResearchRunListOptions = {
  status?: ResearchRunStatus | "interrupted";
  mode?: ResearchMode;
  text?: string;
  createdAfter?: string;
  createdBefore?: string;
  limit?: number;
};

export type StoredRunLoadResult =
  | { ok: true; run: ResearchRun }
  | {
      ok: false;
      id: string;
      code:
        | "NOT_FOUND"
        | "CORRUPT"
        | "UNSUPPORTED_RESEARCH_RUN_VERSION"
        | "VALIDATION_FAILED"
        | "UNSAFE_ID";
      message: string;
    };

/* ─── Stage 7 — multi-source evidence-backed synthesis ─── */

export type SynthesizedStatementKind =
  | "SUMMARY"
  | "SUPPORTED_INFERENCE"
  | "REPORTED_PATTERN"
  | "UNRESOLVED_DIFFERENCE"
  | "UNKNOWN";

/**
 * Support status for a synthesis operation — NOT truth status.
 * Do not confuse with objective TRUE/FALSE.
 */
export type SynthesisStatus =
  | "SUPPORTED"
  | "LIMITED"
  | "UNRESOLVED"
  | "INSUFFICIENT_EVIDENCE";

export type SynthesisMethod =
  | "DETERMINISTIC"
  | "MODEL_ASSISTED"
  | "MIXED";

export type SynthesizedStatement = {
  id: string;
  text: string;
  kind: SynthesizedStatementKind;
  /** Must be non-empty for non-UNKNOWN statements. */
  claimIds: string[];
  /** Must be non-empty for non-UNKNOWN statements. */
  evidenceIds: string[];
  /**
   * Distinct underlying sources (publisher/provenance), not claim count.
   * Search snippet + fetched page of same URL count as one.
   */
  sourceCount: number;
  distinctEvidenceCount: number;
  distinctSourceCount: number;
  /** Distinct publisher hosts among supporting evidence. */
  distinctPublisherCount?: number;
  warnings: string[];
  status: SynthesisStatus;
  createdAt: string;
  metadata?: Record<string, unknown>;
};

export type ResearchSynthesis = {
  id: string;
  runId: string;
  query?: string;
  purpose?: CredibilityPurpose;
  statements: SynthesizedStatement[];
  sourceClaimIds: string[];
  sourceEvidenceIds: string[];
  /** Data kinds of supporting evidence — do not collapse to a single LIVE label. */
  supportDataKinds: ResearchDataKind[];
  warnings: string[];
  unknowns: string[];
  status: SynthesisStatus;
  createdAt: string;
  method: SynthesisMethod;
};

export type SynthesisContext = {
  runId: string;
  query?: string;
  purpose?: CredibilityPurpose;
  mode?: ResearchMode;
  evidence: ResearchEvidence[];
  sourceCredibility?: SourceCredibilityAssessment[];
  evidenceQuality?: EvidenceQualityAssessment[];
  /** Allow fixture claims in live mode only when explicitly set (default false). */
  allowFixtureInLive?: boolean;
};

/** Stage 5 — source class (classification ≠ proof of truth). */
export type SourceClass =
  | "PRIMARY_OFFICIAL"
  | "GOVERNMENT"
  | "ACADEMIC"
  | "MAJOR_NEWS"
  | "INDUSTRY_PUBLICATION"
  | "COMPANY"
  | "MARKETPLACE"
  | "COMMUNITY"
  | "FORUM"
  | "BLOG"
  | "SOCIAL"
  | "AGGREGATOR"
  | "USER_SUPPLIED"
  | "INTERNAL_FIXTURE"
  | "UNKNOWN";

export type CredibilityBand = "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export type CredibilityPurpose =
  | "POLICY"
  | "PRICING"
  | "TREND"
  | "CUSTOMER_PAIN"
  | "MARKET_SIZE"
  | "PRODUCT_FEATURE"
  | "PRODUCT_QUALITY"
  | "GENERAL";

/**
 * Stage 8/11 research purpose — Stage 5 credibility purposes plus HISTORICAL
 * (background / founding facts / past events).
 */
export type ResearchPurpose = CredibilityPurpose | "HISTORICAL";

export type CredibilityContext = {
  query?: string;
  purpose?: CredibilityPurpose;
  currentDate?: string;
};

/**
 * Source-level contextual credibility (Stage 5).
 * Separate from EvidenceQualityAssessment.
 */
export type SourceCredibilityAssessment = {
  id: string;
  sourceId?: string;
  evidenceId?: string;
  authority: EvidenceScore;
  topicalRelevance: EvidenceScore;
  freshness: EvidenceScore;
  independence: EvidenceScore;
  evidenceTransparency: EvidenceScore;
  commercialBiasRisk: EvidenceScore;
  overall: EvidenceScore;
  band: CredibilityBand;
  sourceClass: SourceClass;
  purpose: CredibilityPurpose;
  strengths: string[];
  weaknesses: string[];
  warnings: string[];
  assessedAt: string;
};

/**
 * Evidence-level quality (Stage 5).
 * Separate from SourceCredibilityAssessment.
 */
export type EvidenceQualityAssessment = {
  id: string;
  evidenceId: string;
  directness: EvidenceScore;
  specificity: EvidenceScore;
  completeness: EvidenceScore;
  verifiability: EvidenceScore;
  overall: EvidenceScore;
  band: CredibilityBand;
  purpose: CredibilityPurpose;
  strengths: string[];
  weaknesses: string[];
  warnings: string[];
  assessedAt: string;
};

/* ─── Stage 8 — query planning & research decomposition ─── */

export type ResearchPlanStatus =
  | "READY"
  | "PARTIAL"
  | "BLOCKED"
  | "INSUFFICIENT_CAPABILITY";

export type ResearchSubquestionPriority =
  | "CRITICAL"
  | "HIGH"
  | "MEDIUM"
  | "LOW";

export type ResearchSubquestionStatus = "PLANNED" | "READY" | "BLOCKED";

export type PlannedCapabilityStatus = "AVAILABLE" | "UNAVAILABLE" | "PARTIAL";

export type EvidenceCoverageKind =
  | "NONE"
  | "SEARCH_ONLY"
  | "PAGE_VERIFIED"
  | "MULTI_SOURCE"
  /** Stage 13 — page-verified evidence from a primary/official source class. */
  | "PRIMARY_SOURCE_VERIFIED";

export type ResearchPlanMethod =
  | "DETERMINISTIC"
  | "MODEL_ASSISTED"
  | "MIXED";

export type PlannedCapabilityBinding = {
  desired: ResearchCapability;
  status: PlannedCapabilityStatus;
  /** Capability actually used for execution when fallback applies. */
  executionCapability?: ResearchCapability;
  fallbackReason?: string;
};

export type PlannedSearchQuery = {
  id: string;
  subquestionId: string;
  /** Execution search string — distinct from ResearchSubquestion.question */
  query: string;
  capability: ResearchCapability;
  priority: number;
  rationale?: string;
};

export type EvidenceRequirement = {
  id: string;
  purpose: ResearchPurpose;
  description: string;
  preferredSourceClasses?: SourceClass[];
  minimumDistinctSources?: number;
  freshnessRequirement?: string;
  required?: boolean;
};

export type ResearchStopCriteria = {
  minimumUsableEvidence?: number;
  minimumDistinctSources?: number;
  requiredPurposesCovered?: ResearchPurpose[];
  requirePrimarySourceFor?: ResearchPurpose[];
  allowInsufficientEvidence?: boolean;
};

export type ResearchBudget = {
  maxSubquestions?: number;
  maxQueries?: number;
  maxPages?: number;
};

export type ResearchAssumption = {
  id: string;
  text: string;
  status: "UNVERIFIED" | "GIVEN";
};

export type ResearchUserConstraint = {
  id: string;
  text: string;
  kind?: string;
};

export type ResearchPlanStage = {
  name: "DISCOVERY" | "SCREENING" | "DEEP_DIVE";
  subquestionIds: string[];
};

export type ResearchSubquestion = {
  id: string;
  question: string;
  rationale: string;
  priority: ResearchSubquestionPriority;
  purpose?: ResearchPurpose;
  capabilities: ResearchCapability[];
  expectedEvidenceTypes?: ResearchSourceType[];
  preferredSourceClasses?: SourceClass[];
  dependsOnSubquestionIds?: string[];
  status: ResearchSubquestionStatus;
  warnings: string[];
};

export type ResearchPlan = {
  id: string;
  runId?: string;
  goal: string;
  normalizedGoal: string;
  purpose: ResearchPurpose;
  status: ResearchPlanStatus;
  subquestions: ResearchSubquestion[];
  plannedQueries: PlannedSearchQuery[];
  evidenceRequirements: EvidenceRequirement[];
  preferredCapabilities: ResearchCapability[];
  capabilityBindings: PlannedCapabilityBinding[];
  stopCriteria: ResearchStopCriteria;
  budget: ResearchBudget;
  userConstraints: ResearchUserConstraint[];
  assumptions: ResearchAssumption[];
  criticalUnknowns: ResearchUnknown[];
  stages?: ResearchPlanStage[];
  warnings: string[];
  createdAt: string;
  method: ResearchPlanMethod;
};

export type SubquestionCoverage = {
  subquestionId: string;
  coverage: EvidenceCoverageKind;
  claimIds: string[];
  evidenceIds: string[];
  synthesisId?: string;
  notes?: string[];
};

export type ResearchPlanningRequest = {
  goal: string;
  purpose?: ResearchPurpose;
  mode?: ResearchMode;
  runId?: string;
  budget?: ResearchBudget;
  userConstraints?: string[];
  lane?: string;
};

export const DEFAULT_RESEARCH_BUDGET: Required<ResearchBudget> = {
  maxSubquestions: 10,
  maxQueries: 24,
  maxPages: 24,
};

/* ─── Stage 13 — research completeness / verification gate ─── */

/**
 * Answer readiness — NOT objective truth / truthProbability.
 */
export type ResearchReadinessStatus =
  | "READY"
  | "READY_WITH_WARNINGS"
  | "NEEDS_MORE_RESEARCH"
  | "BLOCKED"
  | "INSUFFICIENT_EVIDENCE";

export type SubquestionCoverageStatus =
  | "UNANSWERED"
  | "WEAK"
  | "PARTIAL"
  | "COVERED"
  | "STRONGLY_COVERED";

export type VerificationIssueType =
  | "MISSING_CRITICAL_SUBQUESTION"
  | "MISSING_REQUIRED_PRIMARY_SOURCE"
  | "INSUFFICIENT_DISTINCT_SOURCES"
  | "SEARCH_ONLY_SUPPORT"
  | "STALE_CRITICAL_EVIDENCE"
  | "REFRESH_FAILED"
  | "UNRESOLVED_HIGH_SEVERITY_CONFLICT"
  | "CRITICAL_UNKNOWN"
  | "LOW_EVIDENCE_QUALITY"
  | "LOW_SOURCE_CREDIBILITY"
  | "CAPABILITY_UNAVAILABLE"
  | "FIXTURE_CONTAMINATION"
  | "OTHER";

export type VerificationIssueSeverity = "INFO" | "WARNING" | "BLOCKING";

export type ResearchVerificationIssue = {
  id: string;
  type: VerificationIssueType;
  severity: VerificationIssueSeverity;
  message: string;
  relatedRequirementIds?: string[];
  relatedSubquestionIds?: string[];
  relatedConflictIds?: string[];
  relatedEvidenceIds?: string[];
};

export type ResearchRequirementResultStatus =
  | "MET"
  | "PARTIAL"
  | "UNMET"
  | "NOT_APPLICABLE";

export type ResearchRequirementResult = {
  requirementId: string;
  purpose: ResearchPurpose;
  description: string;
  status: ResearchRequirementResultStatus;
  required: boolean;
  distinctSourceCount: number;
  evidenceIds: string[];
  warnings: string[];
  /** Why MET/UNMET — explainable, not a truth score. */
  rationale: string[];
};

/**
 * Stage 13 per-subquestion coverage assessment (extends Stage 8 coverage kinds).
 */
export type VerifiedSubquestionCoverage = {
  subquestionId: string;
  priority: ResearchSubquestionPriority;
  question: string;
  status: SubquestionCoverageStatus;
  /** Stage 8 coverage kind (extended with PRIMARY_SOURCE_VERIFIED). */
  coverageKind: EvidenceCoverageKind;
  evidenceIds: string[];
  claimIds: string[];
  synthesisIds: string[];
  distinctSourceCount: number;
  warnings: string[];
};

export type ResearchCoverageAssessment = {
  subquestions: VerifiedSubquestionCoverage[];
  criticalTotal: number;
  criticalCovered: number;
  optionalTotal: number;
  optionalCovered: number;
  requirementsTotal: number;
  requirementsMet: number;
  primarySourceRequirementsTotal: number;
  primarySourceRequirementsMet: number;
  /** Real arithmetic: satisfied / applicable — NOT truth probability. */
  requirementsSatisfiedRatio?: number;
};

export type AnswerabilityAssessment = {
  answerable: boolean;
  answerableWithWarnings: boolean;
  blockedBy: string[];
  limitations: string[];
};

/**
 * Explicit research gap for bounded Stage 8 follow-up (max 1 pass).
 * Not an autonomous research loop.
 */
export type ResearchGap = {
  id: string;
  description: string;
  purpose?: ResearchPurpose;
  relatedSubquestionIds?: string[];
  relatedRequirementIds?: string[];
  relatedConflictIds?: string[];
  suggestedEvidenceNeeds: string[];
  blocking: boolean;
};

export type ConflictVerificationSummary = {
  resolved: number;
  likelyResolved: number;
  unresolvedHigh: number;
  unresolvedNonBlocking: number;
  notActuallyConflicting: number;
};

export type ResearchVerificationGate = {
  id: string;
  runId: string;
  status: ResearchReadinessStatus;
  coverage: ResearchCoverageAssessment;
  requirementResults: ResearchRequirementResult[];
  blockingIssues: ResearchVerificationIssue[];
  nonBlockingWarnings: ResearchVerificationIssue[];
  unresolvedCriticalUnknowns: string[];
  unresolvedHighSeverityConflicts: string[];
  researchGaps?: ResearchGap[];
  answerability?: AnswerabilityAssessment;
  conflictSummary?: ConflictVerificationSummary;
  /** Warnings that MUST survive into user-facing answers when READY_WITH_WARNINGS. */
  mandatoryWarnings: string[];
  evidenceNeeds: string[];
  verifiedAt: string;
  /** Snapshot of run.updatedAt when verified — detect stale gates. */
  runUpdatedAtAtVerification?: string;
  basis: "DETERMINISTIC" | "MIXED";
  /** Follow-up attempt count (capped; Stage 13 max 1). */
  followUpAttempts?: number;
  warnings: string[];
};

