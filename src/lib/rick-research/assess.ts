/**
 * Stage 5 — assess a research evidence set without mutating raw evidence.
 */
import type {
  CredibilityContext,
  EvidenceQualityAssessment,
  ResearchEvidence,
  SourceCredibilityAssessment,
} from "@/lib/rick-research/types";
import { assessSourceCredibility } from "@/lib/rick-research/assess-credibility";
import { assessEvidenceQuality } from "@/lib/rick-research/assess-evidence-quality";

export type EvidenceAssessmentBundle = {
  sourceCredibility: SourceCredibilityAssessment[];
  evidenceQuality: EvidenceQualityAssessment[];
};

/**
 * Produce paired assessments for each evidence row.
 * Raw evidence objects are not modified.
 */
export function assessEvidenceSet(
  evidence: ResearchEvidence[],
  ctx: CredibilityContext = {},
): EvidenceAssessmentBundle {
  const sourceCredibility: SourceCredibilityAssessment[] = [];
  const evidenceQuality: EvidenceQualityAssessment[] = [];
  for (const ev of evidence) {
    if (ev.dataKind === "UNKNOWN" && ev.metadata?.legacySourceId === "internal_empty_run") {
      continue;
    }
    sourceCredibility.push(assessSourceCredibility(ev, ctx));
    evidenceQuality.push(assessEvidenceQuality(ev, ctx));
  }
  return { sourceCredibility, evidenceQuality };
}

export {
  assessSourceCredibility,
  formatCredibilityAssessment,
  inferCredibilityPurpose,
  bandFromOverall,
} from "@/lib/rick-research/assess-credibility";
export {
  assessEvidenceQuality,
  formatEvidenceQualityAssessment,
} from "@/lib/rick-research/assess-evidence-quality";
export {
  classifySource,
  hostFromEvidence,
} from "@/lib/rick-research/source-classify";
