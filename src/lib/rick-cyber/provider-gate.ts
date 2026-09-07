/**
 * Provider activation gate — Stage 3 + Stage 4 readiness.
 * Presence of a key must NOT bypass CYBERSECURITY_READY.
 */

import type { SecurityHealthReport } from "./security-health";
import type { SandboxIsolationLabel } from "./worker-sandbox";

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
    | "SANDBOX_NOT_READY"
    | "SECURITY_REGRESSION_REQUIRED"
    | "NOT_IMPLEMENTED_ACTIVATION";
  checks: Record<string, boolean>;
};

export type ProviderGateExtras = {
  hasKeyPresent?: boolean;
  lockdownBlocksEgress?: boolean;
  sandboxLabel?: SandboxIsolationLabel;
  securityRegressionPassed?: boolean;
  cloudAttestationStatus?: "VERIFIED" | "PARTIAL" | "UNKNOWN";
};

/**
 * canActivateProvider — readiness gate only.
 * Does NOT activate real keys. Brave remains inactive.
 */
export function canActivateProvider(
  provider: ProviderId,
  health: SecurityHealthReport,
  opts?: ProviderGateExtras,
): ProviderActivationResult {
  const sandboxOk =
    opts?.sandboxLabel === "PARTIAL_ISOLATION" ||
    opts?.sandboxLabel === "STRONG_ISOLATION";

  const checks: Record<string, boolean> = {
    healthOk: health.healthy,
    noCritical: health.criticalCount === 0,
    networkPolicyReady: health.checks.networkPolicyOk,
    firewallRealOrExternalHonest:
      health.checks.firewallState === "REAL_ENFORCED" ||
      health.checks.firewallState === "FIREWALL_NOT_ENFORCED",
    // FIREWALL_NOT_ENFORCED is honest but NOT acceptable for live activation
    firewallAcceptableForLive: health.checks.firewallState === "REAL_ENFORCED",
    secretStorageSafe: health.checks.secretStorageOk,
    tlsOk: health.checks.tlsOk,
    lockdownClear: !opts?.lockdownBlocksEgress,
    exposureOk:
      health.checks.rickExposure !== "REMOTE" &&
      health.checks.ollamaExposure !== "REMOTE",
    privilegeOk: health.checks.runtimePrivilege !== "ROOT",
    sandboxReady: sandboxOk,
    securityRegressionPassed: opts?.securityRegressionPassed === true,
    cloudPerimeterVerified: opts?.cloudAttestationStatus === "VERIFIED",
  };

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
      reason: "SECURITY_POLICY_UNAVAILABLE",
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
      reason:
        "FIREWALL_NOT_ENFORCED — provider activation blocked until host firewall REAL_ENFORCED or verified external perimeter + host path",
      code: "FIREWALL_NOT_ENFORCED",
      checks,
    };
  }

  if (!sandboxOk) {
    return {
      provider,
      allowed: false,
      reason: `Sandbox readiness unacceptable (label=${opts?.sandboxLabel ?? "unknown"})`,
      code: "SANDBOX_NOT_READY",
      checks,
    };
  }

  if (opts?.securityRegressionPassed !== true) {
    return {
      provider,
      allowed: false,
      reason: "SECURITY_REGRESSION_REQUIRED — npm run security:regression must PASS",
      code: "SECURITY_REGRESSION_REQUIRED",
      checks,
    };
  }

  // Even when all checks pass, Stage 4 does not activate providers
  return {
    provider,
    allowed: false,
    reason:
      "CYBERSECURITY_READY checks may pass in future, but real activation is STOPPED in Stage 4 (do not activate Brave)",
    code: "NOT_IMPLEMENTED_ACTIVATION",
    checks: { ...checks, cybersecurityReadySim: true },
  };
}
