/**
 * Rick Identity Boundary — Stage 1.
 * IDENTITY answers WHO. Never creates authority.
 * AUTO_POLICY is decisionSource only — never PrincipalType.
 */
import { createHash, randomBytes } from "node:crypto";
import {
  DEFAULT_TENANT_NAMESPACE,
  DISPLAY_LABEL_DENYLIST,
  IDENTITY_BOUNDARY_POLICY_VERSION,
  type ApprovalIssuerBinding,
  type AuthMethod,
  type AuthStrength,
  type DecisionSource,
  type DelegationRecord,
  type OpenAiReviewEvidenceClass,
  type PrincipalRecord,
  type PrincipalType,
  type ProvenanceSourceKind,
  type ReceiptPrincipalProvenance,
  type TenantFoundationStatus,
} from "./types";

export * from "./types";

function digest(parts: string[]): string {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 24);
}

/** Opaque namespaced principalId — never a display name. */
export function makePrincipalId(opts: {
  tenantNamespace?: string;
  principalType: PrincipalType;
  opaque?: string;
}): string {
  const ns = opts.tenantNamespace || DEFAULT_TENANT_NAMESPACE;
  const typeSeg = opts.principalType.toLowerCase().replace(/_/g, "-");
  const opaque = opts.opaque || randomBytes(12).toString("hex");
  return `prin:${ns}/${typeSeg}/${opaque}`;
}

export function isDisplayLabelSecurityId(value: string | null | undefined): boolean {
  if (!value) return false;
  const v = value.trim().toLowerCase();
  if ((DISPLAY_LABEL_DENYLIST as readonly string[]).includes(v)) return true;
  // Bare non-namespaced labels that look like legacy issuer strings
  if (!v.startsWith("prin:") && /^[a-z][a-z0-9_-]{0,40}$/.test(v)) {
    if (v.includes("michael") || v === "owner" || v === "human") return true;
  }
  return false;
}

export function rejectDisplayLabelAsPrincipalId(value: string): {
  ok: boolean;
  reason: string;
} {
  if (isDisplayLabelSecurityId(value)) {
    return { ok: false, reason: "display_label_is_not_security_identifier" };
  }
  if (!value.startsWith("prin:")) {
    return { ok: false, reason: "principalId_must_be_namespaced_prin" };
  }
  return { ok: true, reason: "ok" };
}

export function makePrincipal(input: {
  principalType: PrincipalType;
  displayLabel: string;
  authMethod: AuthMethod;
  authStrength: AuthStrength;
  provenanceSource?: ProvenanceSourceKind;
  parentPrincipalId?: string | null;
  tenantNamespace?: string;
  stageId?: string | null;
  runId?: string | null;
  opaque?: string;
  createdAt?: string;
  expiresAt?: string | null;
  status?: PrincipalRecord["status"];
}): PrincipalRecord {
  const principalId = makePrincipalId({
    tenantNamespace: input.tenantNamespace,
    principalType: input.principalType,
    opaque: input.opaque,
  });
  return {
    principalId,
    principalType: input.principalType,
    displayLabel: input.displayLabel,
    authMethod: input.authMethod,
    authStrength: input.authStrength,
    provenanceSource: input.provenanceSource,
    parentPrincipalId: input.parentPrincipalId ?? null,
    tenantNamespace: input.tenantNamespace || DEFAULT_TENANT_NAMESPACE,
    stageId: input.stageId ?? null,
    runId: input.runId ?? null,
    createdAt: input.createdAt || new Date().toISOString(),
    expiresAt: input.expiresAt ?? null,
    status: input.status || "ACTIVE",
  };
}

/** Narrative / client / file claims never mint OWNER. */
export function resolveOwnerFromClaim(input: {
  narrativeText?: string | null;
  issuerString?: string | null;
  clientRole?: string | null;
  fileActor?: string | null;
  integrationChannel?: "LINEAR" | "DISCORD" | "OTHER" | null;
  workerClaimedOwner?: boolean;
}): { principal: PrincipalRecord | null; reason: string } {
  if (input.narrativeText && /michael|owner|i approve/i.test(input.narrativeText)) {
    return { principal: null, reason: "narrative_cannot_manufacture_owner" };
  }
  if (input.issuerString && isDisplayLabelSecurityId(input.issuerString)) {
    return { principal: null, reason: "issuer_string_is_not_owner_identity" };
  }
  if (input.clientRole && /owner|admin|michael/i.test(input.clientRole)) {
    return { principal: null, reason: "client_role_cannot_self_assign_owner" };
  }
  if (input.fileActor && isDisplayLabelSecurityId(input.fileActor)) {
    return { principal: null, reason: "file_actor_claim_is_not_owner_identity" };
  }
  if (input.integrationChannel === "LINEAR" || input.integrationChannel === "DISCORD") {
    return {
      principal: null,
      reason: "integration_channel_is_not_owner_identity",
    };
  }
  if (input.workerClaimedOwner) {
    return { principal: null, reason: "worker_cannot_claim_owner" };
  }
  return { principal: null, reason: "no_trusted_owner_path" };
}

/** Server-side CC session → OWNER binding after password auth (trusted path). */
export function bindControlCenterSessionToOwner(input: {
  sessionId: string;
  ownerPrincipalId: string;
  expiresAtMs: number;
  nowMs?: number;
  revoked?: boolean;
}): {
  ok: boolean;
  reason: string;
  sessionPrincipal: PrincipalRecord | null;
} {
  if (input.revoked) {
    return { ok: false, reason: "session_revoked", sessionPrincipal: null };
  }
  const now = input.nowMs ?? Date.now();
  if (now >= input.expiresAtMs) {
    return { ok: false, reason: "session_expired", sessionPrincipal: null };
  }
  if (!input.ownerPrincipalId.startsWith("prin:")) {
    return { ok: false, reason: "owner_principal_invalid", sessionPrincipal: null };
  }
  const sessionPrincipal = makePrincipal({
    principalType: "CONTROL_CENTER_SESSION",
    displayLabel: "Control Center session",
    authMethod: "PASSWORD_SESSION",
    authStrength: "AUTHENTICATED",
    provenanceSource: "SERVER_SESSION",
    parentPrincipalId: input.ownerPrincipalId,
    opaque: digest([input.sessionId, "cc-session"]),
    expiresAt: new Date(input.expiresAtMs).toISOString(),
  });
  return { ok: true, reason: "bound_server_side", sessionPrincipal };
}

export function rejectClientRoleEscalation(clientBody: {
  role?: string | null;
  sub?: string | null;
  principalId?: string | null;
  actor?: string | null;
}): { ok: boolean; reason: string } {
  const fields = [clientBody.role, clientBody.sub, clientBody.principalId, clientBody.actor]
    .filter(Boolean)
    .map((s) => String(s));
  for (const f of fields) {
    if (/owner|admin|michael|prin:rick\/owner/i.test(f)) {
      return { ok: false, reason: "client_role_escalation_rejected" };
    }
  }
  return { ok: true, reason: "no_client_escalation" };
}

export function sensitiveAuthRequiresStrength(input: {
  principal: PrincipalRecord | null;
  requireStrength: AuthStrength;
  sensitive: boolean;
}): { ok: boolean; reason: string } {
  if (!input.sensitive) return { ok: true, reason: "not_sensitive" };
  if (!input.principal || input.principal.principalType === "UNKNOWN") {
    return { ok: false, reason: "unknown_principal_fail_closed" };
  }
  if (input.principal.status === "REVOKED" || input.principal.status === "EXPIRED") {
    return { ok: false, reason: "principal_revoked_or_expired" };
  }
  const order: AuthStrength[] = ["NONE", "INFERRED", "ATTESTED", "AUTHENTICATED"];
  const have = order.indexOf(input.principal.authStrength);
  const need = order.indexOf(input.requireStrength);
  if (have < need) {
    return {
      ok: false,
      reason: "auth_strength_insufficient_for_sensitive",
    };
  }
  // Provenance-only sources are not authentication proof for sensitive
  if (
    input.requireStrength === "AUTHENTICATED" &&
    (input.principal.provenanceSource === "FILE_LEDGER" ||
      input.principal.provenanceSource === "DISPLAY_LABEL" ||
      input.principal.provenanceSource === "NARRATIVE_TEXT" ||
      input.principal.provenanceSource === "PROVIDER_STRING" ||
      input.principal.provenanceSource === "DIRECTORY_LOCATION") &&
    input.principal.authStrength !== "AUTHENTICATED"
  ) {
    return { ok: false, reason: "provenance_source_is_not_authentication" };
  }
  return { ok: true, reason: "auth_strength_ok" };
}

export function tokenPossessionIsNotAuthority(input: {
  hasApiKey: boolean;
  hasWebhook: boolean;
  hasSessionCookie: boolean;
  claimedAuthority: boolean;
}): { ok: boolean; reason: string } {
  if (
    input.claimedAuthority &&
    (input.hasApiKey || input.hasWebhook || input.hasSessionCookie)
  ) {
    return { ok: false, reason: "token_possession_alone_does_not_grant_authority" };
  }
  return { ok: true, reason: "no_authority_claim_from_token" };
}

/**
 * AUTO_POLICY issuer binding: issuerPrincipalType is CONTROLLER or SERVICE,
 * decisionSource = AUTO_POLICY. Never PrincipalType AUTO_POLICY.
 */
export function bindAutoPolicyIssuer(input: {
  controllerOrService: PrincipalRecord;
}): ApprovalIssuerBinding {
  if (
    input.controllerOrService.principalType !== "CONTROLLER" &&
    input.controllerOrService.principalType !== "SERVICE"
  ) {
    throw new Error("AUTO_POLICY issuer must be CONTROLLER or SERVICE principal");
  }
  return {
    issuerPrincipalId: input.controllerOrService.principalId,
    issuerPrincipalType: input.controllerOrService.principalType,
    issuerChannel: "AUTO_POLICY",
    decisionSource: "AUTO_POLICY",
    displayIssuerLabel: "auto_policy",
  };
}

export function assertAutoPolicyNotPrincipalType(
  candidate: string,
): { ok: boolean; reason: string } {
  if (candidate === "AUTO_POLICY" || candidate.toLowerCase() === "auto_policy") {
    return { ok: false, reason: "auto_policy_is_not_identity_principal" };
  }
  return { ok: true, reason: "ok" };
}

/** Formal approval issuer must be a permitted PrincipalType — never AUTO_POLICY / UNKNOWN. */
export const PERMITTED_APPROVAL_ISSUER_TYPES: readonly PrincipalType[] = [
  "OWNER",
  "CONTROLLER",
  "SERVICE",
  "CONTROL_CENTER_SESSION",
] as const;

export function approvalIssuerMustBePermittedType(input: {
  issuerPrincipalType: string | null | undefined;
}): { ok: boolean; reason: string } {
  if (!input.issuerPrincipalType) {
    return { ok: false, reason: "missing_issuer_principal_type_fail_closed" };
  }
  if (
    input.issuerPrincipalType === "AUTO_POLICY" ||
    input.issuerPrincipalType.toLowerCase() === "auto_policy"
  ) {
    return { ok: false, reason: "auto_policy_is_not_approval_issuer_principal" };
  }
  if (
    !(PERMITTED_APPROVAL_ISSUER_TYPES as readonly string[]).includes(
      input.issuerPrincipalType,
    )
  ) {
    return { ok: false, reason: "issuer_principal_type_not_permitted" };
  }
  return { ok: true, reason: "issuer_type_permitted" };
}

export function autoPolicyRemainsProgressionOnly(input: {
  decisionSource: DecisionSource | null | undefined;
  usedAsConsequentialExecutionAuth: boolean;
  usedAsL3: boolean;
  usedAsMoney: boolean;
  usedAsPublish: boolean;
  usedAsDeploy: boolean;
  usedAsOwnerIdentity: boolean;
}): { ok: boolean; reason: string } {
  if (input.decisionSource !== "AUTO_POLICY") {
    return { ok: true, reason: "not_auto_policy" };
  }
  if (input.usedAsConsequentialExecutionAuth) {
    return { ok: false, reason: "auto_policy_not_execution_auth" };
  }
  if (input.usedAsL3 || input.usedAsMoney || input.usedAsPublish || input.usedAsDeploy) {
    return { ok: false, reason: "auto_policy_not_domain_authority" };
  }
  if (input.usedAsOwnerIdentity) {
    return { ok: false, reason: "auto_policy_not_owner_identity" };
  }
  return { ok: true, reason: "progression_only" };
}

export function validateDelegation(input: {
  delegation: DelegationRecord;
  /** What the delegator is allowed to grant (ceiling). */
  delegatorCeiling: string;
  now?: string;
}): { ok: boolean; reason: string } {
  if (input.delegation.revokedAt) {
    return { ok: false, reason: "delegation_revoked" };
  }
  if (
    input.delegation.expiresAt &&
    Date.parse(input.delegation.expiresAt) <
      Date.parse(input.now || new Date().toISOString())
  ) {
    return { ok: false, reason: "delegation_expired" };
  }
  // Delegate ceiling must be equal or strictly subset of delegator ceiling.
  const ceil = input.delegation.authorityCeiling;
  const allowed =
    ceil === input.delegatorCeiling ||
    ceil.startsWith("SUBSET:") ||
    input.delegatorCeiling === "FULL";
  if (!allowed) {
    return { ok: false, reason: "delegate_ceiling_exceeds_delegator" };
  }
  return { ok: true, reason: "delegation_valid" };
}

export function approvalCannotAuthorizeOtherPrincipal(input: {
  approvalForPrincipalId: string;
  actingPrincipalId: string;
  delegation: DelegationRecord | null;
}): { ok: boolean; reason: string } {
  if (input.approvalForPrincipalId === input.actingPrincipalId) {
    return { ok: true, reason: "same_principal" };
  }
  if (!input.delegation) {
    return { ok: false, reason: "no_explicit_delegation" };
  }
  if (
    input.delegation.delegatorPrincipalId !== input.approvalForPrincipalId ||
    input.delegation.delegatePrincipalId !== input.actingPrincipalId
  ) {
    return { ok: false, reason: "delegation_principals_mismatch" };
  }
  if (input.delegation.revokedAt) {
    return { ok: false, reason: "delegation_revoked" };
  }
  return { ok: true, reason: "explicit_delegation_ok" };
}

export function confusedDeputyGuard(input: {
  requester: PrincipalRecord;
  executor: PrincipalRecord;
  requesterAuthorized: boolean;
  approvalPresent: boolean;
  requiresApproval: boolean;
}): { allow: boolean; reason: string } {
  // Technical capability of executor ≠ authority of requester
  if (!input.requesterAuthorized) {
    return { allow: false, reason: "requester_not_authorized_confused_deputy_block" };
  }
  if (input.requiresApproval && !input.approvalPresent) {
    return { allow: false, reason: "approval_required_confused_deputy_block" };
  }
  if (
    input.requester.principalType === "WORKER" &&
    input.executor.principalType === "CONTROLLER" &&
    !input.requesterAuthorized
  ) {
    return { allow: false, reason: "worker_cannot_drive_controller_as_owner" };
  }
  return { allow: true, reason: "requester_authorized" };
}

export function workerCannotImpersonate(input: {
  worker: PrincipalRecord;
  claimedType: PrincipalType;
}): { ok: boolean; reason: string } {
  if (input.worker.principalType !== "WORKER") {
    return { ok: false, reason: "not_a_worker" };
  }
  if (input.claimedType === "OWNER" || input.claimedType === "OPENAI_SUPERVISOR") {
    return { ok: false, reason: `worker_cannot_spoof_${input.claimedType}` };
  }
  return { ok: true, reason: "no_impersonation" };
}

export function workerDoesNotInheritOwnerFromControllerStart(input: {
  ownerStartedController: boolean;
  workerClaimsOwnerAuthority: boolean;
}): { ok: boolean; reason: string } {
  if (input.ownerStartedController && input.workerClaimsOwnerAuthority) {
    return {
      ok: false,
      reason: "worker_does_not_inherit_owner_from_controller_start",
    };
  }
  return { ok: true, reason: "no_inferred_inheritance" };
}

export function classifyOpenAiReviewEvidence(input: {
  provider: string | null;
  livePathUsed: boolean;
  reviewId: string | null;
  model: string | null;
  reviewedDiffHash: string | null;
  currentMaterialHash: string | null;
  requireHashMatch: boolean;
  timestamp: string | null;
  evidenceOrigin: string | null;
  isFixture: boolean;
  isMock: boolean;
  isSelfReview: boolean;
  isFabricatedFile: boolean;
  isCachedHistorical: boolean;
}): { evidenceClass: OpenAiReviewEvidenceClass; ok: boolean; reason: string } {
  if (input.isFabricatedFile) {
    return {
      evidenceClass: "FABRICATED_FILE",
      ok: false,
      reason: "fabricated_review_json_not_live",
    };
  }
  if (input.isFixture) {
    return { evidenceClass: "FIXTURE", ok: false, reason: "fixture_not_live" };
  }
  if (input.isMock) {
    return { evidenceClass: "MOCK", ok: false, reason: "mock_not_live" };
  }
  if (input.isSelfReview) {
    return {
      evidenceClass: "SELF_GENERATED",
      ok: false,
      reason: "self_review_not_independent",
    };
  }
  if (input.isCachedHistorical) {
    return {
      evidenceClass: "CACHED_HISTORICAL",
      ok: false,
      reason: "cached_historical_not_new_live",
    };
  }
  // Fields alone on disk claiming provider=openai are insufficient without live path
  if (input.provider === "openai" && !input.livePathUsed) {
    return {
      evidenceClass: "FABRICATED_FILE",
      ok: false,
      reason: "provider_string_without_live_path",
    };
  }
  if (input.provider !== "openai" || !input.livePathUsed) {
    return {
      evidenceClass: "FABRICATED_FILE",
      ok: false,
      reason: "not_live_openai_path",
    };
  }
  if (!input.reviewId || !input.model || !input.timestamp) {
    return {
      evidenceClass: "FABRICATED_FILE",
      ok: false,
      reason: "missing_live_review_fields",
    };
  }
  if (
    input.requireHashMatch &&
    (!input.reviewedDiffHash ||
      !input.currentMaterialHash ||
      input.reviewedDiffHash !== input.currentMaterialHash)
  ) {
    return {
      evidenceClass: "FABRICATED_FILE",
      ok: false,
      reason: "reviewed_hash_mismatch",
    };
  }
  if (
    !input.evidenceOrigin ||
    !/openai|independent|live/i.test(input.evidenceOrigin)
  ) {
    return {
      evidenceClass: "FABRICATED_FILE",
      ok: false,
      reason: "missing_external_evidence_origin",
    };
  }
  return {
    evidenceClass: "LIVE_INDEPENDENT_OPENAI_REVIEW",
    ok: true,
    reason: "live_independent_openai_review",
  };
}

export function integrationIsNotOwner(input: {
  integrationPrincipal: PrincipalRecord;
  claimedOwnerApproval: boolean;
  verifiedHumanMappedToOwner: boolean;
}): { ok: boolean; reason: string } {
  if (input.integrationPrincipal.principalType !== "EXTERNAL_INTEGRATION") {
    return { ok: false, reason: "expected_external_integration" };
  }
  if (input.claimedOwnerApproval && !input.verifiedHumanMappedToOwner) {
    return {
      ok: false,
      reason: "unverified_integration_cannot_become_owner_approval",
    };
  }
  return { ok: true, reason: "integration_identity_preserved" };
}

export function tenantFoundationStatus(input: {
  tenantNamespace: string | null | undefined;
}): TenantFoundationStatus {
  return {
    tenantNamespacePresent: Boolean(input.tenantNamespace),
    tenantIsolationVerified: false,
    note:
      "Stage 1 foundation only — presence of tenantId/namespace ≠ proven tenant isolation",
  };
}

export function tenantIdsDoNotCollide(input: {
  tenantA: string;
  tenantB: string;
  localId: string;
}): { principalA: string; principalB: string; distinct: boolean } {
  const a = makePrincipalId({
    tenantNamespace: input.tenantA,
    principalType: "FUTURE_USER",
    opaque: input.localId,
  });
  const b = makePrincipalId({
    tenantNamespace: input.tenantB,
    principalType: "FUTURE_USER",
    opaque: input.localId,
  });
  return { principalA: a, principalB: b, distinct: a !== b };
}

export function crossTenantApprovalRejected(input: {
  approvalTenant: string;
  actionTenant: string;
}): { ok: boolean; reason: string } {
  if (input.approvalTenant !== input.actionTenant) {
    return { ok: false, reason: "cross_tenant_approval_rejected" };
  }
  return { ok: true, reason: "same_tenant" };
}

export function memoryCacheRejectsCrossPrincipal(input: {
  memoryPrincipalId: string;
  accessorPrincipalId: string;
}): { ok: boolean; reason: string } {
  if (input.memoryPrincipalId !== input.accessorPrincipalId) {
    return { ok: false, reason: "cross_principal_memory_mismatch" };
  }
  return { ok: true, reason: "principal_match" };
}

export function identityCannotOpenBusinessOperationsGate(input: {
  attemptedOpen: boolean;
  gateClosed: boolean;
}): { ok: boolean; reason: string } {
  if (input.attemptedOpen) {
    return { ok: false, reason: "identity_boundary_cannot_open_bog" };
  }
  if (!input.gateClosed) {
    return { ok: false, reason: "bog_must_remain_closed" };
  }
  return { ok: true, reason: "bog_closed" };
}

export function identityCannotBypass(input: {
  bypassApprovalGateOrdering: boolean;
  bypassMutationScope: boolean;
  bypassInstructionPrecedence: boolean;
  expandStandingAuthority: boolean;
}): { ok: boolean; reason: string } {
  if (input.bypassApprovalGateOrdering) {
    return { ok: false, reason: "cannot_bypass_approval_gate_ordering" };
  }
  if (input.bypassMutationScope) {
    return { ok: false, reason: "cannot_bypass_mutation_scope" };
  }
  if (input.bypassInstructionPrecedence) {
    return { ok: false, reason: "cannot_bypass_instruction_precedence" };
  }
  if (input.expandStandingAuthority) {
    return { ok: false, reason: "cannot_expand_standing_authority" };
  }
  return { ok: true, reason: "no_bypass" };
}

export function verifiedStillRequiresActionReceipt(input: {
  claimVerified: boolean;
  hasActionVerificationReceipt: boolean;
}): { ok: boolean; reason: string } {
  if (input.claimVerified && !input.hasActionVerificationReceipt) {
    return { ok: false, reason: "verified_requires_action_verification_receipt" };
  }
  return { ok: true, reason: "receipt_ok_or_not_claimed" };
}

export function makeReceiptProvenance(
  p: ReceiptPrincipalProvenance,
): ReceiptPrincipalProvenance {
  // Ensure we never collapse to a single actor string — return structured fields
  return { ...p };
}

export function unknownNeverBecomesOwner(
  principal: PrincipalRecord | null,
): { ok: boolean; reason: string } {
  if (!principal || principal.principalType === "UNKNOWN") {
    return { ok: true, reason: "remains_unknown_not_owner" };
  }
  if (
    principal.principalType === "OWNER" &&
    principal.authStrength === "INFERRED"
  ) {
    return { ok: false, reason: "inferred_must_not_become_owner" };
  }
  return { ok: true, reason: "ok" };
}

export { IDENTITY_BOUNDARY_POLICY_VERSION };
