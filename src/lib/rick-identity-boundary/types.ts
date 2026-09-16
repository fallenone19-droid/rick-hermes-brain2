/**
 * Rick Identity Boundary — Stage 1 types.
 * IDENTITY answers WHO. Identity never creates authority.
 * AUTO_POLICY is NOT a PrincipalType.
 */
export const IDENTITY_BOUNDARY_POLICY_VERSION = "identity-boundary/stage1";

export type PrincipalType =
  | "OWNER"
  | "CONTROLLER"
  | "WORKER"
  | "OPENAI_SUPERVISOR"
  | "CONTROL_CENTER_SESSION"
  | "SERVICE"
  | "EXTERNAL_INTEGRATION"
  | "FUTURE_USER"
  | "FUTURE_TENANT"
  | "UNKNOWN";

/** Auth strength — INFERRED/NONE must not authorize sensitive ops when AUTHENTICATED required. */
export type AuthStrength = "AUTHENTICATED" | "ATTESTED" | "INFERRED" | "NONE";

export type AuthMethod =
  | "PASSWORD_SESSION"
  | "CLI_ATTESTATION"
  | "API_KEY_SERVICE"
  | "WEBHOOK_EGRESS"
  | "FILE_LEDGER"
  | "DELEGATION"
  | "LIVE_PROVIDER"
  | "NONE"
  | "UNKNOWN";

/**
 * Provenance/source labels — NOT authentication proof.
 * FILE_LEDGER / path / display label / provider string alone ≠ AUTHENTICATED.
 */
export type ProvenanceSourceKind =
  | "FILE_LEDGER"
  | "MESSAGE_PATH"
  | "DIRECTORY_LOCATION"
  | "PROVIDER_STRING"
  | "DISPLAY_LABEL"
  | "NARRATIVE_TEXT"
  | "CLIENT_BODY"
  | "LIVE_PROVIDER_PATH"
  | "SERVER_SESSION"
  | "OTHER";

export type PrincipalRecord = {
  principalId: string;
  principalType: PrincipalType;
  displayLabel: string;
  authMethod: AuthMethod;
  authStrength: AuthStrength;
  /** Provenance/context — must not be confused with authentication proof. */
  provenanceSource?: ProvenanceSourceKind;
  parentPrincipalId?: string | null;
  /** Stage 1 foundation only — presence ≠ verified tenant isolation. */
  tenantNamespace: string;
  stageId?: string | null;
  runId?: string | null;
  createdAt: string;
  expiresAt?: string | null;
  status: "ACTIVE" | "REVOKED" | "EXPIRED" | "UNKNOWN";
};

export type DelegationRecord = {
  delegationId: string;
  delegatorPrincipalId: string;
  delegatePrincipalId: string;
  exactDelegatedScope: string;
  authorityCeiling: string;
  expiresAt: string | null;
  revokedAt: string | null;
  provenance: string;
  policyVersion: string;
};

export type DecisionSource =
  | "AUTO_POLICY"
  | "HUMAN_APPROVAL"
  | "OWNER_SESSION"
  | "WORKER_REQUEST"
  | "INTEGRATION_EVENT"
  | "OTHER";

/** AUTO_POLICY is a decisionSource, never a PrincipalType. */
export type ApprovalIssuerBinding = {
  issuerPrincipalId: string;
  issuerPrincipalType: PrincipalType;
  issuerChannel: string;
  /** Separate from identity — e.g. AUTO_POLICY progression. */
  decisionSource?: DecisionSource | null;
  displayIssuerLabel?: string;
};

export type ReceiptPrincipalProvenance = {
  requesterPrincipalId: string | null;
  requesterPrincipalType: PrincipalType | null;
  executorPrincipalId: string | null;
  executorPrincipalType: PrincipalType | null;
  approvalIssuerPrincipalId: string | null;
  approvalIssuerPrincipalType: PrincipalType | null;
  reviewerPrincipalId: string | null;
  reviewerPrincipalType: PrincipalType | null;
  resourceOwnerPrincipalId: string | null;
  resourceOwnerPrincipalType: PrincipalType | null;
  stageId: string | null;
  runId: string | null;
  actionId: string | null;
  operationId: string | null;
  evidenceOrigin: string | null;
};

export type OpenAiReviewEvidenceClass =
  | "LIVE_INDEPENDENT_OPENAI_REVIEW"
  | "FIXTURE"
  | "MOCK"
  | "CACHED_HISTORICAL"
  | "SELF_GENERATED"
  | "FABRICATED_FILE";

export type TenantFoundationStatus = {
  tenantNamespacePresent: boolean;
  /** Always false in Stage 1 unless a future stage proves enforcement. */
  tenantIsolationVerified: false;
  note: string;
};

export const DEFAULT_TENANT_NAMESPACE = "rick";

export const DISPLAY_LABEL_DENYLIST = [
  "michael",
  "owner",
  "human",
  "michael-cli",
  "michael-control-center",
  "michael-linear-ric7",
  "rick",
  "admin",
] as const;
