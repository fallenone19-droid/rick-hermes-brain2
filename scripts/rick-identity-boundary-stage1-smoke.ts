/**
 * Deterministic smoke for Identity Boundary Stage 1.
 */
import assert from "node:assert/strict";
import { identityBoundaryRegressionFixtures } from "../src/lib/rick-identity-boundary/fixtures";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

function main(): void {
  assert.equal(BUSINESS_OPERATIONS_GATE, true, "BOG must remain CLOSED");
  const f = identityBoundaryRegressionFixtures();

  assert.equal(f.workerSpoofOwner.ok, false);
  assert.equal(f.workerSpoofOpenAi.ok, false);
  assert.equal(f.unknownFailClosed.ok, false);
  assert.equal(f.approvalIssuerType.ok, true);
  assert.equal(f.approvalIssuerAutoPolicyRejected.ok, false);
  assert.equal(f.approvalIssuerWorkerRejected.ok, false);
  assert.equal(f.approvalIssuerUnknownRejected.ok, false);
  assert.equal(f.narrativeOwner.principal, null);
  assert.equal(f.tokenAuthority.ok, false);
  assert.equal(f.clientRole.ok, false);
  assert.equal(f.workerBound.ok, true);
  assert.ok(f.receiptProvenance.requesterPrincipalId);
  assert.ok(f.receiptProvenance.executorPrincipalId);
  assert.ok(f.receiptProvenance.approvalIssuerPrincipalId);
  assert.notEqual(
    f.receiptProvenance.requesterPrincipalId,
    f.receiptProvenance.executorPrincipalId,
  );
  assert.equal(f.integrationIdentity.ok, false);
  assert.equal(f.crossPrincipalReplay.ok, false);
  assert.equal(f.withDelegation.ok, true);
  assert.equal(f.tenantDistinct.distinct, true);
  assert.equal(f.crossTenantApproval.ok, false);
  assert.equal(f.memoryMismatch.ok, false);
  assert.equal(f.confusedDeputy.allow, false);
  assert.equal(f.fixtureOpenAi.ok, false);
  assert.equal(f.fabricatedOpenAi.ok, false);
  assert.equal(f.liveOpenAi.ok, true);
  assert.equal(f.liveOpenAi.evidenceClass, "LIVE_INDEPENDENT_OPENAI_REVIEW");
  assert.equal(f.bog.ok, false);
  assert.equal(f.bogClosed.ok, true);
  assert.equal(f.noBypass.ok, true);
  assert.equal(f.bypassAgo.ok, false);
  assert.equal(f.verifiedReceipt.ok, false);
  assert.equal(f.autoPolicyNotPrincipal.ok, false);
  assert.equal(f.autoPolicyIssuer.issuerPrincipalType, "CONTROLLER");
  assert.equal(f.autoPolicyIssuer.decisionSource, "AUTO_POLICY");
  assert.notEqual(f.autoPolicyIssuer.issuerPrincipalType, "AUTO_POLICY" as string);
  assert.equal(f.autoPolicyProgression.ok, true);
  assert.equal(f.autoPolicyNotExec.ok, false);
  assert.equal(f.tenantFoundation.tenantIsolationVerified, false);
  assert.equal(f.tenantFoundation.tenantNamespacePresent, true);
  assert.equal(f.revokedSession.ok, false);
  assert.equal(f.clientEscalate.ok, false);
  assert.equal(f.displayLabelReject.ok, false);
  assert.equal(f.displayLabelRejectOwner, true);
  assert.equal(f.noInherit.ok, false);
  assert.equal(f.delegationValid.ok, true);
  assert.ok(f.owner.principalId.startsWith("prin:rick/owner/"));
  assert.ok(!f.owner.principalId.includes("michael"));

  console.log("IDENTITY BOUNDARY STAGE 1: PASS");
  console.log("AUTO_POLICY NOT PRINCIPAL: PASS");
  console.log("TENANT_ISOLATION_VERIFIED: NO (foundation only)");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-identity-boundary-stage1 smoke PASS");
}

main();
