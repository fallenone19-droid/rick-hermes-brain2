/**
 * Stage 6 — user-facing claim display.
 * Never labels claims TRUE.
 */
import type {
  EvidenceQualityAssessment,
  ResearchClaim,
  ResearchEvidence,
  SourceCredibilityAssessment,
} from "@/lib/rick-research/types";

export function formatResearchClaim(opts: {
  claim: ResearchClaim;
  evidence?: ResearchEvidence;
  sourceCredibility?: SourceCredibilityAssessment;
  evidenceQuality?: EvidenceQualityAssessment;
}): string {
  const { claim, evidence, sourceCredibility, evidenceQuality } = opts;
  const lines = [
    `Claim:`,
    claim.text,
    "",
    `Type: ${claim.category ?? "UNKNOWN"} / ${claim.kind.toUpperCase()}`,
    evidence ? `Source: ${evidence.sourceName}${evidence.title ? ` — ${evidence.title}` : ""}` : null,
    evidence?.url ? `URL: ${evidence.url}` : null,
    claim.sourceText ? `Evidence excerpt:\n"${claim.sourceText}"` : null,
    sourceCredibility
      ? `Source credibility: ${sourceCredibility.band} for ${sourceCredibility.purpose}`
      : null,
    evidenceQuality ? `Evidence quality: ${evidenceQuality.band}` : null,
    claim.extractionConfidence
      ? `Extraction: ${claim.extractionConfidence.explanation ?? "HEURISTIC fidelity to source text"} (value=${claim.extractionConfidence.value.toFixed(2)}, basis=${claim.extractionConfidence.basis})`
      : null,
    `Truth status: ${claim.truthStatus ?? "NOT_EVALUATED"}`,
    claim.metadata?.searchSnippet
      ? `Warning: SEARCH_SNIPPET_NOT_PAGE_VERIFIED`
      : null,
  ];
  return lines.filter((l) => l != null && l !== "").join("\n");
}

export function formatClaimsReport(
  claims: ResearchClaim[],
  evidence: ResearchEvidence[],
  sourceCredibility: SourceCredibilityAssessment[] = [],
  evidenceQuality: EvidenceQualityAssessment[] = [],
): string {
  if (!claims.length) return "No claims extracted.";
  const byEv = new Map(evidence.map((e) => [e.id, e]));
  const byCred = new Map(
    sourceCredibility.filter((a) => a.evidenceId).map((a) => [a.evidenceId!, a]),
  );
  const byQual = new Map(evidenceQuality.map((a) => [a.evidenceId, a]));
  return claims
    .map((c, i) => {
      const evId = c.evidenceIds[0];
      const block = formatResearchClaim({
        claim: c,
        evidence: evId ? byEv.get(evId) : undefined,
        sourceCredibility: evId ? byCred.get(evId) : undefined,
        evidenceQuality: evId ? byQual.get(evId) : undefined,
      });
      return `### Claim ${i + 1}\n${block}`;
    })
    .join("\n\n");
}
