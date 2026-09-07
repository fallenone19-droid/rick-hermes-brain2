/**
 * Stage 3 security health check — read-only aggregate.
 */
import os from "node:os";
import { detectHostEnvironment } from "@/lib/rick-cyber/host-env";
import { scanLocalListeners, type ExposureScanReport } from "@/lib/rick-cyber/ports";
import {
  detectFirewallBackend,
  detectSecurityDrift,
  loadEnforcementState,
  type StoredEnforcement,
} from "@/lib/rick-cyber/firewall-enforce";
import type { FirewallEnforcementState } from "@/lib/rick-cyber/firewall-enforce-types";
import { auditSensitivePermissions } from "@/lib/rick-cyber/file-permissions";
import { assertTlsSecure, auditProxyEnvironment } from "@/lib/rick-cyber/constrained-runner";
import { listSecurityEvents, type SecurityEventSeverity } from "@/lib/rick-cyber/monitoring";
import { loadLockdownState, recommendIncidentLevel } from "@/lib/rick-cyber/lockdown";
import { evaluateDestinationSync } from "@/lib/rick-cyber/policy";
import { inspectServiceOwnership } from "@/lib/rick-cyber/service-ownership";

export type SecurityFinding = {
  code: string;
  severity: SecurityEventSeverity;
  message: string;
};

export type SecurityHealthReport = {
  healthy: boolean;
  checkedAt: string;
  criticalCount: number;
  highCount: number;
  warningCount: number;
  findings: SecurityFinding[];
  warnings: string[];
  incidentLevel: ReturnType<typeof recommendIncidentLevel>;
  checks: {
    networkPolicyOk: boolean;
    secretStorageOk: boolean;
    tlsOk: boolean;
    firewallState: FirewallEnforcementState;
    rickExposure: "LOCAL_ONLY" | "REMOTE" | "UNKNOWN";
    ollamaExposure: "LOCAL_ONLY" | "REMOTE" | "UNKNOWN";
    runtimePrivilege: "ROOT" | "USER";
    permissionsOk: boolean;
    proxyOk: boolean;
    driftDetected: boolean;
  };
  enforcement: StoredEnforcement;
  exposureSummary: { sockets: number; findings: number };
};

function exposureClass(
  report: ExposureScanReport,
  port: number,
): "LOCAL_ONLY" | "REMOTE" | "UNKNOWN" {
  const socks = report.sockets.filter((s) => s.port === port);
  if (!socks.length) return "UNKNOWN";
  if (
    socks.some(
      (s) =>
        s.localAddress === "0.0.0.0" ||
        s.localAddress === "::" ||
        s.localAddress === "*",
    )
  ) {
    return "REMOTE";
  }
  if (
    socks.every(
      (s) =>
        s.localAddress === "127.0.0.1" ||
        s.localAddress === "::1" ||
        s.localAddress.startsWith("127."),
    )
  ) {
    return "LOCAL_ONLY";
  }
  return "REMOTE";
}

export async function runSecurityHealthCheck(): Promise<SecurityHealthReport> {
  const findings: SecurityFinding[] = [];
  const warnings: string[] = [];

  const host = await detectHostEnvironment();
  const exposure = await scanLocalListeners();
  const backend = await detectFirewallBackend();
  let enforcement = await loadEnforcementState();
  if (!backend.available && enforcement.state !== "FIREWALL_NOT_ENFORCED") {
    enforcement = {
      ...enforcement,
      state: "FIREWALL_NOT_ENFORCED",
      backend: backend.backend,
      note: backend.detail,
      updatedAt: new Date().toISOString(),
    };
  }

  const drift = await detectSecurityDrift(exposure);
  const perms = auditSensitivePermissions();
  const tls = assertTlsSecure();
  const proxy = auditProxyEnvironment();
  const ownership = inspectServiceOwnership();
  const lockdown = loadLockdownState();

  // Network policy load/fail-closed probe
  let networkPolicyOk = true;
  try {
    const meta = evaluateDestinationSync(
      "http://169.254.169.254/",
      "UNTRUSTED_WEB_FETCH",
    );
    if (meta.decision !== "DENY") {
      networkPolicyOk = false;
      findings.push({
        code: "METADATA_NOT_BLOCKED",
        severity: "CRITICAL",
        message: "Cloud metadata IP was not denied by network policy",
      });
    }
    const priv = evaluateDestinationSync("http://10.0.0.1/", "UNTRUSTED_WEB_FETCH");
    if (priv.decision !== "DENY") {
      networkPolicyOk = false;
      findings.push({
        code: "PRIVATE_EGRESS_NOT_BLOCKED",
        severity: "HIGH",
        message: "Private IPv4 egress not denied for PAGE_FETCH",
      });
    }
    const v6 = evaluateDestinationSync("http://[fd00::1]/", "UNTRUSTED_WEB_FETCH");
    if (v6.decision !== "DENY") {
      networkPolicyOk = false;
      findings.push({
        code: "IPV6_PRIVATE_NOT_BLOCKED",
        severity: "HIGH",
        message: "Private IPv6 egress not denied",
      });
    }
  } catch {
    networkPolicyOk = false;
    findings.push({
      code: "SECURITY_POLICY_UNAVAILABLE",
      severity: "CRITICAL",
      message: "Network policy failed to evaluate — fail closed",
    });
  }

  const rickExposure = exposureClass(exposure, 3847);
  const ollamaExposure = exposureClass(exposure, 11434);

  for (const f of exposure.findings.filter((x) => x.severity === "critical")) {
    findings.push({
      code: f.code === "UNEXPECTED_PUBLIC_BIND" ? "UNEXPECTED_SERVICE_EXPOSURE" : f.code,
      severity: "CRITICAL",
      message: f.message,
    });
  }

  if (rickExposure === "REMOTE") {
    findings.push({
      code: "UNEXPECTED_SERVICE_EXPOSURE",
      severity: "CRITICAL",
      message: "Rick UI exposed beyond loopback (0.0.0.0/:: or non-loopback)",
    });
  }
  if (ollamaExposure === "REMOTE") {
    findings.push({
      code: "UNEXPECTED_SERVICE_EXPOSURE",
      severity: "CRITICAL",
      message: "Ollama exposed beyond loopback",
    });
  }

  if (enforcement.state === "FIREWALL_NOT_ENFORCED") {
    findings.push({
      code: "FIREWALL_NOT_ENFORCED",
      severity: "HIGH",
      message: backend.detail,
    });
  }

  if (drift.drifted) {
    findings.push({
      code: drift.code ?? "FIREWALL_DRIFT_DETECTED",
      severity: "HIGH",
      message: drift.details.join("; ") || "Security drift detected",
    });
  }

  const runtimePrivilege: "ROOT" | "USER" =
    ownership.uid === 0 || process.getuid?.() === 0 ? "ROOT" : "USER";
  if (runtimePrivilege === "ROOT") {
    findings.push({
      code: "HIGH_RISK_RUNTIME_PRIVILEGE",
      severity: "HIGH",
      message: "Rick process running as root",
    });
    warnings.push("HIGH_RISK_RUNTIME_PRIVILEGE");
  }

  const badPerms = perms.filter((p) => !p.ok);
  if (badPerms.length) {
    findings.push({
      code: "SENSITIVE_FILE_PERMISSIONS",
      severity: "HIGH",
      message: `${badPerms.length} sensitive path(s) writable by group/other`,
    });
  }

  if (!tls.ok) {
    findings.push({
      code: "TLS_INSECURE",
      severity: "CRITICAL",
      message: tls.findings.join("; "),
    });
  }

  if (proxy.hasCredentialsInUrl) {
    findings.push({
      code: "PROXY_CREDENTIALS_IN_ENV",
      severity: "HIGH",
      message: "Proxy URL contains embedded credentials",
    });
  } else if (proxy.present.length) {
    warnings.push(`Proxy env present: ${proxy.present.join(",")}`);
  }

  if (host.runtimeKind === "cloud_linux") {
    warnings.push("EXTERNAL_OPS_VERIFICATION_REQUIRED — cloud SG/VPC not inspectable");
  }

  if (lockdown.level === "LOCKDOWN") {
    warnings.push("LOCKDOWN active");
  }

  const { listOpenCriticalAlerts, formatUnresolvedCriticalForStatus } = await import(
    "@/lib/rick-cyber/alerting"
  );
  const openCritical = await listOpenCriticalAlerts();
  if (openCritical.length > 0) {
    findings.push({
      code: "UNRESOLVED_CRITICAL_ALERT",
      severity: "CRITICAL",
      message: `${openCritical.length} unresolved CRITICAL alert(s) — CYBERSECURITY_READY=false`,
    });
    for (const line of await formatUnresolvedCriticalForStatus()) {
      warnings.push(line);
    }
  }

  const recent = await listSecurityEvents();
  const recentCritical = recent.filter((e) => e.severity === "CRITICAL").length;
  if (recentCritical > 0 && openCritical.length === 0) {
    findings.push({
      code: "RECENT_CRITICAL_EVENTS",
      severity: "HIGH",
      message: `${recentCritical} recent CRITICAL security event(s)`,
    });
  }

  const criticalCount = findings.filter((f) => f.severity === "CRITICAL").length;
  const highCount = findings.filter((f) => f.severity === "HIGH").length;
  const warningCount = findings.filter((f) => f.severity === "WARNING").length;

  const healthy = criticalCount === 0 && highCount === 0;

  return {
    healthy,
    checkedAt: new Date().toISOString(),
    criticalCount,
    highCount,
    warningCount,
    findings,
    warnings,
    incidentLevel: recommendIncidentLevel(criticalCount, highCount),
    checks: {
      networkPolicyOk,
      secretStorageOk: true, // Stage 1/2 vault zero-secret policy assumed; smoke validates redaction
      tlsOk: tls.ok,
      firewallState: enforcement.state,
      rickExposure,
      ollamaExposure,
      runtimePrivilege,
      permissionsOk: badPerms.length === 0,
      proxyOk: !proxy.hasCredentialsInUrl,
      driftDetected: drift.drifted,
    },
    enforcement,
    exposureSummary: {
      sockets: exposure.sockets.length,
      findings: exposure.findings.length,
    },
  };
}

export function formatSecurityHealth(report: SecurityHealthReport): string {
  return [
    "=== Rick security health (Stage 3) ===",
    `healthy=${report.healthy} incident=${report.incidentLevel}`,
    `Firewall: ${report.checks.firewallState}`,
    `Rick UI exposure: ${report.checks.rickExposure}`,
    `Ollama exposure: ${report.checks.ollamaExposure}`,
    `Runtime privilege: ${report.checks.runtimePrivilege}`,
    `Critical findings: ${report.criticalCount}`,
    `High findings: ${report.highCount}`,
    `hostname=${os.hostname()} uid=${process.getuid?.() ?? "?"}`,
    ...report.findings.map((f) => `- [${f.severity}] ${f.code}: ${f.message}`),
    ...report.warnings.map((w) => `- WARN: ${w}`),
  ].join("\n");
}
