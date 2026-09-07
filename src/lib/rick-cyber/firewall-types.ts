/**
 * Firewall rule plan types — Cyber Stage 2.
 */
export type FirewallPlatform = "windows" | "linux";

export type FirewallRuleAction = "Allow" | "Block";
export type FirewallDirection = "Inbound" | "Outbound";

export type FirewallRule = {
  name: string;
  direction: FirewallDirection;
  action: FirewallRuleAction;
  protocol: "TCP" | "UDP" | "Any";
  localPort?: number;
  remoteAddress?: string; // Any | 127.0.0.1 | CIDR
  profile?: "Any" | "Public" | "Private" | "Domain";
  note?: string;
};

export type FirewallPlanStatus =
  | "PROPOSED"
  | "VALIDATED"
  | "APPROVED"
  | "APPLIED"
  | "VERIFIED"
  | "ROLLED_BACK"
  | "FAILED"
  | "SIMULATED";

export type FirewallRulePlan = {
  id: string;
  platform: FirewallPlatform;
  status: FirewallPlanStatus;
  rules: FirewallRule[];
  rollbackRules: FirewallRule[];
  rationale: string;
  createdAt: string;
  validatedAt?: string;
  approvedAt?: string;
  approvalId?: string;
  appliedAt?: string;
  verifiedAt?: string;
  verifyNotes?: string[];
  applyMode?: "live" | "simulated" | "script_only";
  scriptPath?: string;
  error?: string;
};

export type FirewallVerifyResult = {
  ok: boolean;
  notes: string[];
  exposureSummary?: string;
};
