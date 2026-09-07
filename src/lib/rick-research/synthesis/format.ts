/**
 * Stage 7 — user-facing synthesis display.
 * Never shows fake truth % or TRUE/FALSE resolution.
 */
import type {
  EvidenceQualityAssessment,
  ResearchSynthesis,
  SourceCredibilityAssessment,
  SynthesizedStatement,
} from "@/lib/rick-research/types";

export function formatSynthesizedStatement(stmt: SynthesizedStatement): string {
  const lines = [
    `Finding:`,
    stmt.text,
    "",
    `Kind: ${stmt.kind}`,
    `Support status: ${stmt.status} (not objective truth)`,
    `Support: ${stmt.claimIds.length} claim(s); ${stmt.distinctSourceCount} underlying source(s); ${stmt.distinctEvidenceCount} evidence record(s)`,
    stmt.distinctPublisherCount != null
      ? `Publishers: ${stmt.distinctPublisherCount}`
      : null,
    stmt.warnings.length ? `Warnings:\n- ${stmt.warnings.join("\n- ")}` : null,
    `Truth status: Not independently resolved`,
  ];
  return lines.filter((l) => l != null && l !== "").join("\n");
}

export function formatResearchSynthesis(opts: {
  synthesis: ResearchSynthesis;
  sourceCredibility?: SourceCredibilityAssessment[];
  evidenceQuality?: EvidenceQualityAssessment[];
}): string {
  const { synthesis } = opts;
  const bands = new Set(
    (opts.evidenceQuality ?? [])
      .filter((q) => synthesis.sourceEvidenceIds.includes(q.evidenceId))
      .map((q) => q.band),
  );
  const qualityLabel =
    bands.size === 0
      ? "Not assessed"
      : bands.size === 1
        ? [...bands][0]
        : "Mixed";

  const header = [
    `Research synthesis`,
    `Status: ${synthesis.status}`,
    `Method: ${synthesis.method}`,
    synthesis.query ? `Query: ${synthesis.query}` : null,
    `Support data kinds: ${synthesis.supportDataKinds.join(", ") || "(none)"}`,
    `Evidence quality: ${qualityLabel}`,
    synthesis.warnings.length
      ? `Synthesis warnings:\n- ${synthesis.warnings.join("\n- ")}`
      : null,
    synthesis.unknowns.length
      ? `Unknowns:\n- ${synthesis.unknowns.join("\n- ")}`
      : null,
    "",
  ]
    .filter((l) => l != null)
    .join("\n");

  const body = synthesis.statements
    .map((s, i) => `### Statement ${i + 1}\n${formatSynthesizedStatement(s)}`)
    .join("\n\n");

  return `${header}\n${body || "(no statements)"}`;
}
