/**
 * Stage 11 — FreshnessAssessment (beside evidence; does not mutate dataKind).
 */
import type {
  EvidenceScore,
  FreshnessAssessment,
  FreshnessBasis,
  FreshnessClass,
  ResearchEvidence,
  ResearchPurpose,
} from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import { getFreshnessPolicy, msToDays } from "@/lib/rick-research/freshness/policy";
import { inferResearchPurposeForFreshness } from "@/lib/rick-research/freshness/purpose";

function h(value: number, explanation: string): EvidenceScore {
  const v = Math.max(0, Math.min(1, Math.round(value * 100) / 100));
  return { value: v, basis: "HEURISTIC", explanation };
}

export type AssessFreshnessOpts = {
  purpose?: ResearchPurpose;
  query?: string;
  /** Injectable clock — ISO string. Defaults to now. */
  currentDate?: string;
  /** Force TIMELESS when evidence text clearly is a founding/historical fact. */
  forceTimeless?: boolean;
};

function parseMs(iso?: string): number | undefined {
  if (!iso) return undefined;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : undefined;
}

/** Heuristic: founding / launch / "was founded" style timeless facts. */
export function looksTimelessFact(text: string): boolean {
  return /\b(founded|launched|established|born|invented|created in)\b/i.test(text) &&
    /\b(19|20)\d{2}\b/.test(text);
}

export function assessEvidenceFreshness(
  evidence: ResearchEvidence,
  opts: AssessFreshnessOpts = {},
): FreshnessAssessment {
  const purpose =
    opts.purpose ??
    inferResearchPurposeForFreshness(opts.query ?? evidence.query);
  const policy = getFreshnessPolicy(purpose);
  const currentDate = opts.currentDate ?? nowIso();
  const nowMs = parseMs(currentDate) ?? Date.now();
  const retrievedMs = parseMs(evidence.retrievedAt);
  const publishedMs = parseMs(evidence.publishedAt);

  const warnings: string[] = [];
  let basis: FreshnessBasis = "UNKNOWN";
  let ageMs: number | undefined;
  let publishedAgeMs: number | undefined;

  if (retrievedMs != null) {
    ageMs = Math.max(0, nowMs - retrievedMs);
    basis = "RETRIEVED_AT";
  }
  if (publishedMs != null) {
    publishedAgeMs = Math.max(0, nowMs - publishedMs);
    basis = retrievedMs != null ? "BOTH" : "PUBLISHED_AT";
  } else if (retrievedMs == null) {
    warnings.push("No retrievedAt or publishedAt — freshness UNKNOWN (publication date not invented)");
  }

  // Primary age for class: prefer published when known for source freshness,
  // but retrievedAt always matters for reuse age.
  const primaryAge =
    purpose === "TREND" || purpose === "PRICING" || purpose === "POLICY"
      ? ageMs ?? publishedAgeMs
      : publishedAgeMs ?? ageMs;

  const text = `${evidence.excerpt ?? ""} ${evidence.rawEvidence ?? ""} ${evidence.title ?? ""}`;
  const timeless =
    opts.forceTimeless === true ||
    (policy.timeless === true && looksTimelessFact(text)) ||
    (purpose === "HISTORICAL" && looksTimelessFact(text));

  let freshnessClass: FreshnessClass = "UNKNOWN";
  let explanation = "Insufficient date information for freshness classification.";

  if (timeless) {
    freshnessClass = "TIMELESS";
    explanation =
      "Assessed as TIMELESS historical/founding fact for this purpose (HEURISTIC). Retrieval age does not force refresh.";
  } else if (primaryAge == null) {
    freshnessClass = "UNKNOWN";
  } else {
    const freshFor = policy.freshForMs ?? 60 * 24 * 60 * 60 * 1000;
    const agingFor = policy.agingForMs ?? 180 * 24 * 60 * 60 * 1000;
    if (primaryAge <= freshFor) {
      freshnessClass = "FRESH";
      explanation = `Age ~${msToDays(primaryAge)} days is within fresh window for ${purpose} (HEURISTIC policy).`;
    } else if (primaryAge <= agingFor) {
      freshnessClass = "AGING";
      explanation = `Age ~${msToDays(primaryAge)} days is aging for ${purpose} (HEURISTIC policy).`;
    } else {
      freshnessClass = "STALE";
      explanation = `Age ~${msToDays(primaryAge)} days is stale for ${purpose} (HEURISTIC policy).`;
    }
  }

  const kind = evidence.metadata?.evidenceKind;
  if (kind === "SEARCH_RESULT" || evidence.metadata?.searchSnippet) {
    warnings.push(
      "SEARCH_SNIPPET_NOT_PAGE_VERIFIED — historical snippet-only support is weak",
    );
  }

  // Score is HEURISTIC band mapping — not percent-truth
  const scoreMap: Record<FreshnessClass, number> = {
    FRESH: 0.85,
    AGING: 0.55,
    STALE: 0.2,
    TIMELESS: 0.9,
    UNKNOWN: 0.35,
  };

  return {
    id: newResearchId("fresh"),
    evidenceId: evidence.id,
    assessedAt: currentDate,
    ageMs,
    publishedAgeMs,
    freshnessClass,
    basis,
    purpose,
    score: h(scoreMap[freshnessClass], `Freshness class ${freshnessClass} (HEURISTIC)`),
    warnings,
    explanation,
  };
}
