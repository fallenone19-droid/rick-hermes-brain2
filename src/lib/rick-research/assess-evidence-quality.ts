/**
 * Stage 5 — evidence quality assessment (deterministic HEURISTIC).
 * Separate from source credibility. Does not mutate raw evidence.
 */
import type {
  CredibilityBand,
  CredibilityContext,
  CredibilityPurpose,
  EvidenceQualityAssessment,
  EvidenceScore,
  ResearchEvidence,
} from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import {
  bandFromOverall,
  inferCredibilityPurpose,
} from "@/lib/rick-research/assess-credibility";

function h(value: number, explanation: string): EvidenceScore {
  const v = Math.max(0, Math.min(1, Math.round(value * 100) / 100));
  return { value: v, basis: "HEURISTIC", explanation };
}

export function assessEvidenceQuality(
  ev: ResearchEvidence,
  ctx: CredibilityContext = {},
): EvidenceQualityAssessment {
  const purpose = inferCredibilityPurpose(ctx.query ?? ev.query, ctx.purpose);
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const warnings: string[] = [];

  const kind = ev.metadata?.evidenceKind;
  const isSearch = kind === "SEARCH_RESULT" || (!!ev.metadata?.searchProvider && kind !== "PAGE_CONTENT");
  const isPage = kind === "PAGE_CONTENT";
  const text = (ev.rawEvidence ?? ev.excerpt ?? "").trim();
  const len = text.length;

  // --- Directness ---
  let directness = 0.4;
  if (isSearch) {
    directness = 0.25;
    warnings.push("SEARCH_SNIPPET_NOT_PAGE_VERIFIED");
    weaknesses.push(
      "Search snippet is not page-verified — weaker directness than fetched page content",
    );
  } else if (isPage) {
    directness = 0.75;
    strengths.push("Page actually retrieved — stronger directness than a search snippet");
    // Fetched ≠ true
    warnings.push("FETCHED_PAGE_NOT_AUTOMATICALLY_TRUE");
  } else if (ev.dataKind === "FIXTURE") {
    directness = 0.35;
    warnings.push("Fixture evidence — not a live page retrieval");
  } else if (ev.sourceType === "user" || ev.dataKind === "ESTIMATE") {
    directness = 0.5;
    strengths.push("User-supplied notes are direct for Michael's stated context");
    warnings.push("Not live web evidence");
  }

  if (purpose === "PRICING" || purpose === "POLICY" || purpose === "PRODUCT_FEATURE") {
    if (isPage) directness = Math.min(1, directness + 0.05);
  }

  // --- Specificity ---
  let specificity = 0.35;
  if (/\d/.test(text) || /\$|fee|%|http/i.test(text)) {
    specificity = 0.6;
    strengths.push("Contains specific numbers, fees, or links");
  }
  if (len > 800) specificity = Math.min(1, specificity + 0.15);
  if (len < 80) {
    specificity = Math.min(specificity, 0.3);
    weaknesses.push("Very short excerpt — low specificity");
  }
  if (isSearch) specificity = Math.min(specificity, 0.45);

  // --- Completeness ---
  let completeness = 0.35;
  if (isPage && len >= 400) {
    completeness = 0.7;
    strengths.push("Fetched page provides substantial extracted text");
  } else if (isPage && len >= 80) {
    completeness = 0.55;
  } else if (isSearch) {
    completeness = 0.25;
    weaknesses.push("Snippet-only completeness is inherently limited");
  }
  if (ev.metadata?.truncated === true) {
    completeness = Math.max(0.2, completeness - 0.15);
    warnings.push("Extracted text was truncated");
  }

  // --- Verifiability ---
  let verifiability = 0.35;
  if (isPage && ev.url) {
    verifiability = 0.7;
    strengths.push("URL retained for re-fetch / citation");
  } else if (isSearch && ev.url) {
    verifiability = 0.4;
    weaknesses.push("URL known but page body not verified in this evidence object");
  } else if (!ev.url) {
    verifiability = 0.2;
    weaknesses.push("No destination URL — harder to verify");
  }
  if (ev.dataKind === "LIVE" && ev.retrievedAt) {
    verifiability = Math.min(1, verifiability + 0.05);
  }
  // Still not automatically true when fetched
  if (isPage) {
    weaknesses.push("Fetched content still requires corroboration for contested claims");
  }

  const overallValue =
    directness * 0.32 +
    specificity * 0.22 +
    completeness * 0.22 +
    verifiability * 0.24;

  const band: CredibilityBand = bandFromOverall(overallValue);

  return {
    id: newResearchId("assess"),
    evidenceId: ev.id,
    directness: h(directness, isSearch ? "Search snippet directness" : "Evidence directness"),
    specificity: h(specificity, "Specificity of extracted/snippet text"),
    completeness: h(completeness, "Completeness relative to evidence kind"),
    verifiability: h(verifiability, "Verifiability via URL/retrieval provenance"),
    overall: h(
      overallValue,
      `Weighted HEURISTIC evidence quality for purpose=${purpose}; band=${band}`,
    ),
    band,
    purpose,
    strengths,
    weaknesses,
    warnings,
    assessedAt: nowIso(),
  };
}

export function formatEvidenceQualityAssessment(
  a: EvidenceQualityAssessment,
): string {
  return [
    `Evidence quality: ${a.band}`,
    `Purpose: ${a.purpose}`,
    `Overall (HEURISTIC 0–1): ${a.overall.value.toFixed(2)}`,
    a.strengths.length ? `Strengths:\n${a.strengths.map((s) => `- ${s}`).join("\n")}` : null,
    a.weaknesses.length
      ? `Weaknesses:\n${a.weaknesses.map((s) => `- ${s}`).join("\n")}`
      : null,
    a.warnings.length ? `Warnings:\n${a.warnings.map((s) => `- ${s}`).join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}
