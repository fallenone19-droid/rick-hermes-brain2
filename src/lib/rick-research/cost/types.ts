/**
 * Research Cost Optimization Stage 1 — types.
 * Cheapest reliable tier first; Brave remains for discovery.
 */
export type ResearchAccessMode =
  | "DISCOVERY"
  | "MONITORING"
  | "VERIFICATION"
  | "REFRESH"
  | "AUTO";

export type ResearchAccessTier =
  | "TIER_0_CACHE"
  | "TIER_1_KNOWN_URL"
  | "TIER_2_BRAVE_DISCOVERY"
  | "TIER_3_PAGE_FETCH"
  | "TIER_4_LIGHTWEIGHT_BROWSER"
  | "TIER_5_FULL_BROWSER";

export type EscalationReason =
  | "CACHE_MISS"
  | "CACHE_STALE"
  | "KNOWN_SOURCE_MISSING"
  | "DISCOVERY_REQUIRED"
  | "FETCH_EMPTY"
  | "JS_REQUIRED"
  | "EVIDENCE_INSUFFICIENT"
  | "QUALITY_OVERRIDE"
  | "BROWSER_UNAVAILABLE"
  | "BUDGET_EXHAUSTED";

export type RouteDecision = {
  id: string;
  at: string;
  mode: ResearchAccessMode;
  selectedTier: ResearchAccessTier;
  reason: string;
  escalationReason?: EscalationReason;
  fallbackTier?: ResearchAccessTier;
  braveUsed: boolean;
  cacheHit: boolean;
  knownUrlFetch: boolean;
  budgetNote?: string;
};

export type ResearchCostAccounting = {
  cacheHits: number;
  knownUrlFetches: number;
  braveRequests: number;
  pageFetches: number;
  browserRenders: number;
  bytesDownloaded: number;
  rawTextCharacters: number;
  cleanTextCharacters: number;
  chunksCreated: number;
  chunksSentToModel: number;
  estimatedTokensSaved?: number;
  tokenEstimateMethodology?: string;
  braveRequestsAvoided: number;
  unchangedSourceSkips: number;
  attributedTo?: {
    researchRunId?: string;
    trendProfileId?: string;
    scoutRunId?: string;
    opportunityId?: string;
    projectId?: string;
  };
};

export type KnownSourceAuthority =
  | "OFFICIAL"
  | "GOVERNMENT"
  | "VENDOR"
  | "PLATFORM_POLICY"
  | "DOCUMENTATION"
  | "COMPETITOR"
  | "COMMUNITY"
  | "OTHER";

export type KnownSourceRecord = {
  sourceId: string;
  domain: string;
  sourceType: string;
  authorityClass: KnownSourceAuthority;
  knownUrls: string[];
  topics: string[];
  refreshPolicyDays?: number;
  lastSuccessfulFetch?: string;
  notes?: string;
};

export type SourceCacheEntry = {
  url: string;
  canonicalUrl: string;
  retrievedAt: string;
  contentHash: string;
  normalizedContentHash: string;
  etag?: string;
  lastModified?: string;
  cleanText: string;
  title?: string;
  status: "OK" | "UNCHANGED_304" | "JS_REQUIRED" | "FAILED";
  httpStatus?: number;
  bytesDownloaded: number;
  sourceId?: string;
};

export type ContentChangeKind =
  | "RAW_CHANGED"
  | "CONTENT_UNCHANGED"
  | "MEANINGFUL_CONTENT_CHANGED"
  | "UNCHANGED"
  | "FIRST_SEEN";

export type NegativeCacheReason =
  | "ROBOTS_BLOCKED"
  | "AUTH_REQUIRED"
  | "JS_REQUIRED"
  | "REMOVED"
  | "REPEATED_403"
  | "BODY_TOO_LARGE"
  | "UNSUPPORTED_MIME"
  | "NETWORK_ERROR";

export type NegativeCacheEntry = {
  url: string;
  reason: NegativeCacheReason;
  firstSeenAt: string;
  lastSeenAt: string;
  hits: number;
  coolUntil: string;
};

export type TextChunk = {
  id: string;
  sourceUrl: string;
  sourceId: string;
  evidenceId?: string;
  heading?: string;
  index: number;
  text: string;
  publishedAt?: string;
  score?: number;
  runId?: string;
};

export type ModelFacingBundle = {
  chunks: TextChunk[];
  totalCleanChars: number;
  selectedChars: number;
  truncated: boolean;
  methodology: string;
};

export type AccessRouterResult = {
  mode: ResearchAccessMode;
  decisions: RouteDecision[];
  accounting: ResearchCostAccounting;
  reuseEvidence: import("@/lib/rick-research/types").ResearchEvidence[];
  reuseRunIds: string[];
  historicalReuseDecisions: import("@/lib/rick-research/types").HistoricalReuseDecision[];
  reusedEvidenceRefs: import("@/lib/rick-research/types").ReusedEvidenceReference[];
  knownUrlsToFetch: string[];
  skipBrave: boolean;
  skipBraveReason?: string;
  needDiscovery: boolean;
  sufficientFromCache: boolean;
  changeOutcomes: Array<{
    url: string;
    kind: ContentChangeKind;
    oldHash?: string;
    newHash?: string;
  }>;
  warnings: string[];
  modelFacing?: ModelFacingBundle;
};

export type CostDashboardSnapshot = {
  at: string;
  researchRequestsToday: number;
  cacheHitRate: number | null;
  knownSourceFetches: number;
  braveSearches: number;
  braveRequestsAvoided: number;
  pageFetches: number;
  browserEscalations: number;
  estimatedModelTextReductionChars: number;
  providerFailures: number;
  note: string;
};

export const DEFAULT_CHUNK_LIMITS = {
  maxRelevantChunks: 8,
  maxCharacters: 12_000,
  maxTokensEstimate: 3_000,
} as const;

/** Rough chars→tokens estimate (documented methodology). */
export function estimateTokensFromChars(chars: number): number {
  return Math.ceil(chars / 4);
}
