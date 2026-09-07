/**
 * Stage 11 — user-visible freshness / reuse formatting.
 */
import type {
  FreshnessAssessment,
  HistoricalEvidenceCandidate,
  HistoricalReuseDecision,
  ReusedEvidenceReference,
} from "@/lib/rick-research/types";

export function formatFreshnessAssessment(a: FreshnessAssessment): string {
  return [
    `Freshness for ${a.purpose}:`,
    a.freshnessClass,
    "",
    `Basis: ${a.basis}`,
    a.ageMs != null ? `Age (retrieved): ~${Math.round(a.ageMs / 86400000)} days` : null,
    a.explanation,
    a.warnings.length ? `Warnings:\n- ${a.warnings.join("\n- ")}` : null,
  ]
    .filter((l) => l != null && l !== "")
    .join("\n");
}

export function formatReuseDecision(d: HistoricalReuseDecision): string {
  return [
    `Decision: ${d.decision}`,
    `Purpose: ${d.purpose}`,
    d.freshnessClass ? `Freshness: ${d.freshnessClass}` : null,
    `Reason: ${d.reason}`,
  ]
    .filter((l) => l != null)
    .join("\n");
}

export function formatHistoricalCandidate(
  c: HistoricalEvidenceCandidate,
): string {
  return [
    "Historical research found",
    "",
    `Run:`,
    c.sourceRunId,
    "",
    `Original retrieval:`,
    c.evidence.retrievedAt,
    "",
    `Evidence:`,
    c.evidence.title ?? c.evidence.sourceName,
    c.evidence.url ? `URL: ${c.evidence.url}` : null,
    `dataKind: ${c.evidence.dataKind} (original; not relabeled)`,
    "",
    formatFreshnessAssessment(c.freshness),
    "",
    formatReuseDecision(c.reuseDecision),
  ]
    .filter((l) => l != null)
    .join("\n");
}

export function formatReusedEvidenceDisclosure(
  refs: ReusedEvidenceReference[],
): string {
  if (!refs.length) return "";
  const oldest = [...refs]
    .map((r) => r.originalRetrievedAt)
    .sort()[0];
  const lines = [
    "Historical evidence reused",
    "",
    `Historical evidence reused: ${refs.length} items`,
    oldest ? `Oldest reused retrieval: ${oldest.slice(0, 10)}` : null,
    "",
  ];
  for (const r of refs) {
    lines.push(
      `- Source run: ${r.sourceRunId}`,
      `  Evidence: ${r.sourceEvidenceId}`,
      `  Original dataKind: ${r.originalDataKind}`,
      `  Originally retrieved: ${r.originalRetrievedAt}`,
      `  Reused at: ${r.reusedAt}`,
      `  Freshness: ${r.freshness?.freshnessClass ?? r.reuseDecision.freshnessClass ?? "UNKNOWN"}`,
      `  Decision: ${r.reuseDecision.decision}`,
      `  Warning: This is historical evidence, not a newly fetched page.`,
      "",
    );
  }
  return lines.filter((l) => l != null).join("\n");
}

export function formatRunEvidenceComposition(opts: {
  freshCount: number;
  historicalReusedCount: number;
  fixtureCount?: number;
}): string {
  return [
    "Evidence composition",
    `Freshly retrieved evidence: ${opts.freshCount}`,
    `Historical reused evidence: ${opts.historicalReusedCount}`,
    opts.fixtureCount != null ? `Fixture evidence: ${opts.fixtureCount}` : null,
  ]
    .filter((l) => l != null)
    .join("\n");
}
