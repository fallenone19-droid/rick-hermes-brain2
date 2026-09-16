/**
 * Thin adapters — classify existing approval kinds without rewriting ledgers.
 */
import type { FormalApprovalRecord } from "./types";
import { makeFormalApproval } from "./approvals";
import { APPROVAL_GATE_ORDERING_POLICY_VERSION } from "./types";

/** Map AUTO_POLICY ledger semantics → progression decision (not execution auth).
 * Identity Boundary: issuerPrincipalType is CONTROLLER (never AUTO_POLICY).
 * decisionSource = AUTO_POLICY separately.
 */
export function adaptAutoPolicyProgression(input: {
  approvalId: string;
  stageId: string;
  roadmapHash: string;
  stageSpecHash: string;
  sourceCommit: string;
  policyVersion?: string;
  issuedAt: string;
  /** Optional Identity Boundary controller principal id. */
  issuerPrincipalId?: string | null;
}): FormalApprovalRecord {
  return makeFormalApproval({
    approvalId: input.approvalId,
    approvalClass: "AUTO_POLICY_PROGRESSION",
    subjectKind: "STAGE",
    stageId: input.stageId,
    actionId: null,
    toolName: null,
    targetHash: null,
    mutationScopeHash: null,
    diffHash: null,
    sourceCommit: input.sourceCommit,
    authorityClass: "STANDING_AUTHORITY",
    policyClass: "ROADMAP_STAGE",
    policyVersion: input.policyVersion || APPROVAL_GATE_ORDERING_POLICY_VERSION,
    issuer: "auto_policy",
    issuerChannel: "AUTO_POLICY",
    issuerPrincipalId: input.issuerPrincipalId ?? null,
    issuerPrincipalType: "CONTROLLER",
    decisionSource: "AUTO_POLICY",
    issuedAt: input.issuedAt,
    expiresAt: null,
    status: "CONSUMED",
    isProgressionDecision: true,
  });
}

export function adaptToolApproval(input: {
  approvalId: string;
  toolName: string;
  actionId: string;
  paramHash: string;
  stageId?: string | null;
  issuer?: string;
  issuedAt: string;
  expiresAt?: string | null;
  status?: FormalApprovalRecord["status"];
  diffHash?: string | null;
}): FormalApprovalRecord {
  return makeFormalApproval({
    approvalId: input.approvalId,
    approvalClass: "TOOL_ACTION",
    subjectKind: "TOOL_ACTION",
    stageId: input.stageId ?? null,
    actionId: input.actionId,
    toolName: input.toolName,
    targetHash: input.paramHash,
    mutationScopeHash: null,
    diffHash: input.diffHash ?? null,
    sourceCommit: null,
    authorityClass: "HUMAN_PRINCIPAL",
    policyClass: "APPROVAL_CONSUME",
    issuer: input.issuer || "human",
    issuerChannel: "TOOL_LEDGER",
    issuedAt: input.issuedAt,
    expiresAt: input.expiresAt ?? null,
    status: input.status || "APPROVED",
    isProgressionDecision: false,
  });
}

export function adaptHumanStageApproval(input: {
  approvalId: string;
  stageId: string;
  sourceCommit?: string | null;
  issuerChannel: FormalApprovalRecord["issuerChannel"];
  issuer: string;
  issuedAt: string;
  expiresAt?: string | null;
  status?: FormalApprovalRecord["status"];
}): FormalApprovalRecord {
  return makeFormalApproval({
    approvalId: input.approvalId,
    approvalClass: "STAGE",
    subjectKind: "STAGE",
    stageId: input.stageId,
    actionId: "approve",
    toolName: null,
    targetHash: null,
    mutationScopeHash: null,
    diffHash: null,
    sourceCommit: input.sourceCommit ?? null,
    authorityClass: "HUMAN_PRINCIPAL",
    policyClass: "APPROVAL_CONSUME",
    issuer: input.issuer,
    issuerChannel: input.issuerChannel,
    issuedAt: input.issuedAt,
    expiresAt: input.expiresAt ?? null,
    status: input.status || "APPROVED",
    isProgressionDecision: false,
  });
}
