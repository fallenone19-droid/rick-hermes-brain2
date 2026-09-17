/**
 * Read-only facade — sole approved bridge into existing identity/audit helpers.
 *
 * MUST NOT re-export or call:
 * - loadOrCreateNodeIdentity (create-on-read)
 * - live connectors / daemons / listeners / tunnels / VPN
 * - firewall apply/rollback
 * - standing-authority / BOG open / Decision D
 * - credential provision/rotate
 * - arbitrary shell / remote execution
 */
import {
  auditCloudLocalTransport,
  authenticateNodeClaim,
  vaultNoteGrantsAuthorization,
} from "@/lib/rick-cyber/node-identity";
import {
  readExistingNodeIdentity,
  fingerprintCannotCertifyRemotePeer,
  createIdentityAuthorizedOnLivePath,
} from "./identity-readonly";

export {
  auditCloudLocalTransport,
  authenticateNodeClaim,
  vaultNoteGrantsAuthorization,
  readExistingNodeIdentity,
  fingerprintCannotCertifyRemotePeer,
  createIdentityAuthorizedOnLivePath,
};

/**
 * Approved inspection/query export names for facade contract tests.
 */
export const APPROVED_FACADE_EXPORTS = [
  "auditCloudLocalTransport",
  "authenticateNodeClaim",
  "vaultNoteGrantsAuthorization",
  "readExistingNodeIdentity",
  "fingerprintCannotCertifyRemotePeer",
  "createIdentityAuthorizedOnLivePath",
  "APPROVED_FACADE_EXPORTS",
  "MUTATION_SYMBOL_DENYLIST",
  "MUTATION_MODULE_DENYLIST",
] as const;

/**
 * Static denylist — forbidden symbols must never appear as call sites
 * in CL-B production sources (defense-in-depth; not sole protection).
 */
export const MUTATION_SYMBOL_DENYLIST = [
  "connectLiveTransport",
  "connectToLocalRick",
  "openInboundPort",
  "openListener",
  "createTunnel",
  "enableTailscale",
  "enableCloudflareTunnel",
  "enableNgrok",
  "enableSshTunnel",
  "enableVpn",
  "enableVPN",
  "enableWireGuard",
  "createRelay",
  "startTransportDaemon",
  "provisionCredential",
  "rotateTransportSecret",
  "installCaCertificate",
  "bindPublicListener",
  "executeRemoteShell",
  "executeRemoteCommand",
  "grantTransportAuthorization",
  "setCurrentLiveSecureTransportVerified",
  "setSecureTransportVerified",
  "trustVaultNote",
  "disableTransportAuth",
  "mutateBusinessOperationsGate",
  "authorizeDecisionD",
  "loadOrCreateNodeIdentity",
  "applyFirewallPlan",
  "rollbackFirewallPlan",
  "firewall-manager",
  "openBusinessOperationsGate",
  "grantStandingAuthority",
] as const;

/**
 * Modules that must not be reachable from CL-B public API import graph.
 */
export const MUTATION_MODULE_DENYLIST = [
  "src/lib/rick-cyber/firewall-manager.ts",
  "src/lib/rick-cyber/firewall-enforce.ts",
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-business-operations-gate/gate-state.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
] as const;
