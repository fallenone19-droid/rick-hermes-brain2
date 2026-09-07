/**
 * Stage 7 synthesis public API.
 */
export {
  synthesizeFromClaims,
  filterClaimsForSynthesis,
  countDistinctSources,
  provenanceKey,
  deterministicResearchSynthesizer,
  rejectUnsupportedSynthesis,
  type ResearchSynthesizer,
} from "@/lib/rick-research/synthesis/synthesize";
export {
  statementSupportedByClaims,
  validateSynthesizedStatement,
  extractMaterialNumbers,
} from "@/lib/rick-research/synthesis/support";
export {
  formatResearchSynthesis,
  formatSynthesizedStatement,
} from "@/lib/rick-research/synthesis/format";
