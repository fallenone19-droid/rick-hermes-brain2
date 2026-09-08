/**
 * Trend bridge — separate SHORT_TERM_SPIKE from SUSTAINED / EVERGREEN.
 */
import type { ProvenanceRef, TrendShape } from "./contracts";
import { makeProvenance, mapTrendShape } from "./scoring";

export async function bridgeBookTrends(opts?: {
  genreQuestion?: string;
}): Promise<{
  notes: string[];
  trendShape: TrendShape;
  provenance: ProvenanceRef[];
  insufficientEvidence: string[];
}> {
  try {
    const { listTrendProfiles } = await import("@/lib/rick-trend");
    const profiles = await listTrendProfiles(5);
    if (!profiles.length) {
      return {
        notes: [
          "External market trend: INSUFFICIENT_EVIDENCE (no trend profiles)",
          "Internal concept trend scoring uses research/heuristics only — not merged unsupported",
        ],
        trendShape: "UNKNOWN",
        provenance: [makeProvenance("trend:empty", "UNKNOWN")],
        insufficientEvidence: ["No trend profiles"],
      };
    }
    const p = profiles[0] as {
      durability?: string;
      window?: string;
      id?: string;
    };
    const shape = mapTrendShape(p.durability, p.window);
    return {
      notes: [
        `Trend integration: ${profiles.length} profile(s) — shape=${shape}`,
        opts?.genreQuestion
          ? `Genre question context: ${opts.genreQuestion.slice(0, 80)}`
          : "Genre question not specified",
        shape === "SHORT_TERM_SPIKE"
          ? "SHORT_TERM_SPIKE — do not treat as durable market"
          : "Trend shape recorded separately from content/opportunity scores",
      ],
      trendShape: shape,
      provenance: [
        makeProvenance(`trend:${p.id || "profile"}`, "CACHED", `shape=${shape}`),
      ],
      insufficientEvidence:
        shape === "UNKNOWN" ? ["Trend durability UNKNOWN"] : [],
    };
  } catch {
    return {
      notes: ["Trend module unavailable — trendShape=UNKNOWN"],
      trendShape: "UNKNOWN",
      provenance: [makeProvenance("trend:error", "UNKNOWN")],
      insufficientEvidence: ["Trend bridge unavailable"],
    };
  }
}
