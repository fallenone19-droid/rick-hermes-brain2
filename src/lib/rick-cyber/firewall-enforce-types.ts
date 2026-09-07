/**
 * Firewall enforcement state — Stage 3.
 * Never label a generated script as an active host firewall.
 */
export type FirewallEnforcementState =
  | "REAL_ENFORCED"
  | "SIMULATED"
  | "PROPOSE_ONLY"
  | "FIREWALL_NOT_ENFORCED"
  | "UNKNOWN";

export type FirewallBackend =
  | "ufw"
  | "nftables"
  | "iptables"
  | "windows_defender"
  | "none"
  | "cloud_external_only";

export type ExpectedFirewallPosture = {
  version: 1;
  rickPort: number;
  ollamaPort: number;
  rickBind: "loopback";
  ollamaBind: "loopback";
  inboundDefault: "deny_rick_ports_externally";
  updatedAt: string;
  planId?: string;
};

export type FirewallDriftReport = {
  drifted: boolean;
  code?: "FIREWALL_DRIFT_DETECTED" | "EXPOSURE_DRIFT_DETECTED";
  details: string[];
  expected: ExpectedFirewallPosture | null;
  enforcementState: FirewallEnforcementState;
};
