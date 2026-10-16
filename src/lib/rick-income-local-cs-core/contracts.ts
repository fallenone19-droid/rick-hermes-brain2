/**
 * Reusable AI customer-service core for local service businesses.
 * Ships with all outbound and live deploy paths DISABLED until Michael's gate.
 */
export const LOCAL_CS_CORE_SCHEMA = "rick_income_local_cs_core_v1" as const;

export const ROADMAP_ITEM = "income-local-cs-core" as const;

export const LOCAL_CS_SAFETY = {
  liveWidget: "DISABLED" as const,
  notifyOwner: "DISABLED" as const,
  emailFollowUp: "DISABLED" as const,
  sms: "DISABLED" as const,
  calendarSync: "DISABLED" as const,
  contactBusinesses: "DISABLED" as const,
};

export type LocalCsSafety = typeof LOCAL_CS_SAFETY;

export const DEFAULT_COMMERCIAL_TERMS = {
  /** Aligns with local-business.md package D `[ESTIMATE]` — not a quote. */
  setupFeeUsd: 750,
  monthlyCareFeeUsd: 150,
  foundingSetupFeeUsd: 500,
  foundingMonthlyCareFeeUsd: 100,
  currency: "USD",
  label: "ESTIMATE_ONLY",
} as const;
