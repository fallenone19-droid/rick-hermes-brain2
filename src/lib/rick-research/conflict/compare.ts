/**
 * Stage 12 — claim comparability / scope normalization (deterministic).
 */
import type {
  ClaimComparison,
  ClaimCategory,
  ResearchClaim,
} from "@/lib/rick-research/types";

export type ClaimScopeHints = {
  region?: string;
  planTier?: string;
  currency?: string;
  unit?: string;
  timeframe?: string;
  billingPeriod?: string;
  eventType?: string;
  methodology?: string;
  marketDef?: string;
};

const REGION_RE =
  /\b(US|USA|United States|UK|United Kingdom|EU|Europe|Canada|Australia|India|global|worldwide)\b/i;
const TIER_RE =
  /\b(basic|pro|premium|enterprise|free|starter|plus|standard|business)\b/i;
const CURRENCY_RE = /\$|€|£|\bUSD\b|\bEUR\b|\bGBP\b/i;
const MONTH_RE = /\b(per\s+month|\/\s*mo(?:nth)?|monthly)\b/i;
const YEAR_RE = /\b(per\s+year|\/\s*yr|annually|yearly|\/\s*year)\b/i;
const YEAR_NUM_RE = /\b(20\d{2})\b/;
const PCT_RE = /(\d+(?:\.\d+)?)\s*%/;
const MONEY_RE = /(?:\$|€|£)\s?(\d+(?:\.\d+)?)/;
const NUM_RE = /\b(\d+(?:\.\d+)?)\b/;

export function extractScopeHints(text: string): ClaimScopeHints {
  const region = text.match(REGION_RE)?.[1];
  const planTier = text.match(TIER_RE)?.[1]?.toLowerCase();
  let currency: string | undefined;
  if (/\$|\bUSD\b/i.test(text)) currency = "USD";
  else if (/€|\bEUR\b/i.test(text)) currency = "EUR";
  else if (/£|\bGBP\b/i.test(text)) currency = "GBP";
  let billingPeriod: string | undefined;
  if (MONTH_RE.test(text)) billingPeriod = "month";
  else if (YEAR_RE.test(text)) billingPeriod = "year";
  const year = text.match(YEAR_NUM_RE)?.[1];
  let eventType: string | undefined;
  if (/\bannounc/i.test(text)) eventType = "announcement";
  else if (/\b(available|availability|launch(?:ed)?)\b/i.test(text))
    eventType = "availability";
  let methodology: string | undefined;
  if (/\bsurvey\b/i.test(text)) methodology = "survey";
  else if (/\btransaction data\b/i.test(text)) methodology = "transaction";
  else if (/\b(model|estimate|projection|forecast)\b/i.test(text))
    methodology = "model";
  let marketDef: string | undefined;
  if (/\bTAM\b/i.test(text)) marketDef = "TAM";
  else if (/\bSAM\b/i.test(text)) marketDef = "SAM";
  else if (/\bGMV\b/i.test(text)) marketDef = "GMV";
  else if (/\brevenue\b/i.test(text)) marketDef = "revenue";

  return {
    region: region?.toUpperCase(),
    planTier,
    currency,
    billingPeriod,
    timeframe: year,
    eventType,
    methodology,
    marketDef,
    unit: PCT_RE.test(text) ? "percent" : MONEY_RE.test(text) ? "money" : undefined,
  };
}

export function extractNumericValue(text: string): number | undefined {
  const pct = text.match(PCT_RE);
  if (pct) return Number(pct[1]);
  const money = text.match(MONEY_RE);
  if (money) return Number(money[1]);
  const n = text.match(NUM_RE);
  if (n) return Number(n[1]);
  return undefined;
}

function subjectKey(claim: ResearchClaim): string {
  if (claim.subject?.trim()) return claim.subject.toLowerCase().trim();
  const t = claim.text.toLowerCase();
  // crude entity: first noun-ish tokens before fee/price/cost
  const m = t.match(
    /\b([a-z0-9][\w.-]*(?:\s+[a-z0-9][\w.-]*){0,3})\s+(?:fee|price|cost|requirement|plan|market)/i,
  );
  if (m) return m[1]!.toLowerCase();
  return (claim.category ?? "unknown").toLowerCase();
}

export function compareClaims(
  a: ResearchClaim,
  b: ResearchClaim,
): ClaimComparison {
  const warnings: string[] = [];
  const sa = extractScopeHints(a.text);
  const sb = extractScopeHints(b.text);
  const subjA = subjectKey(a);
  const subjB = subjectKey(b);
  const sameSubject =
    subjA === subjB ||
    subjA.includes(subjB) ||
    subjB.includes(subjA) ||
    (a.category != null && a.category === b.category && a.category !== "OPINION");

  const sameRegion =
    !sa.region || !sb.region || sa.region === sb.region;
  const samePlanTier =
    !sa.planTier || !sb.planTier || sa.planTier === sb.planTier;
  const sameCurrency =
    !sa.currency || !sb.currency || sa.currency === sb.currency;
  const sameUnits =
    !sa.unit || !sb.unit || sa.unit === sb.unit;
  const sameTimeframe =
    !sa.timeframe || !sb.timeframe || sa.timeframe === sb.timeframe;

  if (sa.region && sb.region && sa.region !== sb.region) {
    warnings.push(`Different regions: ${sa.region} vs ${sb.region}`);
  }
  if (sa.planTier && sb.planTier && sa.planTier !== sb.planTier) {
    warnings.push(`Different plan/tier: ${sa.planTier} vs ${sb.planTier}`);
  }
  if (sa.currency && sb.currency && sa.currency !== sb.currency) {
    warnings.push(
      `Different currencies: ${sa.currency} vs ${sb.currency} — not auto-converted`,
    );
  }
  if (sa.eventType && sb.eventType && sa.eventType !== sb.eventType) {
    warnings.push(`Different date event types: ${sa.eventType} vs ${sb.eventType}`);
  }
  if (sa.methodology && sb.methodology && sa.methodology !== sb.methodology) {
    warnings.push(`Different methodology: ${sa.methodology} vs ${sb.methodology}`);
  }
  if (sa.marketDef && sb.marketDef && sa.marketDef !== sb.marketDef) {
    warnings.push(`Different market definitions: ${sa.marketDef} vs ${sb.marketDef}`);
  }
  if (sa.billingPeriod && sb.billingPeriod && sa.billingPeriod !== sb.billingPeriod) {
    warnings.push(
      `Different billing periods: ${sa.billingPeriod} vs ${sb.billingPeriod} — do not assume equivalence`,
    );
  }

  // Percent semantic: "transaction fee" vs "total seller cost"
  if (
    /transaction fee/i.test(a.text) !== /transaction fee/i.test(b.text) &&
    /total seller cost|overall cost/i.test(a.text + b.text)
  ) {
    warnings.push("Percentage may refer to different denominators");
  }

  const scopeMismatch =
    (sa.region && sb.region && sa.region !== sb.region) ||
    (sa.planTier && sb.planTier && sa.planTier !== sb.planTier) ||
    (sa.currency && sb.currency && sa.currency !== sb.currency) ||
    (sa.eventType && sb.eventType && sa.eventType !== sb.eventType) ||
    (sa.marketDef && sb.marketDef && sa.marketDef !== sb.marketDef) ||
    (sa.billingPeriod &&
      sb.billingPeriod &&
      sa.billingPeriod !== sb.billingPeriod);

  const comparable = sameSubject && !scopeMismatch;

  return {
    claimAId: a.id,
    claimBId: b.id,
    comparable,
    sameSubject,
    sameScope: !scopeMismatch,
    sameTimeframe,
    sameRegion,
    sameUnits,
    samePlanTier,
    sameCurrency,
    warnings,
  };
}

export function inferConflictType(
  a: ResearchClaim,
  b: ResearchClaim,
  comparison: ClaimComparison,
): import("@/lib/rick-research/types").ConflictType {
  if (!comparison.sameRegion && comparison.warnings.some((w) => /region/i.test(w))) {
    return "REGIONAL";
  }
  if (comparison.warnings.some((w) => /plan\/tier/i.test(w))) return "SCOPE";
  if (comparison.warnings.some((w) => /methodology/i.test(w))) return "METHODOLOGY";
  if (comparison.warnings.some((w) => /market definition/i.test(w))) return "METHODOLOGY";
  if (!comparison.sameTimeframe && (a.category === "DATE" || YEAR_NUM_RE.test(a.text + b.text))) {
    return "TEMPORAL";
  }
  const cat = a.category ?? b.category;
  if (cat === "FORECAST" || /by 20\d{2}/i.test(a.text + b.text)) return "FORECAST";
  if (cat === "PRICE" || /\$|€|£/.test(a.text + b.text)) return "PRICE";
  if (cat === "POLICY") return "POLICY";
  if (cat === "DATE") return "DATE";
  if (cat === "FEATURE") return "FEATURE";
  if (cat === "NUMBER" || PCT_RE.test(a.text) || PCT_RE.test(b.text)) return "NUMERIC";
  if (cat === "OPINION") return "SEMANTIC";
  return "UNKNOWN";
}

export function valuesDisagree(a: ResearchClaim, b: ResearchClaim): boolean {
  const na = extractNumericValue(a.text);
  const nb = extractNumericValue(b.text);
  if (na != null && nb != null) {
    return Math.abs(na - nb) > 1e-9;
  }
  // Normalize whitespace for text compare
  const ta = a.text.toLowerCase().replace(/\s+/g, " ").trim();
  const tb = b.text.toLowerCase().replace(/\s+/g, " ").trim();
  return ta !== tb;
}

export type { ClaimCategory };
