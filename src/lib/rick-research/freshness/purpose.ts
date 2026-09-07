/**
 * Stage 11 — purpose inference for freshness/reuse (includes HISTORICAL).
 */
import type { ResearchPurpose } from "@/lib/rick-research/types";
import { inferCredibilityPurpose } from "@/lib/rick-research/assess-credibility";

export function inferResearchPurposeForFreshness(
  query?: string,
  explicit?: ResearchPurpose,
): ResearchPurpose {
  if (explicit) return explicit;
  const q = (query ?? "").toLowerCase();
  if (
    /\b(when (was|were)|founded|history of|historical|launched in|established)\b/i.test(
      q,
    )
  ) {
    return "HISTORICAL";
  }
  if (/\b(background|past|previously|over time|evolution of)\b/i.test(q)) {
    return "HISTORICAL";
  }
  // Stage 5 purposes (no HISTORICAL there)
  return inferCredibilityPurpose(query);
}
