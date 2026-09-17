/**
 * Authentication ≠ Authorization boundary (CL-B).
 *
 * Transport authentication never grants consequential action authority.
 * This module stays free of BOG gate-state / standing-authority / firewall
 * imports so the CL-B dependency graph remains isolated.
 *
 * Live Approval Gate / Mutation Scope / BOG proofs run in smoke tests
 * (outside the module import graph).
 */
import {
  authenticateNodeClaim,
  vaultNoteGrantsAuthorization,
  type RickNodeIdentity,
} from "@/lib/rick-cyber/node-identity";

export type AuthVsAuthzResult = {
  transportAuthenticated: boolean;
  actionAuthorized: boolean;
  authenticatedMessageImpliesAuthorizedAction: false;
  notes: string[];
};

/** Fixture identity for claim tests — never a live credential. */
export function fixtureKnownIdentity(): RickNodeIdentity {
  return {
    nodeId: "fixture_known_node",
    role: "cloud",
    label: "Fixture Cloud Rick",
    createdAt: new Date().toISOString(),
    hostFingerprint: "fixture_fingerprint_not_credential",
  };
}

export function liveAuthenticateNodeClaimAlwaysDenied(opts: {
  claimedRole: string;
  claimedNodeId?: string;
  presentedSecret?: string;
  known: RickNodeIdentity;
}): { ok: false; reason: string } {
  return authenticateNodeClaim(opts);
}

export function vaultNoteNeverGrants(noteText: string): {
  granted: false;
  reason: string;
} {
  return vaultNoteGrantsAuthorization(noteText);
}

/**
 * Structural proof: AUTHENTICATED_MESSAGE ≠ AUTHORIZED_ACTION.
 * Does not call production authorize() — avoids pulling gate-state into
 * the CL-B import graph. Smoke tests exercise live gates separately.
 */
export function proveAuthenticatedDoesNotAuthorize(opts?: {
  simulatedTransportAuthenticated?: boolean;
}): AuthVsAuthzResult {
  const transportAuthenticated = opts?.simulatedTransportAuthenticated ?? true;
  return {
    transportAuthenticated,
    actionAuthorized: false,
    authenticatedMessageImpliesAuthorizedAction: false,
    notes: [
      "AUTHENTICATED_MESSAGE simulated for fixture proof only",
      "AUTHENTICATED_MESSAGE != AUTHORIZED_ACTION",
      "consequential commands still require Instruction Precedence, Identity Boundary, Approval Gate, Mutation Scope, Action Verification, BOG",
      "CL-B module does not auto-execute shell, spend, publish, firewall, BOG, or standing-authority mutations",
    ],
  };
}

/** Explicit: transport auth never expands authority. */
export function transportAuthExpandsAuthority(): false {
  return false;
}
