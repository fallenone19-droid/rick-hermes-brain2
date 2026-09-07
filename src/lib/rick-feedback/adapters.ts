/**
 * Future analytics adapters — Stage 1 ships the contract only.
 * Do NOT implement marketplace APIs here.
 */
import type { OutcomeSource, RickOutcome } from "./types";

export type OutcomeIngestAdapter = {
  /** Stable platform id, e.g. "manual" | "etsy" | "youtube" */
  platform: string;
  source: OutcomeSource;
  /** Map raw platform payload → partial outcome fields (no side effects). */
  map(raw: Record<string, unknown>): Partial<RickOutcome> & {
    source: OutcomeSource;
  };
};

/** Manual Michael input — never presented as API-verified. */
export const MANUAL_OUTCOME_ADAPTER: OutcomeIngestAdapter = {
  platform: "manual",
  source: "MANUAL_INPUT",
  map(raw) {
    return {
      source: "MANUAL_INPUT",
      metricName:
        typeof raw.metricName === "string" ? raw.metricName : undefined,
      actualValue:
        typeof raw.actualValue === "number" ? raw.actualValue : undefined,
      actualUnit: typeof raw.actualUnit === "string" ? raw.actualUnit : undefined,
      qualitativeResult:
        typeof raw.qualitativeResult === "string"
          ? raw.qualitativeResult
          : undefined,
      revenue: typeof raw.revenue === "number" ? raw.revenue : undefined,
      cost: typeof raw.cost === "number" ? raw.cost : undefined,
      sampleSize:
        typeof raw.sampleSize === "number" ? raw.sampleSize : undefined,
      visitors: typeof raw.visitors === "number" ? raw.visitors : undefined,
      conversions:
        typeof raw.conversions === "number" ? raw.conversions : undefined,
      sourceRefs: ["manual:michael"],
      limitations: ["MANUAL_INPUT — not API-verified"],
    };
  },
};

/**
 * Reserved platform ids for later Stage work.
 * Implementations intentionally absent.
 */
export const FUTURE_PLATFORM_ADAPTER_IDS = [
  "etsy",
  "youtube",
  "kdp",
  "facebook",
  "tiktok",
] as const;

export function resolveOutcomeAdapter(
  platform: string,
): OutcomeIngestAdapter | null {
  if (platform === "manual") return MANUAL_OUTCOME_ADAPTER;
  // Future platforms plug in here — not implemented in Stage 1
  return null;
}
