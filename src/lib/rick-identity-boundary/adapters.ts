/**
 * Thin adapters — Identity Boundary ↔ Approval Gate Ordering / receipts.
 * AUTO_POLICY => issuerPrincipalType CONTROLLER|SERVICE + decisionSource AUTO_POLICY.
 */
import {
  bindAutoPolicyIssuer,
  makePrincipal,
  type ApprovalIssuerBinding,
  type PrincipalRecord,
} from "./index";

export function adaptFormalApprovalIssuerFields(binding: ApprovalIssuerBinding): {
  issuerPrincipalId: string;
  issuerPrincipalType: string;
  decisionSource: string | null;
  /** Legacy display string only — not a security id. */
  issuerDisplayLabel: string;
} {
  return {
    issuerPrincipalId: binding.issuerPrincipalId,
    issuerPrincipalType: binding.issuerPrincipalType,
    decisionSource: binding.decisionSource ?? null,
    issuerDisplayLabel: binding.displayIssuerLabel || binding.issuerPrincipalType,
  };
}

export function adaptAutoPolicyProgressionIssuer(
  controller: PrincipalRecord,
): ApprovalIssuerBinding {
  return bindAutoPolicyIssuer({ controllerOrService: controller });
}

export function defaultControllerPrincipal(): PrincipalRecord {
  return makePrincipal({
    principalType: "CONTROLLER",
    displayLabel: "Rick controller",
    authMethod: "NONE",
    authStrength: "ATTESTED",
    opaque: "default-controller",
  });
}

/** Stable Stage-1 OWNER principal id placeholder for server-side CC binding. */
export function canonicalOwnerPrincipalId(): string {
  return makePrincipal({
    principalType: "OWNER",
    displayLabel: "Michael",
    authMethod: "PASSWORD_SESSION",
    authStrength: "AUTHENTICATED",
    provenanceSource: "SERVER_SESSION",
    opaque: "canonical-owner",
  }).principalId;
}
