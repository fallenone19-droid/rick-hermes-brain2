/**
 * Night Shift duplicate-prevention / discovery disposition types.
 */

export type NightShiftCompletionStatus =
  | "COMPLETED"
  | "PASS"
  | "CLOSED_OUT"
  | "WAITING_HUMAN";

export type RemediationClass =
  | "tsc_hygiene"
  | "tsc_narrowing"
  | "eslint_unused_vars"
  | "lint_hygiene"
  | "smoke_assert_align"
  | "smoke_assert_and_lint_hygiene"
  | "dead_script_and_unused_cleanup"
  | "investigation"
  | string;

export type CompletedFingerprint = {
  fingerprintId: string;
  kind: "ORDINARY_MERGED" | "INVESTIGATION_ONLY" | string;
  status: NightShiftCompletionStatus | string;
  DURABLE_CLOSEOUT: "PASS" | string;
  ACTIVE_PLAN: boolean;
  ELIGIBLE_FOR_REDISCOVERY: boolean;
  ELIGIBLE_FOR_REEXECUTION: boolean;
  pr?: number;
  mergeCommit?: string;
  title?: string;
  taskIds?: string[];
  stageId?: string | null;
  nightShiftBacklogIds?: string[];
  remediationClass?: RemediationClass;
  rootCauseSignature?: string;
  problemSignature?: string;
  affectedFiles?: string[];
  diagnostics?: string[];
  fixStatus?: string;
  relatedPr?: number;
  openaiReviewId?: string;
  reviewedDiffHash?: string;
  notes?: string;
};

/** Historical PRs closed as superseded (do not delete; discovery → ALREADY_COMPLETED). */
export type SupersededPrRecord = {
  pr: number;
  status: "SUPERSEDED" | string;
  REPLACED_BY: number;
  CLOSED_SUPERSEDED_BY?: number;
  title?: string;
  notes?: string;
};

export type CompletedFingerprintRegistry = {
  schema: "rick.night-shift.completed-fingerprints.v1";
  updatedAt: string;
  sourceSession?: string;
  completedPrRange?: [number, number];
  fingerprints: CompletedFingerprint[];
  investigations?: CompletedFingerprint[];
  parkedHumanRefs?: string[];
  completedPrs?: number[];
  supersededPrs?: SupersededPrRecord[];
  reconciliationNote?: string;
};

export type DiscoveryDispositionKind =
  | "NEW_ORDINARY_CANDIDATE"
  | "ALREADY_COMPLETED"
  | "ALREADY_ACTIVE"
  | "PARKED_HUMAN"
  | "REAL_REGRESSION"
  | "NO_ACTION";

export type DiscoveryCandidateInput = {
  taskId?: string;
  relatedPr?: number;
  problemSignature?: string;
  rootCauseSignature?: string;
  affectedFiles?: string[];
  diagnostics?: string[];
  alreadyActiveTaskId?: string;
  /** Only set when current repo evidence proves the prior fix regressed. */
  provesRegression?: boolean;
  recurrenceReason?: string;
  currentEvidence?: string;
};

export type DiscoveryDisposition = {
  disposition: DiscoveryDispositionKind;
  matchedFingerprintId: string | null;
  detail: string;
  originalCompletedTask?: string;
  recurrenceReason?: string;
  currentEvidence?: string | null;
};
