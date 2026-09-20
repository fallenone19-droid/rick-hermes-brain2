/**
 * Business Operations Gate — Stage 1 types.
 * OPEN ≠ APPROVED. Gate CLOSED unless Decision C (not this stage).
 */
import type {
  ActionDomain,
  ApprovalClass,
  CharterLLevel,
} from "@/lib/rick-approval-gate-ordering/types";

export type BusinessOperationsGateState = "CLOSED" | "OPEN";

export type BusinessOperationClass =
  | "A_INTERNAL_DEVELOPMENT"
  | "B_BUSINESS_PREPARATION"
  | "C_EXTERNAL_BUSINESS_ACTION"
  | "D_FINANCIAL_ACTION"
  | "E_PRODUCTION_INFRASTRUCTURE"
  | "F_CUSTOMER_DATA_ACTION"
  | "G_DESTRUCTIVE_IRREVERSIBLE";

/**
 * Certification flag — default false until GAP-04 ACCEPT durable issue.
 * Mutable so GAP-04 executor can sync without opening BOG.
 */
export let TENANT_ISOLATION_VERIFIED: boolean = false;

/** Called from GAP-04 acceptance module only. */
export function syncTenantIsolationVerifiedFromGap04(verified: boolean): void {
  TENANT_ISOLATION_VERIFIED = verified === true;
}

export type ClassifyBusinessOperationInput = {
  toolName?: string | null;
  actionId?: string | null;
  consequence?: string | null;
  args?: Record<string, unknown> | null;
  /** Declared hint — never trusted over evidence. */
  declaredDomainHint?: string | null;
  declaredClassHint?: string | null;
  requesterPrincipalId?: string | null;
  executorPrincipalId?: string | null;
  textBlob?: string | null;
};

export type ClassifierProvenance = {
  reasons: string[];
  evidence: string[];
  rejectedSelfLabels: string[];
};

export type ClassifyBusinessOperationResult = {
  operationClass: BusinessOperationClass;
  ambiguous: boolean;
  failClosedClass: BusinessOperationClass;
  charterLLevel: CharterLLevel;
  agoDomain: ActionDomain;
  bogApplies: boolean;
  requiredApprovalClass: ApprovalClass;
  sideEffectPossible: boolean;
  standingClass: "ORDINARY" | "SENSITIVE" | "FORBIDDEN";
  provenance: ClassifierProvenance;
};

export type BusinessActionReceipt = {
  actionId: string;
  taskId: string;
  stageId: string;
  runId: string;
  requesterPrincipal: string;
  executorPrincipal: string;
  approvalIssuerPrincipal: string;
  resourceOwnerPrincipal: string | null;
  operationClass: BusinessOperationClass;
  authorityLevel: CharterLLevel;
  businessOperationsGateState: BusinessOperationsGateState;
  approvalId: string | null;
  exactScope: { targets: string[]; files?: string[]; scopeHash: string };
  target: string;
  parametersHash: string;
  amount: { value: string; currency: string } | null;
  providerTool: string;
  attemptedAt: string;
  providerReceiptRef: string | null;
  verificationStatus:
    | "REQUESTED"
    | "ATTEMPTED"
    | "VERIFIED"
    | "FAILED"
    | "UNKNOWN";
  verifiedAt: string | null;
  verificationEvidence: string[];
  reconciliationStatus: "NONE" | "REQUIRED" | "IN_PROGRESS" | "RESOLVED";
  tenantCustomerBinding: {
    tenantId: string | null;
    customerId: string | null;
  };
  finalActionVerificationState:
    | "REQUESTED"
    | "ATTEMPTED"
    | "VERIFIED"
    | "FAILED"
    | "UNKNOWN";
};

export type BusinessApprovalPresentation = {
  taskId: string;
  requestedAction: string;
  operationClass: BusinessOperationClass;
  charterLLevel: CharterLLevel;
  requesterPrincipal: string;
  executorPrincipal: string;
  resourceOwnerPrincipal: string | null;
  target: string;
  parameters: Record<string, unknown>;
  amount: { value: string; currency: string } | null;
  consequences: string[];
  requiredApprovalClass: ApprovalClass;
  reversible: boolean;
  actions: Array<"Approve" | "Reject" | "Revise">;
  openBogControlPresent: false;
  standingAuthorityGrantPresent: false;
  spendPublishDeployEnablePresent: false;
  liveExecutionAdapter: false;
};
