/**
 * Stage 11 — deterministic freshness policies (operational HEURISTIC thresholds).
 * Not universal scientific truths.
 */
import type { FreshnessPolicy, ResearchPurpose } from "@/lib/rick-research/types";

const DAY = 24 * 60 * 60 * 1000;
const MONTH = 30 * DAY;

/** Inspectable default policies by research purpose. */
export const DEFAULT_FRESHNESS_POLICIES: Record<ResearchPurpose, FreshnessPolicy> = {
  PRICING: {
    purpose: "PRICING",
    freshForMs: 14 * DAY,
    agingForMs: 60 * DAY,
    refreshRequiredAfterMs: 90 * DAY,
  },
  POLICY: {
    purpose: "POLICY",
    freshForMs: 30 * DAY,
    agingForMs: 120 * DAY,
    refreshRequiredAfterMs: 180 * DAY,
  },
  TREND: {
    purpose: "TREND",
    freshForMs: 7 * DAY,
    agingForMs: 30 * DAY,
    refreshRequiredAfterMs: 45 * DAY,
  },
  PRODUCT_FEATURE: {
    purpose: "PRODUCT_FEATURE",
    freshForMs: 30 * DAY,
    agingForMs: 120 * DAY,
    refreshRequiredAfterMs: 180 * DAY,
  },
  PRODUCT_QUALITY: {
    purpose: "PRODUCT_QUALITY",
    freshForMs: 60 * DAY,
    agingForMs: 180 * DAY,
    refreshRequiredAfterMs: 270 * DAY,
  },
  CUSTOMER_PAIN: {
    purpose: "CUSTOMER_PAIN",
    freshForMs: 90 * DAY,
    agingForMs: 365 * DAY,
    refreshRequiredAfterMs: 540 * DAY,
  },
  MARKET_SIZE: {
    purpose: "MARKET_SIZE",
    freshForMs: 90 * DAY,
    agingForMs: 365 * DAY,
    refreshRequiredAfterMs: 540 * DAY,
  },
  GENERAL: {
    purpose: "GENERAL",
    freshForMs: 60 * DAY,
    agingForMs: 180 * DAY,
    refreshRequiredAfterMs: 365 * DAY,
  },
  HISTORICAL: {
    purpose: "HISTORICAL",
    freshForMs: 10 * 365 * DAY,
    agingForMs: 50 * 365 * DAY,
    refreshRequiredAfterMs: undefined,
    // timeless only when evidence itself looks like a founding/historical fact
  },
};

export function getFreshnessPolicy(
  purpose: ResearchPurpose,
  overrides?: Partial<FreshnessPolicy>,
): FreshnessPolicy {
  const base = DEFAULT_FRESHNESS_POLICIES[purpose] ?? DEFAULT_FRESHNESS_POLICIES.GENERAL;
  return { ...base, ...overrides, purpose };
}

export function msToDays(ms: number): number {
  return Math.round((ms / DAY) * 10) / 10;
}

export { DAY, MONTH };
