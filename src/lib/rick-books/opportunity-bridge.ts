/**
 * Opportunity Scout bridge — Scout may DISCOVER / RESEARCH only.
 * Scout must not independently select a manuscript for production.
 */
import type { BookMarketOpportunity, ProvenanceRef } from "./contracts";
import { newBookId, nowIso } from "./ids";
import { competitionSignal, demandSignal, makeProvenance } from "./scoring";

export async function bridgeScoutBookOpportunities(): Promise<{
  notes: string[];
  opportunities: BookMarketOpportunity[];
  provenance: ProvenanceRef[];
}> {
  try {
    const { listScoutRuns } = await import("@/lib/rick-scout");
    const scouts = await listScoutRuns(3);
    if (!scouts?.length) {
      return {
        notes: [
          "Scout: no recent runs — book opportunities NOT invented from scout",
        ],
        opportunities: [],
        provenance: [makeProvenance("scout:empty", "UNKNOWN")],
      };
    }
    const now = nowIso();
    const opportunities: BookMarketOpportunity[] = scouts
      .slice(0, 2)
      .map((s: { id?: string; summary?: string; title?: string }) => ({
        id: newBookId("bopp"),
        createdAt: now,
        updatedAt: now,
        title: s.title || `Scout-surfaced book opportunity (${s.id || "run"})`,
        bookType: "NONFICTION",
        genre: "other",
        summary:
          s.summary ||
          "Scout-surfaced candidate — status DISCOVERED only; no manuscript selection",
        demand: demandSignal({
          label: "Scout signal",
          strength: "INSUFFICIENT_EVIDENCE",
          evidenceClass: "HEURISTIC",
        }),
        competition: competitionSignal({
          level: "UNKNOWN",
          notes: "Scout does not certify competition",
        }),
        differentiationNote: "Requires Stage 1 concept research before ranking",
        status: "DISCOVERED" as const,
        evidence: [makeProvenance(`scout:${s.id}`, "HEURISTIC")],
        confidence: "LOW" as const,
        unknowns: ["Scout ≠ validated book market run"],
        assumptions: [],
        source: "HEURISTIC" as const,
      }));
    return {
      notes: [
        `Scout integration: ${scouts.length} run(s) — DISCOVERED/RESEARCHING only`,
        "Scout must NOT independently select a manuscript for production",
      ],
      opportunities,
      provenance: [makeProvenance("scout:bridge", "HEURISTIC")],
    };
  } catch {
    return {
      notes: ["Scout integration optional — skipped"],
      opportunities: [],
      provenance: [makeProvenance("scout:error", "UNKNOWN")],
    };
  }
}
