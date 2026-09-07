/**
 * Incident response playbooks — Stage 4.
 */

export type IncidentPlaybookId =
  | "SECRET_LEAK"
  | "PUBLIC_SERVICE_EXPOSURE"
  | "FIREWALL_FAILURE"
  | "UNAUTHORIZED_CONFIG_CHANGE"
  | "SUSPICIOUS_PROVIDER_EGRESS"
  | "SANDBOX_ESCAPE_ATTEMPT";

export type IncidentPlaybook = {
  id: IncidentPlaybookId;
  title: string;
  detect: string[];
  contain: string[];
  preserveEvidence: string[];
  rotateRevoke: string[];
  restore: string[];
  verify: string[];
  close: string[];
};

export const INCIDENT_PLAYBOOKS: Record<IncidentPlaybookId, IncidentPlaybook> = {
  SECRET_LEAK: {
    id: "SECRET_LEAK",
    title: "Secret leak / credential exposure",
    detect: [
      "SECRET_IN_LOG_ATTEMPT or PROVIDER_SECRET_SCOPE_VIOLATION event",
      "Secret pattern in vault/frontend (should already be blocked)",
    ],
    contain: [
      "Enter LOCKDOWN_RECOMMENDED or LOCKDOWN with Michael approval",
      "Deny provider egress via lockdown effects",
      "Stop exposing any debug routes",
    ],
    preserveEvidence: [
      "Copy .hermes/memory/rick-security-events.json and alert queue (redacted)",
      "Record timestamps and node identity",
    ],
    rotateRevoke: [
      "Revoke provider key at console",
      "Issue new key to server-side secret store only",
      "Invalidate sessions; restart Rick",
    ],
    restore: ["Exit lockdown after verify", "Re-run security:regression"],
    verify: ["canActivateProvider still gated", "No raw secret in logs/vault"],
    close: ["Document in vault History (non-secret)", "Close incident"],
  },
  PUBLIC_SERVICE_EXPOSURE: {
    id: "PUBLIC_SERVICE_EXPOSURE",
    title: "Public Rick/Ollama bind",
    detect: ["UNEXPECTED_PUBLIC_BIND / EXPOSURE_DRIFT CRITICAL"],
    contain: [
      "Rebind services to 127.0.0.1",
      "Do not kill unrelated system listeners",
      "Lockdown if remote compromise suspected",
    ],
    preserveEvidence: ["ss -tlnp output", "security events", "process owners"],
    rotateRevoke: ["Rotate keys if exposure window unknown"],
    restore: ["Confirm loopback binds", "Cloud SG attestation"],
    verify: ["cyber_port_scan clean for Rick ports", "health check"],
    close: ["Record root cause (misconfig vs drift)"],
  },
  FIREWALL_FAILURE: {
    id: "FIREWALL_FAILURE",
    title: "Firewall disabled / drift / not enforced",
    detect: ["FIREWALL_NOT_ENFORCED", "FIREWALL_DRIFT_DETECTED"],
    contain: [
      "Rely on app network policy + loopback binds",
      "Do not pretend script = REAL_ENFORCED",
      "EXTERNAL_OPS for cloud SG",
    ],
    preserveEvidence: ["enforcement state JSON", "capability assessment"],
    rotateRevoke: ["N/A unless compromise"],
    restore: [
      "On production host: apply approved plan with admin",
      "Verify OS state",
      "Record attestation",
    ],
    verify: ["enforcementState accurate", "ports still local"],
    close: ["Update gap analysis"],
  },
  UNAUTHORIZED_CONFIG_CHANGE: {
    id: "UNAUTHORIZED_CONFIG_CHANGE",
    title: "Unauthorized security/autonomy/network config change",
    detect: ["Config integrity drift", "SECURITY_POLICY_CHANGE without approval"],
    contain: ["Deny further consequential tools", "Lockdown if needed"],
    preserveEvidence: ["config integrity hashes", "autonomy enforcement log"],
    rotateRevoke: ["Invalidate tool approvals"],
    restore: ["Restore from backup drill artifact", "Re-snapshot integrity"],
    verify: ["Policy matches expected", "regression PASS"],
    close: ["Confirm vault did not authorize the change"],
  },
  SUSPICIOUS_PROVIDER_EGRESS: {
    id: "SUSPICIOUS_PROVIDER_EGRESS",
    title: "Suspicious provider egress / host substitution",
    detect: ["SECRET_SCOPE_VIOLATION", "network DENY to evil host"],
    contain: ["Block provider activation", "Lockdown egress"],
    preserveEvidence: ["network decisions", "mayAttach results"],
    rotateRevoke: ["Rotate key if attached incorrectly"],
    restore: ["Confirm allowlist"],
    verify: ["evil.invalid still denied", "credential domain-bound"],
    close: ["Note in security events"],
  },
  SANDBOX_ESCAPE_ATTEMPT: {
    id: "SANDBOX_ESCAPE_ATTEMPT",
    title: "Sandbox escape / path traversal / secret read",
    detect: ["SANDBOX_ESCAPE_ATTEMPT event"],
    contain: ["Kill worker", "Disable allowChildProcesses temporarily"],
    preserveEvidence: ["worker args", "policy snapshot"],
    rotateRevoke: ["If secret read succeeded — rotate"],
    restore: ["Patch path policy", "Re-run sandbox regression"],
    verify: ["../../.env blocked", "BRAVE key absent in worker env"],
    close: ["Escalate isolation label goals if repeated"],
  },
};

export function getIncidentPlaybook(id: IncidentPlaybookId): IncidentPlaybook {
  return INCIDENT_PLAYBOOKS[id];
}

export function listIncidentPlaybooks(): IncidentPlaybook[] {
  return Object.values(INCIDENT_PLAYBOOKS);
}
