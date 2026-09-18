/**
 * Research bridge — Eyes provenance rules. No silent fixture on live failure.
 */
import type { EvidenceClass, ProvenanceRef } from "./contracts";
import { makeProvenance } from "./scoring";

export type BookResearchBridgeResult = {
  ok: boolean;
  mode: "fixture" | "live" | "mixed";
  researchRunId?: string;
  summary: string;
  longTermScore?: number;
  provenance: ProvenanceRef[];
  dataKind: EvidenceClass;
  conflicts: string[];
  insufficientEvidence: string[];
  notes: string[];
};

export async function bridgeBookResearch(opts: {
  question: string;
  mode?: "fixture" | "live" | "mixed";
  lane?: string;
}): Promise<BookResearchBridgeResult> {
  const mode = opts.mode ?? "fixture";
  try {
    const { runResearch } = await import("@/lib/rick-research/pipeline");
    const run = await runResearch({
      question: opts.question,
      lane: opts.lane ?? "books",
      mode,
    });
    const dataKind: EvidenceClass =
      mode === "fixture"
        ? "FIXTURE"
        : mode === "live"
          ? "LIVE"
          : "PUBLIC_MARKET_EVIDENCE";
    return {
      ok: true,
      mode,
      researchRunId: run.id,
      summary:
        run.card?.niche ||
        run.card?.recommendation ||
        `Research run ${run.id} completed (${mode})`,
      longTermScore: run.card?.longTermScore,
      provenance: [
        makeProvenance(
          `research:${run.id}`,
          dataKind,
          "Eyes research — PUBLIC MARKET EVIDENCE ≠ native retailer sales",
        ),
      ],
      dataKind,
      conflicts: [],
      insufficientEvidence: [
        "NATIVE RETAILER SALES DATA unavailable — units/revenue UNKNOWN",
      ],
      notes: [
        `Research mode=${mode}`,
        "No silent fixture fallback on live failure (Eyes policy)",
      ],
    };
  } catch (e) {
    return {
      ok: false,
      mode,
      summary: `Research unavailable: ${String(e).slice(0, 160)}`,
      provenance: [makeProvenance("research:error", "UNKNOWN")],
      dataKind: "UNKNOWN",
      conflicts: [],
      insufficientEvidence: ["Research bridge failed"],
      notes: [String(e).slice(0, 200)],
    };
  }
}
