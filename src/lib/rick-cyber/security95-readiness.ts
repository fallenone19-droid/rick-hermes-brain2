/**
 * Security 95 readiness contract — Stage 5.
 * Numeric score alone does not authorize provider activation.
 */
import { assessFirewallCapability } from "@/lib/rick-cyber/firewall-capability";
import { loadEnforcementState } from "@/lib/rick-cyber/firewall-enforce";
import { probeCloudFirewallAttestation } from "@/lib/rick-cyber/cloud-attestation";
import { detectSandboxIsolation } from "@/lib/rick-cyber/worker-sandbox";
import { auditCloudLocalTransport } from "@/lib/rick-cyber/node-identity";
import { runSecurityHealthCheck } from "@/lib/rick-cyber/security-health";
import { listOpenCriticalAlerts } from "@/lib/rick-cyber/alerting";
import { securityRegressionInvariantsPass } from "@/lib/rick-cyber/security-regression";

export type Security95Readiness = {
  networkHostScore: number;
  actionSafetyScore: number;
  blockingControls: string[];
  hostFirewall: "REAL_ENFORCED" | "NOT_ENFORCED" | "EXTERNAL";
  workerIsolation: "STRONG" | "PARTIAL" | "LOGICAL";
  cloudPerimeter: "VERIFIED" | "PARTIAL" | "UNKNOWN";
  cloudLocalTransport: "VERIFIED" | "PARTIAL" | "UNKNOWN";
  readyForProviderActivation: boolean;
  caps: {
    networkHostCappedByFirewall: boolean;
    actionSafetyNotes: string[];
  };
  scoredAt: string;
};

/** Explicit rubric weights (document for reports). */
export const SECURITY_SCORE_WEIGHTS = {
  hostFirewallPerimeter: 18,
  applicationNetwork: 12,
  secrets: 10,
  endpointSecurity: 8,
  privilege: 6,
  workerIsolation: 10,
  autonomyEnforcement: 10,
  approvalSafety: 10,
  monitoring: 6,
  incidentResponse: 4,
  recovery: 4,
  cloudLocalSecurity: 6,
  dependencies: 3,
  securityTestingRegression: 3,
} as const;

/**
 * Conservative score for CURRENT Ubuntu cloud host evidence.
 * Caps: FIREWALL_NOT_ENFORCED ⇒ Network/Host cannot reach 95.
 */
export async function computeSecurity95Readiness(opts?: {
  actionSafetyScoreOverride?: number;
  networkHostScoreOverride?: number;
  securityRegressionPassed?: boolean;
}): Promise<Security95Readiness> {
  const [cap, enf, cloud, iso, health, openCrit, reg] = await Promise.all([
    assessFirewallCapability(),
    loadEnforcementState(),
    probeCloudFirewallAttestation(),
    detectSandboxIsolation(),
    runSecurityHealthCheck(),
    listOpenCriticalAlerts(),
    securityRegressionInvariantsPass(),
  ]);
  const transport = auditCloudLocalTransport();

  const blocking: string[] = [];
  if (enf.state !== "REAL_ENFORCED") {
    blocking.push("FIREWALL_NOT_ENFORCED");
  }
  if (cloud.status !== "VERIFIED") {
    blocking.push("CLOUD_PERIMETER_UNVERIFIED");
  }
  if (iso.label !== "STRONG_ISOLATION") {
    blocking.push("WORKER_ISOLATION_NOT_STRONG");
  }
  if (transport.classification === "EXTERNAL_SYNC_SECURITY_DEPENDENCY") {
    blocking.push("CLOUD_LOCAL_TRANSPORT_EXTERNAL_UNVERIFIED");
  }
  if (openCrit.length) {
    blocking.push("UNRESOLVED_CRITICAL_ALERT");
  }
  if (!health.healthy) {
    blocking.push("SECURITY_HEALTH_UNHEALTHY");
  }
  if (!reg.ok) {
    blocking.push("SECURITY_REGRESSION_INVARIANTS_FAIL");
  }

  const hostFirewall: Security95Readiness["hostFirewall"] =
    enf.state === "REAL_ENFORCED"
      ? "REAL_ENFORCED"
      : cap.opsStatus === "EXTERNAL_OPS_REQUIRED"
        ? "EXTERNAL"
        : "NOT_ENFORCED";

  const workerIsolation: Security95Readiness["workerIsolation"] =
    iso.label === "STRONG_ISOLATION"
      ? "STRONG"
      : iso.label === "PARTIAL_ISOLATION"
        ? "PARTIAL"
        : "LOGICAL";

  const cloudPerimeter: Security95Readiness["cloudPerimeter"] =
    cloud.status === "VERIFIED"
      ? "VERIFIED"
      : cloud.status === "PARTIAL"
        ? "PARTIAL"
        : "UNKNOWN";

  const cloudLocalTransport: Security95Readiness["cloudLocalTransport"] =
    transport.classification === "LOCAL_ONLY"
      ? "VERIFIED"
      : "PARTIAL";

  // Cap network/host score
  let networkHostScore = opts?.networkHostScoreOverride ?? 90;
  if (enf.state !== "REAL_ENFORCED") {
    networkHostScore = Math.min(networkHostScore, 90);
  }
  if (cloud.status === "UNKNOWN") {
    networkHostScore = Math.min(networkHostScore, 90);
  }
  if (iso.label !== "STRONG_ISOLATION") {
    networkHostScore = Math.min(networkHostScore, 90);
  }

  // Action safety — Stage 5 code hardening can reach 95 when regressions pass
  let actionSafetyScore = opts?.actionSafetyScoreOverride ?? 95;
  const actionNotes: string[] = [
    "TOCTOU rehash + file-locked single-use consume",
    "EXECUTED_UNVERIFIED vs VERIFIED_SUCCESS post-conditions",
    "Fail-closed corrupt policy marker",
  ];
  if (!reg.ok) {
    actionSafetyScore = Math.min(actionSafetyScore, 92);
    actionNotes.push("Regression invariants failing — capped");
  }

  const readyForProviderActivation =
    blocking.length === 0 &&
    opts?.securityRegressionPassed === true &&
    openCrit.length === 0 &&
    health.criticalCount === 0;

  return {
    networkHostScore,
    actionSafetyScore,
    blockingControls: blocking,
    hostFirewall:
      hostFirewall === "EXTERNAL" && enf.state === "FIREWALL_NOT_ENFORCED"
        ? "NOT_ENFORCED"
        : hostFirewall,
    workerIsolation,
    cloudPerimeter,
    cloudLocalTransport:
      transport.classification === "EXTERNAL_SYNC_SECURITY_DEPENDENCY"
        ? "UNKNOWN"
        : cloudLocalTransport,
    readyForProviderActivation: false, // Stage 5 STOP — never true here
    caps: {
      networkHostCappedByFirewall: enf.state !== "REAL_ENFORCED",
      actionSafetyNotes: actionNotes,
    },
    scoredAt: new Date().toISOString(),
  };
}
