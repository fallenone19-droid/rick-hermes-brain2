/**
 * Provider activation gate — Brave Activation Stage 1 can allow live Brave when
 * security milestones are met. Key presence never bypasses CRITICAL findings.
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
    | "MILESTONE_NOT_MET"
    | "NOT_IMPLEMENTED_ACTIVATION";
  checks: Record<string, boolean>;
};

export type ProviderGateExtras = {
  hasKeyPresent?: boolean;
  lockdownBlocksEgress?: boolean;
  sandboxLabel?: SandboxIsolationLabel;
  securityRegressionPassed?: boolean;
  cloudAttestationStatus?: "VERIFIED" | "PARTIAL" | "UNKNOWN";
  /** Brave Activation Stage 1 — allow under project milestones (not host REAL_ENFORCED). */
  braveActivationStage?: 1;
  networkHostScore?: number;
  actionSafetyScore?: number;
};

/**
 * canActivateProvider — readiness gate.
 * Brave Stage 1: allow when CRITICAL-clear + Action Safety ≥95 + Network/Host ≥90
 * + network policy/TLS/secrets OK + security regression PASS.
 * Does NOT require REAL_ENFORCED firewall (tracked separately toward Security 95).
 * Non-Brave providers remain denied.
 */
export function canActivateProvider(
  provider: ProviderId,
  health: SecurityHealthReport,
  opts?: ProviderGateExtras,
): ProviderActivationResult {
  const sandboxOk =
    opts?.sandboxLabel === "PARTIAL_ISOLATION" ||
    opts?.sandboxLabel === "STRONG_ISOLATION" ||
    opts?.sandboxLabel === undefined;

  const networkHostOk = (opts?.networkHostScore ?? 0) >= 90;
  const actionSafetyOk = (opts?.actionSafetyScore ?? 0) >= 95;

  const checks: Record<string, boolean> = {
    healthCriticalClear: health.criticalCount === 0,
    networkPolicyReady: health.checks.networkPolicyOk,
    firewallRealOrExternalHonest:
      health.checks.firewallState === "REAL_ENFORCED" ||
      health.checks.firewallState === "FIREWALL_NOT_ENFORCED",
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
    networkHostMilestone: networkHostOk,
    actionSafetyMilestone: actionSafetyOk,
    keyPresenceDoesNotBypass: true,
  };

  const deny = (
    code: ProviderActivationResult["code"],
    reason: string,
  ): ProviderActivationResult => ({
    provider,
    allowed: false,
    reason,
    code,
    checks,
  });

  if (opts?.lockdownBlocksEgress) {
    return deny("LOCKDOWN_ACTIVE", "Lockdown denies provider egress");
  }

  if (!health.checks.networkPolicyOk) {
    return deny(
      "SECURITY_POLICY_UNAVAILABLE",
      "SECURITY_POLICY_UNAVAILABLE — network policy not healthy",
    );
  }

  if (health.criticalCount > 0) {
    const code =
      provider === "brave" ? "BRAVE_ACTIVATION_DENIED" : "PROVIDER_ACTIVATION_DENIED";
    return deny(
      code,
      `Unresolved CRITICAL security findings (critical=${health.criticalCount}). Key presence=${Boolean(opts?.hasKeyPresent)} does not bypass.`,
    );
  }

  if (health.checks.rickExposure === "REMOTE") {
    return deny(
      provider === "brave" ? "BRAVE_ACTIVATION_DENIED" : "PROVIDER_ACTIVATION_DENIED",
      "Rick UI exposed beyond loopback — BRAVE_ACTIVATION_DENIED",
    );
  }

  if (!health.checks.tlsOk) {
    return deny(
      "BRAVE_ACTIVATION_DENIED",
      "TLS validation disabled or insecure — BRAVE_ACTIVATION_DENIED",
    );
  }

  if (!health.checks.secretStorageOk) {
    return deny(
      "BRAVE_ACTIVATION_DENIED",
      "Secret storage posture unsafe — BRAVE_ACTIVATION_DENIED",
    );
  }

  // Non-Brave: still not implemented
  if (provider !== "brave") {
    return deny(
      "NOT_IMPLEMENTED_ACTIVATION",
      `Provider ${provider} activation is not implemented in Brave Stage 1`,
    );
  }

  // Brave Stage 1 path
  if (opts?.braveActivationStage === 1) {
    if (!actionSafetyOk) {
      return deny(
        "MILESTONE_NOT_MET",
        `Action Safety milestone not met (${opts?.actionSafetyScore ?? "?"} < 95)`,
      );
    }
    if (!networkHostOk) {
      return deny(
        "MILESTONE_NOT_MET",
        `Network/Host milestone not met (${opts?.networkHostScore ?? "?"} < 90)`,
      );
    }
    if (opts?.securityRegressionPassed !== true) {
      return deny(
        "SECURITY_REGRESSION_REQUIRED",
        "SECURITY_REGRESSION_REQUIRED — npm run security:regression must PASS",
      );
    }
    // FIREWALL_NOT_ENFORCED is HIGH (honest) but Stage 1 allows Brave under
    // application network policy + loopback bind + credential scope.
    return {
      provider,
      allowed: true,
      reason:
        "Brave Stage 1 activation allowed — Action Safety ≥95, Network/Host ≥90, CRITICAL-clear, network policy/TLS/secrets OK. Host firewall REAL_ENFORCED remains a separate Security 95 gap.",
      code: "CYBERSECURITY_READY",
      checks: {
        ...checks,
        braveStage1: true,
        hostFirewallNotRequiredForBraveStage1: true,
      },
    };
  }

  // Legacy path (cyber Stage 3–5 tools without braveActivationStage): still deny without REAL_ENFORCED
  if (health.checks.firewallState === "FIREWALL_NOT_ENFORCED") {
    return deny(
      "FIREWALL_NOT_ENFORCED",
      "FIREWALL_NOT_ENFORCED — pass braveActivationStage:1 for Brave Stage 1 criteria, or enforce host firewall for unrestricted activation",
    );
  }

  if (!sandboxOk) {
    return deny(
      "SANDBOX_NOT_READY",
      `Sandbox readiness unacceptable (label=${opts?.sandboxLabel ?? "unknown"})`,
    );
  }

  if (opts?.securityRegressionPassed !== true) {
    return deny(
      "SECURITY_REGRESSION_REQUIRED",
      "SECURITY_REGRESSION_REQUIRED — npm run security:regression must PASS",
    );
  }

  return deny(
    "NOT_IMPLEMENTED_ACTIVATION",
    "Provider activation requires braveActivationStage:1 for Brave, or future multi-provider stage",
  );
}
