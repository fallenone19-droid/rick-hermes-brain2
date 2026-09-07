/**
 * Stage 12 — conflict detection & resolution public API.
 */
export {
  compareClaims,
  extractScopeHints,
  extractNumericValue,
  inferConflictType,
  valuesDisagree,
} from "@/lib/rick-research/conflict/compare";
export type { ClaimScopeHints } from "@/lib/rick-research/conflict/compare";
export {
  detectConflicts,
  conflictDetector,
  type ConflictContext,
  type ConflictDetector,
} from "@/lib/rick-research/conflict/detect";
export {
  resolveConflict,
  applyResolutionToConflict,
  claimStatusesFromResolution,
  detectAndResolveConflicts,
  conflictResolver,
  type ConflictResolutionContext,
  type ConflictResolver,
} from "@/lib/rick-research/conflict/resolve";
export {
  formatResearchConflict,
  formatConflictsSection,
} from "@/lib/rick-research/conflict/format";
