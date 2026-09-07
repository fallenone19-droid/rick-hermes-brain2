/**
 * Stage 11 — HistoricalReuseDecision (does not mutate original evidence).
 */
import type {
  FreshnessAssessment,
  HistoricalReuseDecision,
  HistoricalReuseDecisionKind,
  ResearchEvidence,
  ResearchPurpose,
  SourceCredibilityAssessment,
  EvidenceQualityAssessment,
} from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import { getFreshnessPolicy } from "@/lib/rick-research/freshness/policy";
import { assessEvidenceFreshness } from "@/lib/rick-research/freshness/assess";
import { inferResearchPurposeForFreshness } from "@/lib/rick-research/freshness/purpose";

export type DecideReuseOpts = {
  purpose?: ResearchPurpose;
  query?: string;
  currentDate?: string;
  sourceRunId?: string;
  freshness?: FreshnessAssessment;
  sourceCredibility?: SourceCredibilityAssessment;
  evidenceQuality?: EvidenceQualityAssessment;
  /** Live refresh capability available? */
  liveRefreshAvailable?: boolean;
};

export function decideHistoricalReuse(
  evidence: ResearchEvidence,
  opts: DecideReuseOpts = {},
): HistoricalReuseDecision {
  const purpose =
    opts.purpose ??
    inferResearchPurposeForFreshness(opts.query ?? evidence.query);
  const freshness =
    opts.freshness ??
    assessEvidenceFreshness(evidence, {
      purpose,
      query: opts.query,
      currentDate: opts.currentDate,
    });
  const policy = getFreshnessPolicy(purpose);
  const assessedAt = opts.currentDate ?? nowIso();
  const warnings: string[] = [...freshness.warnings];

  const kind = evidence.metadata?.evidenceKind;
  const snippetOnly =
    kind === "SEARCH_RESULT" || Boolean(evidence.metadata?.searchSnippet);

  let decision: HistoricalReuseDecisionKind = "UNKNOWN";
  let reason = "Insufficient information for reuse decision.";

  // FIXTURE: never reuse as live current support
  if (evidence.dataKind === "FIXTURE") {
    decision = "DO_NOT_REUSE";
    reason = "FIXTURE evidence must not be reused as live/current research support.";
  } else if (freshness.freshnessClass === "TIMELESS" && purpose === "HISTORICAL") {
    decision = "REUSE";
    reason = "TIMELESS historical fact suitable for historical question (HEURISTIC).";
  } else if (
    freshness.freshnessClass === "TIMELESS" &&
    (purpose === "PRICING" || purpose === "POLICY" || purpose === "TREND")
  ) {
    // Timeless founding facts aren't pricing — if purpose is current-sensitive, still refresh
    decision = "REFRESH_REQUIRED";
    reason = `Purpose ${purpose} requires current verification even if some facts look timeless.`;
  } else if (purpose === "HISTORICAL") {
    if (freshness.freshnessClass === "STALE" || freshness.freshnessClass === "AGING") {
      decision = "REUSE_WITH_WARNING";
      reason =
        "Historical background reuse allowed; age should remain visible (HEURISTIC).";
    } else {
      decision = "REUSE";
      reason = "Suitable for historical/background purpose (HEURISTIC).";
    }
  } else if (
    purpose === "PRICING" ||
    purpose === "POLICY" ||
    purpose === "TREND" ||
    purpose === "PRODUCT_FEATURE"
  ) {
    const age = freshness.ageMs ?? freshness.publishedAgeMs;
    const refreshAfter = policy.refreshRequiredAfterMs;
    if (
      freshness.freshnessClass === "STALE" ||
      (refreshAfter != null && age != null && age > refreshAfter)
    ) {
      decision = "REFRESH_REQUIRED";
      reason = `${purpose} evidence is too old for current questions (HEURISTIC). Refresh required before treating as current.`;
    } else if (freshness.freshnessClass === "AGING") {
      decision = "REUSE_WITH_WARNING";
      reason = `${purpose} evidence is aging — reuse only with explicit date qualification (HEURISTIC).`;
    } else if (freshness.freshnessClass === "FRESH") {
      decision = snippetOnly ? "REUSE_WITH_WARNING" : "REUSE";
      reason = snippetOnly
        ? "Fresh but snippet-only — prefer page verification (HEURISTIC)."
        : `${purpose} evidence within fresh window (HEURISTIC).`;
    } else {
      decision = "REFRESH_REQUIRED";
      reason = `Freshness UNKNOWN for ${purpose} — refresh before claiming current (HEURISTIC).`;
    }
  } else if (purpose === "CUSTOMER_PAIN") {
    if (freshness.freshnessClass === "STALE") {
      decision = "REUSE_WITH_WARNING";
      reason =
        "Older community/pain evidence may show historical patterns, not current prevalence (HEURISTIC).";
    } else {
      decision = "REUSE_WITH_WARNING";
      reason = "Community evidence reusable with anecdotal/age caveat (HEURISTIC).";
    }
  } else {
    // GENERAL / MARKET_SIZE
    if (freshness.freshnessClass === "STALE") {
      decision = "REFRESH_REQUIRED";
      reason = `Stale for ${purpose}; refresh preferred for current claims (HEURISTIC).`;
    } else if (freshness.freshnessClass === "AGING") {
      decision = "REUSE_WITH_WARNING";
      reason = `Aging for ${purpose}; date-qualify if reused (HEURISTIC).`;
    } else if (freshness.freshnessClass === "FRESH") {
      decision = "REUSE";
      reason = `Acceptable freshness for ${purpose} (HEURISTIC).`;
    } else {
      decision = "UNKNOWN";
      reason = "Freshness unknown — reuse only with caution.";
    }
  }

  if (snippetOnly && decision === "REUSE") {
    decision = "REUSE_WITH_WARNING";
    reason +=
      " Historical support is search-snippet only and was never page-verified.";
  }

  if (
    decision === "REFRESH_REQUIRED" &&
    opts.liveRefreshAvailable === false
  ) {
    reason +=
      " Live refresh currently unavailable — do not present as current; surface UNKNOWN/current-unverified.";
  }

  // Low credibility does not auto DO_NOT_REUSE for Stage 11 — pass forward for Stage 12
  void warnings;
  void opts.sourceCredibility;
  void opts.evidenceQuality;

  return {
    id: newResearchId("reuse"),
    evidenceId: evidence.id,
    sourceRunId: opts.sourceRunId,
    decision,
    reason,
    assessedAt,
    purpose,
    freshnessClass: freshness.freshnessClass,
  };
}
