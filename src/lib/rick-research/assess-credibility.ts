/**
 * Stage 5 — contextual source credibility assessment (deterministic HEURISTIC).
 * Separate from evidence-quality assessment.
 */
import type {
  CredibilityBand,
  CredibilityContext,
  CredibilityPurpose,
  EvidenceScore,
  ResearchEvidence,
  SourceCredibilityAssessment,
  SourceClass,
} from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import {
  classifySource,
  hostFromEvidence,
  isCommunityClass,
  officialPlatformIdForHost,
} from "@/lib/rick-research/source-classify";

function h(value: number, explanation: string): EvidenceScore {
  const v = Math.max(0, Math.min(1, Math.round(value * 100) / 100));
  return { value: v, basis: "HEURISTIC", explanation };
}

export function bandFromOverall(value: number): CredibilityBand {
  if (!Number.isFinite(value)) return "UNKNOWN";
  if (value >= 0.72) return "HIGH";
  if (value >= 0.45) return "MEDIUM";
  if (value > 0) return "LOW";
  return "UNKNOWN";
}

export function inferCredibilityPurpose(
  query?: string,
  explicit?: CredibilityPurpose,
): CredibilityPurpose {
  if (explicit) return explicit;
  const q = (query ?? "").toLowerCase();
  if (/fee|pricing|price|cost|\$|subscription|plan costs/i.test(q)) return "PRICING";
  if (/policy|policies|require|monetization rule|terms of service|tos|guidelines/i.test(q))
    return "POLICY";
  if (/hate|frustrat|complaint|pain|review|sentiment|like|dislike/i.test(q))
    return "CUSTOMER_PAIN";
  if (/market size|tam|revenue|how much money|will .* make/i.test(q)) return "MARKET_SIZE";
  if (/quality|work well|actually work|worth buying|best product/i.test(q))
    return "PRODUCT_QUALITY";
  if (/feature|specification|specs|what does .* offer/i.test(q)) return "PRODUCT_FEATURE";
  if (/trend|trending|current|right now|202[4-9]|this year/i.test(q)) return "TREND";
  return "GENERAL";
}

function daysBetween(isoA: string, isoB: string): number | undefined {
  const a = Date.parse(isoA);
  const b = Date.parse(isoB);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined;
  return Math.abs(a - b) / (1000 * 60 * 60 * 24);
}

export function assessSourceCredibility(
  ev: ResearchEvidence,
  ctx: CredibilityContext = {},
): SourceCredibilityAssessment {
  const purpose = inferCredibilityPurpose(ctx.query ?? ev.query, ctx.purpose);
  const host = hostFromEvidence(ev);
  const officialId = officialPlatformIdForHost(host);
  const sourceClass = classifySource(ev, {
    officialPlatformId: officialId,
    registryKind:
      ev.dataKind === "FIXTURE"
        ? "fixture"
        : ev.sourceType === "user"
          ? "manual"
          : undefined,
  });

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const warnings: string[] = [];
  const now = ctx.currentDate ?? nowIso();

  // --- Authority (contextual) ---
  let authority = 0.35;
  if (sourceClass === "GOVERNMENT") {
    authority = purpose === "POLICY" || purpose === "GENERAL" ? 0.9 : 0.7;
    strengths.push("Government / .gov domain — strong topical authority for regulations");
  } else if (sourceClass === "PRIMARY_OFFICIAL") {
    if (purpose === "POLICY" || purpose === "PRICING" || purpose === "PRODUCT_FEATURE") {
      authority = 0.92;
      strengths.push(
        `Primary official source (${host ?? "known platform"}) — high authority for ${purpose}`,
      );
    } else if (purpose === "PRODUCT_QUALITY" || purpose === "CUSTOMER_PAIN") {
      authority = 0.45;
      weaknesses.push(
        `Official site is weak authority for independent ${purpose.toLowerCase().replace("_", " ")} claims`,
      );
    } else if (purpose === "MARKET_SIZE") {
      authority = 0.4;
      weaknesses.push("Official marketing is weak authority for market-size projections");
    } else {
      authority = 0.75;
      strengths.push("Primary official source for its own domain");
    }
  } else if (sourceClass === "ACADEMIC") {
    authority = purpose === "MARKET_SIZE" || purpose === "GENERAL" ? 0.75 : 0.65;
    strengths.push(".edu host — may be educational/academic; treat conservatively");
  } else if (sourceClass === "MAJOR_NEWS") {
    authority = purpose === "TREND" || purpose === "GENERAL" ? 0.7 : 0.55;
    strengths.push("Major news domain heuristic");
  } else if (isCommunityClass(sourceClass)) {
    if (purpose === "CUSTOMER_PAIN") {
      authority = 0.55;
      strengths.push(
        "Community/forum source — potentially useful firsthand evidence for customer pain",
      );
    } else if (purpose === "POLICY" || purpose === "PRICING") {
      authority = 0.2;
      weaknesses.push(
        "Community discussion is weak authority for official policy or fee schedules",
      );
    } else if (purpose === "PRODUCT_QUALITY") {
      authority = 0.45;
      strengths.push("Community may offer firsthand product experience (anecdotal)");
    } else {
      authority = 0.35;
      weaknesses.push("Community source — limited authority for this purpose");
    }
  } else if (sourceClass === "COMPANY") {
    if (purpose === "PRODUCT_FEATURE" || purpose === "PRICING") {
      authority = 0.8;
      strengths.push("Company site — strong for its own features/pricing");
    } else if (purpose === "PRODUCT_QUALITY") {
      authority = 0.35;
      weaknesses.push("Company site lacks independence for product-quality claims");
    } else if (purpose === "CUSTOMER_PAIN") {
      authority = 0.25;
      weaknesses.push("Company marketing is poor evidence of customer frustration");
    } else {
      authority = 0.5;
    }
  } else if (sourceClass === "MARKETPLACE") {
    authority = purpose === "PRICING" || purpose === "PRODUCT_FEATURE" ? 0.7 : 0.45;
  } else if (sourceClass === "BLOG") {
    authority = purpose === "TREND" ? 0.4 : 0.3;
    weaknesses.push("Blog — typically lower authority; corroborate important claims");
  } else if (sourceClass === "USER_SUPPLIED") {
    authority = 0.55;
    strengths.push("User-supplied notes — ESTIMATE, not live web verification");
    warnings.push("USER_SUPPLIED — not treated as live web evidence");
  } else if (sourceClass === "INTERNAL_FIXTURE") {
    authority = 0.3;
    warnings.push("INTERNAL_FIXTURE — offline pattern notes, not live market proof");
  } else if (sourceClass === "UNKNOWN") {
    authority = 0.3;
    warnings.push("Source class UNKNOWN — do not invent prestige");
  }

  // --- Topical relevance ---
  let topical = 0.45;
  const q = (ctx.query ?? ev.query ?? "").toLowerCase();
  const blob = `${ev.title ?? ""} ${ev.excerpt ?? ""} ${ev.sourceName}`.toLowerCase();
  if (q) {
    const tokens = q
      .replace(/[^\w\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 3)
      .slice(0, 8);
    const hits = tokens.filter((t) => blob.includes(t)).length;
    topical = tokens.length ? Math.min(0.95, 0.25 + hits / tokens.length) : 0.45;
  }
  if (ev.metadata?.evidenceKind === "PAGE_CONTENT") {
    topical = Math.min(1, topical + 0.08);
    strengths.push("Fetched page content available for topical matching");
  }
  if (topical >= 0.6) strengths.push("Topical relevance appears aligned with the query");
  else weaknesses.push("Topical relevance is limited relative to the research question");

  // --- Freshness (contextual; never invent publishedAt) ---
  let freshness = 0.5;
  const publishedAt = ev.publishedAt;
  if (!publishedAt) {
    freshness = 0.45;
    warnings.push("No publication date available — freshness uncertain (not fabricated)");
  } else {
    const ageDays = daysBetween(publishedAt, now);
    if (ageDays != null) {
      if (purpose === "TREND" || purpose === "PRICING") {
        if (ageDays <= 90) {
          freshness = 0.9;
          strengths.push("Recent publishedAt relative to pricing/trend need");
        } else if (ageDays <= 365) {
          freshness = 0.55;
          weaknesses.push("Published date is aging for TREND/PRICING purposes");
        } else {
          freshness = 0.2;
          weaknesses.push("Several years old — weak freshness for TREND/PRICING");
        }
      } else if (purpose === "POLICY") {
        freshness = ageDays <= 730 ? 0.75 : 0.45;
      } else if (purpose === "GENERAL" || purpose === "PRODUCT_FEATURE") {
        // Historical/background — older may remain useful
        freshness = ageDays <= 3650 ? 0.7 : 0.5;
        if (ageDays > 365) {
          strengths.push(
            "Age alone does not invalidate general/background or feature documentation",
          );
        }
      } else {
        freshness = ageDays <= 365 ? 0.7 : 0.4;
      }
    }
  }
  // retrievedAt is known for LIVE — mild freshness boost for retrieval currency
  if (ev.dataKind === "LIVE" && ev.retrievedAt) {
    freshness = Math.min(1, freshness + 0.05);
  }

  // --- Independence ---
  let independence = 0.55;
  if (sourceClass === "PRIMARY_OFFICIAL" || sourceClass === "COMPANY") {
    if (purpose === "PRICING" || purpose === "PRODUCT_FEATURE" || purpose === "POLICY") {
      independence = 0.7;
      strengths.push(
        "Independence less critical — source is primary for its own fees/features/policy",
      );
    } else if (purpose === "PRODUCT_QUALITY" || purpose === "CUSTOMER_PAIN") {
      independence = 0.15;
      weaknesses.push("Low independence for quality/sentiment — vendor-controlled narrative");
    } else {
      independence = 0.35;
      weaknesses.push("Vendor-controlled source — limited independence");
    }
  } else if (isCommunityClass(sourceClass)) {
    independence = purpose === "CUSTOMER_PAIN" ? 0.7 : 0.55;
    if (purpose === "CUSTOMER_PAIN") {
      strengths.push("Community voices are relatively independent of vendor marketing");
    }
  } else if (sourceClass === "MAJOR_NEWS" || sourceClass === "ACADEMIC") {
    independence = 0.7;
  }

  // --- Commercial bias risk (higher value = more risk) ---
  let commercialBias = 0.35;
  if (sourceClass === "COMPANY" || sourceClass === "PRIMARY_OFFICIAL") {
    if (purpose === "PRODUCT_QUALITY" || purpose === "CUSTOMER_PAIN" || purpose === "MARKET_SIZE") {
      commercialBias = 0.85;
      warnings.push("Commercial bias risk elevated for non-primary evaluative claims");
    } else {
      commercialBias = 0.4;
    }
  } else if (sourceClass === "BLOG" || sourceClass === "AGGREGATOR") {
    commercialBias = 0.65;
    warnings.push("Possible affiliate/sponsored bias on blogs and aggregators");
  } else if (sourceClass === "MARKETPLACE") {
    commercialBias = 0.5;
  } else if (isCommunityClass(sourceClass)) {
    commercialBias = 0.3;
  }

  // --- Evidence transparency (source-level signals) ---
  let transparency = 0.4;
  const text = `${ev.rawEvidence ?? ""} ${ev.excerpt ?? ""}`;
  if (/https?:\/\//i.test(text) || /source:|according to|methodology|dataset/i.test(text)) {
    transparency = 0.65;
    strengths.push("Text shows links or methodological cues");
  }
  if (/studies show|experts say|many people|reportedly/i.test(text) && !/https?:\/\//i.test(text)) {
    transparency = Math.min(transparency, 0.3);
    weaknesses.push("Vague attribution without clear sources");
  }
  if (ev.metadata?.evidenceKind === "SEARCH_RESULT") {
    transparency = Math.min(transparency, 0.35);
  }
  if (ev.metadata?.evidenceKind === "PAGE_CONTENT") {
    transparency = Math.min(1, transparency + 0.1);
  }

  // Overall — commercialBiasRisk is inverted for contribution
  const overallValue =
    authority * 0.28 +
    topical * 0.22 +
    freshness * 0.12 +
    independence * 0.16 +
    transparency * 0.12 +
    (1 - commercialBias) * 0.1;

  const band = bandFromOverall(overallValue);

  return {
    id: newResearchId("assess"),
    sourceId:
      typeof ev.metadata?.pageFetchSourceId === "string"
        ? ev.metadata.pageFetchSourceId
        : typeof ev.metadata?.searchProviderSourceId === "string"
          ? ev.metadata.searchProviderSourceId
          : typeof ev.metadata?.legacySourceId === "string"
            ? ev.metadata.legacySourceId
            : undefined,
    evidenceId: ev.id,
    authority: h(authority, `Authority for purpose=${purpose}`),
    topicalRelevance: h(topical, "Query/token overlap heuristic"),
    freshness: h(freshness, "Contextual freshness from publishedAt/retrievedAt"),
    independence: h(independence, `Independence for purpose=${purpose}`),
    evidenceTransparency: h(transparency, "Transparency cues in evidence text"),
    commercialBiasRisk: h(commercialBias, "Higher = more commercial-bias risk"),
    overall: h(
      overallValue,
      `Weighted HEURISTIC overall for purpose=${purpose}; band=${band}`,
    ),
    band,
    sourceClass,
    purpose,
    strengths,
    weaknesses,
    warnings,
    assessedAt: nowIso(),
  };
}

export function formatCredibilityAssessment(
  a: SourceCredibilityAssessment,
): string {
  return [
    `Credibility: ${a.band}`,
    `Source class: ${a.sourceClass}`,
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
