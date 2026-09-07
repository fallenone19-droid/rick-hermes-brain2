/**
 * Provider activation gate — Stage 3.
 * Presence of a key must NOT bypass CYBERSECURITY_READY.
 */

import type { SecurityHealthReport } from "./security-health";

export type ProviderId = "brave" | "openai" | "anthropic" | string;

export type ProviderActivationResult = {
  provider: ProviderId;
  allowed: boolean;
  reason: string;
  code:
    | "CYBERSECURITY_READY"
    | "BRAVE_ACTIVATION_DENIED"
    | "PROVIDER_ACTIVATION_DENIED"
    | "SECURITY_POLICY_UNAVAILABLE"
    | "CRITICAL_FINDINGS"
    | "FIREWALL_NOT_ENFORCED"
    | "LOCKDOWN_ACTIVE"
    | "NOT_IMPLEMENTED_ACTIVATION";
  checks: Record<string, boolean>;
};

/**
 * canActivateProvider — readiness gate only.
 * Does NOT activate real keys. Brave remains inactive.
 */
export function canActivateProvider(
  provider: ProviderId,
  health: SecurityHealthReport,
  opts?: { hasKeyPresent?: boolean; lockdownBlocksEgress?: boolean }
): ProviderActivationResult {
  const checks = {
    healthOk: health.healthy,
    noCritical: health.criticalCount === 0,
    networkPolicyReady: health.checks.networkPolicyOk,
    firewallAcceptable:
      health.checks.firewallState === "REAL_ENFORCED" ||
      health.checks.firewallState === "PROPOSE_ONLY" ||
      health.checks.firewallState === "SIMULATED",
    // Propose-only / simulated is acceptable for readiness gate ONLY when no CRITICAL findings
    // and host honestly reports FIREWALL_NOT_ENFORCED as unhealthy for live activation
    firewallEnforcedOrHonest: health.checks.firewallState !== "FIREWALL_NOT_ENFORCED" || !opts?.hasKeyPresent,
    secretStorageSafe: health.checks.secretStorageOk,
    tlsOk: health.checks.tlsOk,
    lockdownClear: !opts?.lockdownBlocksEgress,
    exposureOk: health.checks.rickExposure !== "REMOTE" && health.checks.ollamaExposure !== "REMOTE",
    privilegeOk: health.checks.runtimePrivilege !== "ROOT",
  };

  // Stricter: LIVE activation requires no CRITICAL, healthy or elevated-only, and not FIREWALL_NOT_ENFORCED when activating
  if (opts?.lockdownBlocksEgress) {
    return {
      provider,
      allowed: false,
      reason: "Lockdown denies provider egress",
      code: "LOCKDOWN_ACTIVE",
      checks,
    };
  }

  if (!health.checks.networkPolicyOk) {
    return {
      provider,
      allowed: false,
      reason: "SECURITY_POLICY_UNAVAILABLE — network policy not loadable/valid",
      code: "SECURITY_POLICY_UNAVAILABLE",
      checks,
    };
  }

  if (health.criticalCount > 0 || !health.healthy) {
    const code =
      provider === "brave" ? "BRAVE_ACTIVATION_DENIED" : "PROVIDER_ACTIVATION_DENIED";
    return {
      provider,
      allowed: false,
      reason: `Host security posture UNHEALTHY (critical=${health.criticalCount}). Key presence=${Boolean(opts?.hasKeyPresent)} does not bypass CYBERSECURITY_READY.`,
      code,
      checks,
    };
  }

  if (health.checks.firewallState === "FIREWALL_NOT_ENFORCED") {
    return {
      provider,
      allowed: false,
      reason: "FIREWALL_NOT_ENFORCED — provider activation blocked until host firewall posture acceptable",
      code: "FIREWALL_NOT_ENFORCED",
      checks,
    };
  }

  // Even when healthy, Stage 3 does not actually activate providers
  void checks;
  return {
    provider,
    allowed: false,
    reason:
      "CYBERSECURITY_READY checks passed for simulation, but real activation is not implemented in Stage 3 (STOP: do not activate Brave)",
    code: "NOT_IMPLEMENTED_ACTIVATION",
    checks: {
      healthOk: health.healthy,
      noCritical: health.criticalCount === 0,
      networkPolicyReady: health.checks.networkPolicyOk,
      firewallAcceptable:
        health.checks.firewallState === "REAL_ENFORCED" ||
        health.checks.firewallState === "PROPOSE_ONLY" ||
        health.checks.firewallState === "SIMULATED",
      firewallEnforcedOrHonest: true,
      secretStorageSafe: health.checks.secretStorageOk,
      tlsOk: health.checks.tlsOk,
      lockdownClear: !opts?.lockdownBlocksEgress,
      exposureOk:
        health.checks.rickExposure !== "REMOTE" &&
        health.checks.ollamaExposure !== "REMOTE",
      privilegeOk: health.checks.runtimePrivilege !== "ROOT",
      cybersecurityReadySim: true,
    },
  };
}
