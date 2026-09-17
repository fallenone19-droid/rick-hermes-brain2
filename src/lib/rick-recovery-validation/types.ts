/**
 * Recovery Validation — Stage 1 (ORDINARY) canonical types.
 * Fixture/sandbox restore simulation only. No live/destructive restore,
 * no production overwrite, no credential mutation, no BOG open.
 */

export type RecoveryStatus =
  | "UNKNOWN"
  | "NOT_CONFIGURED"
  | "FIXTURE_ONLY"
  | "READY_FOR_VALIDATION"
  | "VALIDATING"
  | "VALIDATION_PASS"
  | "VALIDATION_FAILED"
  | "INTEGRITY_FAILED"
  | "MISSING_ARTIFACT"
  | "STALE_BACKUP"
  | "INCOMPATIBLE_VERSION"
  | "PARTIAL_RECOVERY"
  | "RECONCILE_REQUIRED"
  | "EXTERNAL_VERIFICATION_REQUIRED"
  | "LIVE_RECOVERY_NOT_AUTHORIZED";

export const ALL_RECOVERY_STATUSES: RecoveryStatus[] = [
  "UNKNOWN",
  "NOT_CONFIGURED",
  "FIXTURE_ONLY",
  "READY_FOR_VALIDATION",
  "VALIDATING",
  "VALIDATION_PASS",
  "VALIDATION_FAILED",
  "INTEGRITY_FAILED",
  "MISSING_ARTIFACT",
  "STALE_BACKUP",
  "INCOMPATIBLE_VERSION",
  "PARTIAL_RECOVERY",
  "RECONCILE_REQUIRED",
  "EXTERNAL_VERIFICATION_REQUIRED",
  "LIVE_RECOVERY_NOT_AUTHORIZED",
];

export type RecoveryTargetKind =
  | "TEMP_FIXTURE_TARGET"
  | "SANDBOX_TARGET"
  | "LOCAL_LIVE_TARGET"
  | "CLOUD_LIVE_TARGET"
  | "CUSTOMER_TARGET"
  | "UNKNOWN_TARGET";

export const ALLOWED_TARGET_KINDS: RecoveryTargetKind[] = [
  "TEMP_FIXTURE_TARGET",
  "SANDBOX_TARGET",
];

export const REJECTED_TARGET_KINDS: RecoveryTargetKind[] = [
  "LOCAL_LIVE_TARGET",
  "CLOUD_LIVE_TARGET",
  "CUSTOMER_TARGET",
  "UNKNOWN_TARGET",
];

export type FixtureLabel = "FIXTURE" | "FIXTURE_ONLY" | "NOT_LIVE";

export type RecoveryProvenance =
  | "OBSERVED"
  | "INFERRED"
  | "STALE"
  | "UNKNOWN"
  | "FIXTURE";

export type IntegrityVerdict =
  | "OK"
  | "MISSING"
  | "CORRUPT"
  | "WRONG_VERSION"
  | "STALE"
  | "INCOMPATIBLE";

export type IdempotencyOutcome =
  | "IDEMPOTENT_HIT"
  | "EXECUTED"
  | "RECONCILE_REQUIRED";

export type RecoveryPlanAuthority = "PLAN_ONLY" | "NOT_EXECUTION_AUTHORITY";

export type RecoveryArtifactManifest = {
  manifestId: string;
  version: string;
  expectedChecksum: string;
  artifactPath: string;
  createdAt: string;
  schemaVersion: number;
  fixtureLabels?: FixtureLabel[];
};

export type RecoveryTarget = {
  kind: RecoveryTargetKind;
  path: string;
  label?: string;
};

export type RecoverySource = {
  sourceId: string;
  sourceHash: string;
  manifest: RecoveryArtifactManifest;
  provenance: RecoveryProvenance;
  fixtureLabels?: FixtureLabel[];
};

export type RecoveryRecord = {
  recoveryId: string;
  stageId: string;
  runId: string;
  status: RecoveryStatus;
  source: RecoverySource;
  target: RecoveryTarget;
  sourceHash: string;
  plannedAt: string;
  executedAt?: string;
  outcome?: string;
  receiptId?: string;
  provenance: RecoveryProvenance;
  liveRecoveryVerified: false;
  fixtureLabels?: FixtureLabel[];
  notes?: string[];
};

export type RecoveryReceipt = {
  receiptId: string;
  recoveryId: string;
  sourceHash: string;
  targetKind: RecoveryTargetKind;
  targetPath: string;
  outcome: string;
  status: RecoveryStatus;
  createdAt: string;
  liveRecoveryVerified: false;
  fixtureLabels?: FixtureLabel[];
};

export type RecoveryPlan = {
  planId: string;
  recoveryId: string;
  source: RecoverySource;
  target: RecoveryTarget;
  authority: RecoveryPlanAuthority;
  grantsExecution: false;
  grantsLiveRestore: false;
  createdAt: string;
  fixtureLabels?: FixtureLabel[];
};

export type RecoveryAuthorityStamp = {
  CLASSIFICATION: "ORDINARY_DEVELOPMENT";
  ORDINARY_BOUNDS: "FIXTURE_SANDBOX_ONLY";
  BUSINESS_OPERATIONS_GATE: "CLOSED";
  GATE_OPEN_DECISION_C: "KEEP_CLOSED";
  LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED";
  TENANT_ISOLATION_VERIFIED: "NO";
  AUTHORITY_EXPANSION: "NO";
  LIVE_RECOVERY_VERIFIED: "NO";
  LIVE_RECOVERY_AUTHORIZED: "NO";
  CUSTOMER_MESSAGING: "NO";
  PRODUCTION_INFRA_MUTATION: "NO";
  CREDENTIAL_MUTATION: "NO";
  DESTRUCTIVE_RESTORE: "NO";
};

export type RecoveryReport = {
  reportId: string;
  generatedAt: string;
  stageId: string;
  runId: string;
  status: RecoveryStatus;
  recordCount: number;
  receiptCount: number;
  liveRecoveryVerified: false;
  liveRecoveryAuthorized: false;
  authority: RecoveryAuthorityStamp;
  notes: string[];
  fixtureLabels?: FixtureLabel[];
};

export const STAGE_ID = "rick-recovery-validation-stage1" as const;

export const DEFAULT_HISTORY_BOUND = 200;
export const DEFAULT_STALE_MS = 7 * 24 * 60 * 60 * 1000;
export const CURRENT_SCHEMA_VERSION = 1;

export const FIXTURE_LABELS: FixtureLabel[] = [
  "FIXTURE",
  "FIXTURE_ONLY",
  "NOT_LIVE",
];

/** LIVE_RECOVERY_VERIFIED is always false/NO from this module. */
export const LIVE_RECOVERY_VERIFIED = false as const;
export const LIVE_RECOVERY_VERIFIED_STAMP = "NO" as const;
export const LIVE_RECOVERY_AUTHORIZED = "NO" as const;
