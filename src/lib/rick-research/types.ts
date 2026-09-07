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

export type ResearchSource = {
  id: string;
  name: string;
  url?: string;
  kind: "fixture" | "web" | "manual" | "queue";
  credibility: CredibilityTier;
  notes?: string;
  /** Optional Eyes source class (Stage 2 registry will populate). */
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
  text: string;
  kind: "reported" | "inferred";
  /** Must never be empty for reported or inferred claims. */
  evidenceIds: string[];
  confidence?: EvidenceScore;
  createdAt: string;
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

/** Contract for Stage 12 — no automatic engine in Stage 1. */
export type ResearchConflict = {
  id: string;
  claimAId: string;
  claimBId: string;
  description: string;
  status: "unresolved" | "resolved";
  resolution?: string;
};

/**
 * Research run — extends Phase 2 shape with Eyes Stage 1 fields.
 * docs/signals/card remain for backward compatibility.
 */
export type ResearchRun = {
  id: string;
  question: string;
  lane?: string;
  mode: ResearchMode;
  status: ResearchRunStatus;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  queries: string[];
  /** Legacy collected docs (Phase 2). */
  docs: CollectedDoc[];
  signals: ExtractedSignal[];
  /** Normalized evidence contract (Stage 1). */
  evidence: ResearchEvidence[];
  interpretations: ResearchInterpretation[];
  conflicts: ResearchConflict[];
  unknowns: ResearchUnknown[];
  warnings: string[];
  card: OpportunityCard;
  queueId?: string;
  error?: string;
};
