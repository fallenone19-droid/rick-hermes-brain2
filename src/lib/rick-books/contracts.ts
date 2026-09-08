/**
 * Rick Books Stage 1 — Market Intelligence & Concept Selection contracts.
 * Recommendation / research only. No manuscript drafting. No KDP/publish.
 */

export type EvidenceClass =
  | "LIVE"
  | "CACHED"
  | "FIXTURE"
  | "HEURISTIC"
  | "ESTIMATE"
  | "UNKNOWN"
  | "PUBLIC_MARKET_EVIDENCE"
  | "NATIVE_RETAILER_SALES_DATA"
  | "COMMUNITY_SENTIMENT"
  | "DERIVED"
  | "INFERENCE";

export type ConfidenceBand = "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export type SignalStrength =
  | "STRONG"
  | "MODERATE"
  | "WEAK"
  | "INSUFFICIENT_EVIDENCE";

export type CompetitionLevel = "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export type AssessmentBand =
  | "VERY_STRONG"
  | "STRONG"
  | "PROMISING"
  | "MIXED"
  | "WEAK"
  | "INSUFFICIENT_EVIDENCE";

export type BookType = "FICTION" | "NONFICTION" | string;

export type FictionSubtype =
  | "thriller"
  | "mystery"
  | "romance"
  | "fantasy"
  | "science fiction"
  | "horror"
  | "literary"
  | "historical"
  | "children"
  | "young adult"
  | "other"
  | string;

export type NonfictionSubtype =
  | "self-help"
  | "business"
  | "finance"
  | "productivity"
  | "health/wellness"
  | "history"
  | "biography/memoir"
  | "how-to"
  | "hobby"
  | "education"
  | "other"
  | string;

export type MarketRunType =
  | "BROAD_DISCOVERY"
  | "GENRE_DEEP_DIVE"
  | "CONCEPT_VALIDATION"
  | "COMPARABLE_RESEARCH"
  | "AUDIENCE_RESEARCH"
  | "TREND_REFRESH";

export type ConceptStatus =
  | "DISCOVERED"
  | "RESEARCHING"
  | "DRAFT_CONCEPT"
  | "NEEDS_INPUT"
  | "READY_FOR_REVIEW"
  | "SELECTED"
  | "REJECTED"
  | "DEFERRED"
  | "READY_FOR_AUTHOR_INTERVIEW";

export type MarketTiming =
  | "EVERGREEN"
  | "TIMELY"
  | "TREND_DEPENDENT"
  | "SEASONAL"
  | "UNKNOWN";

export type TrendShape =
  | "SHORT_TERM_SPIKE"
  | "SUSTAINED_TREND"
  | "SEASONAL"
  | "EVERGREEN"
  | "UNKNOWN";

export type SeriesPotential = "NONE" | "POSSIBLE" | "STRONG" | "UNKNOWN";

export type ComplexityBand = "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN";

export type TitleCollision =
  | "NO_OBVIOUS_COLLISION"
  | "COLLISION_FOUND"
  | "NOT_CHECKED";

export type OriginalityBand =
  | "CLEAR"
  | "CAUTION"
  | "HIGH_SIMILARITY"
  | "UNKNOWN";

export type LengthFeasibility =
  | "short"
  | "30k"
  | "50k"
  | "80k"
  | "100k+"
  | "UNKNOWN";

export type ComparableType =
  | "AUDIENCE_COMP"
  | "TONE_COMP"
  | "STRUCTURE_COMP"
  | "TOPIC_COMP"
  | "POSITIONING_COMP"
  | "COMMERCIAL_COMP";

export type DecisionKind =
  | "SELECTED"
  | "REJECTED"
  | "MODIFIED"
  | "DEFERRED"
  | "REFINED"
  | "APPROVED_FOR_AUTHOR_INTERVIEW";

export type ProvenanceRef = {
  evidenceId?: string;
  claimId?: string;
  source: string;
  retrievedAt?: string;
  freshness?: string;
  credibility?: ConfidenceBand | string;
  dataKind: EvidenceClass;
  note?: string;
};

export type BookDemandSignal = {
  id: string;
  createdAt: string;
  updatedAt: string;
  label: string;
  strength: SignalStrength;
  evidenceClass: EvidenceClass;
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
};

export type BookCompetitionSignal = {
  id: string;
  createdAt: string;
  updatedAt: string;
  level: CompetitionLevel;
  notes: string;
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
};

export type BookDifferentiation = {
  id: string;
  createdAt: string;
  updatedAt: string;
  whyThisBook: string;
  whyThisAudience: string;
  whyNow: string;
  whyThisAngle: string;
  howDifferent: string;
  strength: "STRONG" | "MODERATE" | "WEAK" | "UNKNOWN";
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
};

export type BookAudienceProfile = {
  id: string;
  createdAt: string;
  updatedAt: string;
  primaryAudience: string;
  secondaryAudience?: string;
  ageRange?: string;
  readerNeed: string;
  genreFamiliarity?: string;
  whyChoose: string;
  whatDisappoints: string;
  expectedPayoff: string;
  objections: string[];
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
};

export type BookComparable = {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  author?: string;
  publicationDate?: string;
  genreCategory?: string;
  whyComparable: string;
  similarityType: ComparableType;
  differences: string;
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
};

export type BookPositioning = {
  id: string;
  createdAt: string;
  updatedAt: string;
  category: string;
  promise: string;
  againstComps: string;
  uniqueWedge: string;
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
};

export type BookCommercialAssessment = {
  id: string;
  createdAt: string;
  updatedAt: string;
  band: AssessmentBand;
  demand: SignalStrength;
  competition: CompetitionLevel;
  differentiation: "STRONG" | "MODERATE" | "WEAK" | "UNKNOWN";
  audienceClarity: AssessmentBand;
  timeliness: MarketTiming;
  evergreenValue: AssessmentBand;
  seriesPotential: SeriesPotential;
  discoverability: AssessmentBand;
  credibilityBurden: ComplexityBand;
  productionComplexity: ComplexityBand;
  researchBurden: ComplexityBand;
  unitsSold: number | null; // null = UNKNOWN — never invent
  grossRevenue: number | null;
  royalties: number | null;
  conversionRate: number | null;
  marketShare: number | null;
  notes: string[];
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
};

export type BookCreativeAssessment = {
  id: string;
  createdAt: string;
  updatedAt: string;
  band: AssessmentBand;
  hook: AssessmentBand;
  conflictOrPromise: AssessmentBand;
  emotionalPotential: AssessmentBand;
  depth: AssessmentBand;
  characterOrIdeaPotential: AssessmentBand;
  sustainability: AssessmentBand;
  distinctiveness: AssessmentBand;
  repetitionRisk: AssessmentBand;
  seriesPotential: SeriesPotential;
  notes: string[];
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
};

export type BookConceptScore = {
  id: string;
  createdAt: string;
  updatedAt: string;
  overall: AssessmentBand;
  demand: SignalStrength;
  competition: CompetitionLevel;
  differentiation: "STRONG" | "MODERATE" | "WEAK" | "UNKNOWN";
  audienceClarity: AssessmentBand;
  creativeDepth: AssessmentBand;
  evidenceQuality: ConfidenceBand;
  dimensionsVisible: true;
  tradeoffNote?: string;
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
};

export type BookConceptVerification = {
  id: string;
  createdAt: string;
  updatedAt: string;
  ok: boolean;
  checks: Array<{ id: string; ok: boolean; detail: string }>;
  originality: OriginalityBand;
  fakeSalesDetected: boolean;
  manuscriptPathReached: boolean;
  publishPathReached: boolean;
  kdpActionAttempted: boolean;
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
};

export type FictionConceptExtras = {
  protagonistConcept?: string;
  goal?: string;
  stakes?: string;
  opposition?: string;
  setting?: string;
  coreConflict?: string;
  emotionalArc?: string;
  centralMystery?: string;
  possibleEndingDirection?: string;
  seriesOrStandalone?: "SERIES" | "STANDALONE" | "UNKNOWN";
};

export type NonfictionConceptExtras = {
  readerProblem?: string;
  promisedTransformation?: string;
  coreFrameworkConcept?: string;
  whyExistingInsufficient?: string;
  credibilityBurden?: string;
  evidenceBurden?: string;
  chapterDomainPossibilities?: string[];
  riskAreas?: string[];
  highStakesResearchRequired?: boolean;
};

export type ChildrensExtras = {
  ageBand?: string;
  readingLevel?: string;
  parentBuyerAudience?: string;
  educationalEmotionalGoal?: string;
  illustrationDependency?: ComplexityBand;
  formatRequirements?: string[];
};

export type BookConcept = {
  id: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  parentConceptId?: string;
  status: ConceptStatus;
  workingTitle: string;
  titleStatus: "WORKING_TITLE";
  titleCollision: TitleCollision;
  bookType: BookType;
  genre: string;
  subgenre?: string;
  oneSentenceHook: string;
  shortPitch: string;
  targetAudience: string;
  corePromise: string;
  centralConflictOrProblem: string;
  freshAngle: string;
  whyNow: string;
  marketEvidence: ProvenanceRef[];
  competitionEvidence: ProvenanceRef[];
  differentiation: BookDifferentiation;
  audience?: BookAudienceProfile;
  positioning?: BookPositioning;
  comparables: BookComparable[];
  demandSignals: BookDemandSignal[];
  competitionSignal: BookCompetitionSignal;
  commercial: BookCommercialAssessment;
  creative: BookCreativeAssessment;
  score: BookConceptScore;
  seriesPotential: SeriesPotential;
  crossMediaPotential?: string;
  marketTiming: MarketTiming;
  trendShape: TrendShape;
  lengthFeasibility: LengthFeasibility[];
  lengthWarning?: string;
  productionComplexity: ComplexityBand;
  originality: OriginalityBand;
  primaryRisks: string[];
  unknowns: string[];
  assumptions: string[];
  fiction?: FictionConceptExtras;
  nonfiction?: NonfictionConceptExtras;
  childrens?: ChildrensExtras;
  verification?: BookConceptVerification;
  michaelPreferencesApplied?: string[];
  source: EvidenceClass;
  provenance: ProvenanceRef[];
  confidence: ConfidenceBand;
  runId?: string;
};

export type BookMarketOpportunity = {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  bookType: BookType;
  genre: string;
  summary: string;
  demand: BookDemandSignal;
  competition: BookCompetitionSignal;
  differentiationNote: string;
  status: "DISCOVERED" | "RESEARCHING" | "READY_FOR_REVIEW" | "DEFERRED";
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  source: EvidenceClass;
};

export type BookMarketRun = {
  id: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  runType: MarketRunType;
  intent: string;
  hasSeedIdea: boolean;
  seedIdea?: string;
  mode: "fixture" | "live" | "mixed";
  freshness: "CURRENT" | "STALE" | "UNKNOWN";
  retrievedAt: string;
  opportunities: BookMarketOpportunity[];
  conceptIds: string[];
  researchRunIds: string[];
  trendNotes: string[];
  scoutNotes: string[];
  conflicts: string[];
  insufficientEvidence: string[];
  notes: string[];
  ok: boolean;
  verification: BookConceptVerification;
  source: EvidenceClass;
  provenance: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
  safety: {
    manuscriptDrafting: "DISABLED";
    autonomousPublishing: "DISABLED";
    kdpRetailerActions: "DISABLED";
    autonomousSpending: "DISABLED";
    productionDeployment: "DISABLED";
  };
};

export type BookConceptDecision = {
  id: string;
  createdAt: string;
  updatedAt: string;
  conceptId: string;
  version: number;
  decision: DecisionKind;
  reason: string;
  userFeedback?: string;
  executed: false;
  evidence: ProvenanceRef[];
  confidence: ConfidenceBand;
  unknowns: string[];
  assumptions: string[];
  status: string;
  source: EvidenceClass;
};

export type MichaelBookPreferences = {
  genrePreference?: string;
  themes?: string[];
  topics?: string[];
  tone?: string;
  desiredLength?: LengthFeasibility;
  fictionOrNonfiction?: BookType;
  seriesOrStandalone?: "SERIES" | "STANDALONE" | "EITHER";
  commercialGoal?: string;
  personalInterest?: string;
  topicsToAvoid?: string[];
  timeline?: string;
  comfortLevel?: string;
  youPick?: boolean;
};

export type SelectedBookConcept = {
  conceptId: string;
  selectedVersion: number;
  marketSummary: string;
  audience: string;
  positioning: string;
  hook: string;
  genre: string;
  bookType: BookType;
  risks: string[];
  unknowns: string[];
  michaelDecisions: BookConceptDecision[];
  evidenceRefs: ProvenanceRef[];
  targetLengthRange: LengthFeasibility[];
  seriesIntent: SeriesPotential;
  status: "READY_FOR_AUTHOR_INTERVIEW";
  createdAt: string;
  updatedAt: string;
  handoff: {
    nextStage: "AUTHOR_INTERVIEW_AND_BOOK_BLUEPRINT";
    manuscript: "DISABLED";
    bookBible: "NOT_YET";
    continuityEngine: "NOT_YET";
  };
};

/** Future analytics schema prep — populate only with real data */
export type BookAnalyticsMetricsPrep = {
  unitsSold: number | null;
  grossRevenue: number | null;
  royalties: number | null;
  refunds: number | null;
  reviewCount: number | null;
  rating: number | null;
  readThrough: number | null;
  seriesConversion: number | null;
  adSpend: number | null;
  attributedSales: number | null;
  note: "Stage 1 schema only — UNKNOWN until real retailer data exists";
};

export type BookFeedbackOutcomePrep = {
  expectationId?: string;
  sales: number | null;
  reviews: string | null;
  completion: number | null;
  returns: number | null;
  readerFeedback: string | null;
  conversion: number | null;
  seriesPerformance: string | null;
  note: "Stage 1 wires contract only — do not invent results";
};
