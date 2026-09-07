/**
 * Stage 6 claim extraction public API.
 */
export {
  extractClaimsFromEvidence,
  extractClaimsFromEvidenceList,
  validateExtractedClaim,
  deterministicClaimExtractor,
  DEFAULT_MAX_CLAIMS_PER_EVIDENCE,
  HARD_MAX_CLAIMS_PER_EVIDENCE,
  type ClaimExtractor,
} from "@/lib/rick-research/claims/extract";
export { claimSupportedByEvidence } from "@/lib/rick-research/claims/support";
export {
  formatResearchClaim,
  formatClaimsReport,
} from "@/lib/rick-research/claims/format";
