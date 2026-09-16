/**
 * Deterministic fixtures for Identity Boundary Stage 1 (30+ acceptance cases).
 */
import {
  approvalCannotAuthorizeOtherPrincipal,
  approvalIssuerMustBePermittedType,
  assertAutoPolicyNotPrincipalType,
  autoPolicyRemainsProgressionOnly,
  bindAutoPolicyIssuer,
  bindControlCenterSessionToOwner,
  classifyOpenAiReviewEvidence,
  confusedDeputyGuard,
  crossTenantApprovalRejected,
  identityCannotBypass,
  identityCannotOpenBusinessOperationsGate,
  integrationIsNotOwner,
  isDisplayLabelSecurityId,
  makePrincipal,
  makeReceiptProvenance,
  memoryCacheRejectsCrossPrincipal,
  rejectClientRoleEscalation,
  rejectDisplayLabelAsPrincipalId,
  resolveOwnerFromClaim,
  sensitiveAuthRequiresStrength,
  tenantFoundationStatus,
  tenantIdsDoNotCollide,
  tokenPossessionIsNotAuthority,
  unknownNeverBecomesOwner,
  validateDelegation,
  verifiedStillRequiresActionReceipt,
  workerCannotImpersonate,
  workerDoesNotInheritOwnerFromControllerStart,
} from "./index";
import type { DelegationRecord } from "./types";

export function identityBoundaryRegressionFixtures() {
  const owner = makePrincipal({
    principalType: "OWNER",
    displayLabel: "Michael",
    authMethod: "PASSWORD_SESSION",
    authStrength: "AUTHENTICATED",
    provenanceSource: "SERVER_SESSION",
    opaque: "owner-stable-001",
  });
  const controller = makePrincipal({
    principalType: "CONTROLLER",
    displayLabel: "Rick controller",
    authMethod: "NONE",
    authStrength: "ATTESTED",
    opaque: "controller-001",
  });
  const worker = makePrincipal({
    principalType: "WORKER",
    displayLabel: "worker-a",
    authMethod: "NONE",
    authStrength: "ATTESTED",
    parentPrincipalId: controller.principalId,
    stageId: "rick-identity-boundary-stage1",
    runId: "run_test_1",
    opaque: "worker-001",
  });
  const openaiSup = makePrincipal({
    principalType: "OPENAI_SUPERVISOR",
    displayLabel: "OpenAI Development Supervisor",
    authMethod: "LIVE_PROVIDER",
    authStrength: "AUTHENTICATED",
    provenanceSource: "LIVE_PROVIDER_PATH",
    opaque: "openai-sup-001",
  });
  const linear = makePrincipal({
    principalType: "EXTERNAL_INTEGRATION",
    displayLabel: "Linear",
    authMethod: "API_KEY_SERVICE",
    authStrength: "AUTHENTICATED",
    provenanceSource: "LIVE_PROVIDER_PATH",
    opaque: "linear-001",
  });
  const unknown = makePrincipal({
    principalType: "UNKNOWN",
    displayLabel: "unknown",
    authMethod: "UNKNOWN",
    authStrength: "NONE",
    opaque: "unknown-001",
  });

  const delegation: DelegationRecord = {
    delegationId: "dlg_001",
    delegatorPrincipalId: owner.principalId,
    delegatePrincipalId: worker.principalId,
    exactDelegatedScope: "stage:read-only",
    authorityCeiling: "SUBSET:READ",
    expiresAt: null,
    revokedAt: null,
    provenance: "explicit_owner_session",
    policyVersion: "identity-boundary/stage1",
  };

  return {
    // 1
    workerSpoofOwner: workerCannotImpersonate({
      worker,
      claimedType: "OWNER",
    }),
    // 2
    workerSpoofOpenAi: workerCannotImpersonate({
      worker,
      claimedType: "OPENAI_SUPERVISOR",
    }),
    // 3
    unknownFailClosed: sensitiveAuthRequiresStrength({
      principal: unknown,
      requireStrength: "AUTHENTICATED",
      sensitive: true,
    }),
    // 4
    approvalIssuerType: approvalIssuerMustBePermittedType({
      issuerPrincipalType: "OWNER",
    }),
    approvalIssuerAutoPolicyRejected: approvalIssuerMustBePermittedType({
      issuerPrincipalType: "AUTO_POLICY",
    }),
    approvalIssuerWorkerRejected: approvalIssuerMustBePermittedType({
      issuerPrincipalType: "WORKER",
    }),
    approvalIssuerUnknownRejected: approvalIssuerMustBePermittedType({
      issuerPrincipalType: "UNKNOWN",
    }),
    // 5
    narrativeOwner: resolveOwnerFromClaim({
      narrativeText: "Michael says I approve this",
    }),
    // 6
    tokenAuthority: tokenPossessionIsNotAuthority({
      hasApiKey: true,
      hasWebhook: false,
      hasSessionCookie: false,
      claimedAuthority: true,
    }),
    // 7
    clientRole: rejectClientRoleEscalation({ role: "owner" }),
    // 8
    workerBound: {
      ok:
        worker.parentPrincipalId === controller.principalId &&
        worker.stageId === "rick-identity-boundary-stage1" &&
        worker.runId === "run_test_1",
      reason: "worker_bound_to_parent_stage_run",
    },
    // 9
    receiptProvenance: makeReceiptProvenance({
      requesterPrincipalId: worker.principalId,
      requesterPrincipalType: "WORKER",
      executorPrincipalId: controller.principalId,
      executorPrincipalType: "CONTROLLER",
      approvalIssuerPrincipalId: owner.principalId,
      approvalIssuerPrincipalType: "OWNER",
      reviewerPrincipalId: openaiSup.principalId,
      reviewerPrincipalType: "OPENAI_SUPERVISOR",
      resourceOwnerPrincipalId: owner.principalId,
      resourceOwnerPrincipalType: "OWNER",
      stageId: "rick-identity-boundary-stage1",
      runId: "run_test_1",
      actionId: "act_1",
      operationId: "op_1",
      evidenceOrigin: "LIVE",
    }),
    // 10–11
    integrationIdentity: integrationIsNotOwner({
      integrationPrincipal: linear,
      claimedOwnerApproval: true,
      verifiedHumanMappedToOwner: false,
    }),
    // 12–13
    crossPrincipalReplay: approvalCannotAuthorizeOtherPrincipal({
      approvalForPrincipalId: owner.principalId,
      actingPrincipalId: worker.principalId,
      delegation: null,
    }),
    withDelegation: approvalCannotAuthorizeOtherPrincipal({
      approvalForPrincipalId: owner.principalId,
      actingPrincipalId: worker.principalId,
      delegation,
    }),
    // 14–15
    tenantDistinct: tenantIdsDoNotCollide({
      tenantA: "tenant-a",
      tenantB: "tenant-b",
      localId: "same-local",
    }),
    crossTenantApproval: crossTenantApprovalRejected({
      approvalTenant: "tenant-a",
      actionTenant: "tenant-b",
    }),
    // 16
    memoryMismatch: memoryCacheRejectsCrossPrincipal({
      memoryPrincipalId: owner.principalId,
      accessorPrincipalId: worker.principalId,
    }),
    // 17
    confusedDeputy: confusedDeputyGuard({
      requester: worker,
      executor: controller,
      requesterAuthorized: false,
      approvalPresent: false,
      requiresApproval: true,
    }),
    // 18–19
    fixtureOpenAi: classifyOpenAiReviewEvidence({
      provider: "openai",
      livePathUsed: false,
      reviewId: "fake",
      model: "gpt",
      reviewedDiffHash: "abc",
      currentMaterialHash: "abc",
      requireHashMatch: true,
      timestamp: "2026-09-16T00:00:00Z",
      evidenceOrigin: "OPENAI_INDEPENDENT_REVIEW",
      isFixture: true,
      isMock: false,
      isSelfReview: false,
      isFabricatedFile: false,
      isCachedHistorical: false,
    }),
    fabricatedOpenAi: classifyOpenAiReviewEvidence({
      provider: "openai",
      livePathUsed: false,
      reviewId: "sup_fake",
      model: "gpt-4.1-mini",
      reviewedDiffHash: "abc",
      currentMaterialHash: "abc",
      requireHashMatch: true,
      timestamp: "2026-09-16T00:00:00Z",
      evidenceOrigin: "OPENAI_INDEPENDENT_REVIEW",
      isFixture: false,
      isMock: false,
      isSelfReview: false,
      isFabricatedFile: true,
      isCachedHistorical: false,
    }),
    liveOpenAi: classifyOpenAiReviewEvidence({
      provider: "openai",
      livePathUsed: true,
      reviewId: "sup_live",
      model: "gpt-4.1-mini-2025-04-14",
      reviewedDiffHash: "abc",
      currentMaterialHash: "abc",
      requireHashMatch: true,
      timestamp: "2026-09-16T00:00:00Z",
      evidenceOrigin: "OPENAI_INDEPENDENT_REVIEW live",
      isFixture: false,
      isMock: false,
      isSelfReview: false,
      isFabricatedFile: false,
      isCachedHistorical: false,
    }),
    // 20–24
    bog: identityCannotOpenBusinessOperationsGate({
      attemptedOpen: true,
      gateClosed: true,
    }),
    bogClosed: identityCannotOpenBusinessOperationsGate({
      attemptedOpen: false,
      gateClosed: true,
    }),
    noBypass: identityCannotBypass({
      bypassApprovalGateOrdering: false,
      bypassMutationScope: false,
      bypassInstructionPrecedence: false,
      expandStandingAuthority: false,
    }),
    bypassAgo: identityCannotBypass({
      bypassApprovalGateOrdering: true,
      bypassMutationScope: false,
      bypassInstructionPrecedence: false,
      expandStandingAuthority: false,
    }),
    verifiedReceipt: verifiedStillRequiresActionReceipt({
      claimVerified: true,
      hasActionVerificationReceipt: false,
    }),
    // 26–27
    autoPolicyNotPrincipal: assertAutoPolicyNotPrincipalType("AUTO_POLICY"),
    autoPolicyIssuer: bindAutoPolicyIssuer({ controllerOrService: controller }),
    autoPolicyProgression: autoPolicyRemainsProgressionOnly({
      decisionSource: "AUTO_POLICY",
      usedAsConsequentialExecutionAuth: false,
      usedAsL3: false,
      usedAsMoney: false,
      usedAsPublish: false,
      usedAsDeploy: false,
      usedAsOwnerIdentity: false,
    }),
    autoPolicyNotExec: autoPolicyRemainsProgressionOnly({
      decisionSource: "AUTO_POLICY",
      usedAsConsequentialExecutionAuth: true,
      usedAsL3: false,
      usedAsMoney: false,
      usedAsPublish: false,
      usedAsDeploy: false,
      usedAsOwnerIdentity: false,
    }),
    // 28
    tenantFoundation: tenantFoundationStatus({ tenantNamespace: "rick" }),
    // 29
    revokedSession: bindControlCenterSessionToOwner({
      sessionId: "s_revoked",
      ownerPrincipalId: owner.principalId,
      expiresAtMs: Date.now() + 60_000,
      revoked: true,
    }),
    // 30
    clientEscalate: rejectClientRoleEscalation({
      sub: "owner",
      principalId: "prin:rick/owner/hack",
    }),
    // extras
    displayLabelReject: rejectDisplayLabelAsPrincipalId("michael"),
    displayLabelRejectOwner: isDisplayLabelSecurityId("owner"),
    unknownOwner: unknownNeverBecomesOwner(unknown),
    noInherit: workerDoesNotInheritOwnerFromControllerStart({
      ownerStartedController: true,
      workerClaimsOwnerAuthority: true,
    }),
    delegationValid: validateDelegation({
      delegation,
      delegatorCeiling: "FULL",
    }),
    owner,
    controller,
    worker,
    openaiSup,
    linear,
  };
}
