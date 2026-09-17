/**
 * Read-only facade — approved export surface for Control Center / audits.
 * MUST NOT re-export mutation/live-transport/BOG-open APIs.
 */

export const APPROVED_FACADE_EXPORTS = [
  "ALL_MONITORING_EVENT_TYPES",
  "createMonitoringEvent",
  "buildEvidence",
  "summarizeHealth",
  "ingestEventToAlerts",
  "buildMonitoringReport",
  "buildFixtureMonitoringSnapshot",
  "proveAuthorityBoundary",
  "buildNotificationIntent",
  "sendFixtureNotification",
  "auditMonitoringFoundation",
  "APPROVED_FACADE_EXPORTS",
  "MUTATION_SYMBOL_DENYLIST",
  "MUTATION_MODULE_DENYLIST",
] as const;

/**
 * Static denylist — forbidden symbols must never appear as call sites
 * in monitoring foundation production sources.
 */
export const MUTATION_SYMBOL_DENYLIST = [
  "applyFirewallPlan",
  "rollbackFirewallPlan",
  "firewall-manager",
  "openBusinessOperationsGate",
  "connectToLocalRick",
  "connectLiveTransport",
  "startTransportDaemon",
  "createTunnel",
  "enableVpn",
  "enableVPN",
  "enableTailscale",
  "enableCloudflareTunnel",
  "enableNgrok",
  "provisionCredential",
  "rotateTransportSecret",
  "authorizeDecisionD",
  "grantStandingAuthority",
  "mutateBusinessOperationsGate",
  "executeRemoteShell",
  "openInboundPort",
  "publishCustomerStatus",
  "sendCustomerMessage",
] as const;

export const MUTATION_MODULE_DENYLIST = [
  "src/lib/rick-cyber/firewall-manager.ts",
  "src/lib/rick-cyber/firewall-enforce.ts",
  "src/lib/rick-development-supervisor/standing-authority.ts",
  "src/lib/rick-business-operations-gate/gate-state.ts",
  "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-cyber/policy.ts",
] as const;

export type MonitoringFoundationAudit = {
  ok: true;
  classification: "ORDINARY_DEVELOPMENT";
  ordinaryBounds: "INTERNAL_ONLY";
  businessOperationsGate: "CLOSED";
  tenantIsolationVerified: false;
  liveHealthCertifiedFromFixture: false;
  liveTransport: false;
  authorityExpansion: false;
};

export function auditMonitoringFoundation(): MonitoringFoundationAudit {
  return {
    ok: true,
    classification: "ORDINARY_DEVELOPMENT",
    ordinaryBounds: "INTERNAL_ONLY",
    businessOperationsGate: "CLOSED",
    tenantIsolationVerified: false,
    liveHealthCertifiedFromFixture: false,
    liveTransport: false,
    authorityExpansion: false,
  };
}
