/**
 * Rick Cybersecurity Stage 1 — types.
 * Application network policy (not OS firewall).
 */
export type NetworkClassification =
  | "TRUSTED_INTERNAL"
  | "APPROVED_PROVIDER"
  | "UNTRUSTED_WEB"
  | "DENIED";

export type NetworkDecision = "ALLOW" | "DENY";

export type NetworkOperation =
  | "PAGE_FETCH"
  | "PROVIDER_REQUEST"
  | "OLLAMA"
  | "ADMIN_API"
  | "GENERIC";

export type NetworkPolicyClass =
  | "TRUSTED_INTERNAL"
  | "APPROVED_PROVIDER"
  | "UNTRUSTED_WEB_FETCH";

export type NetworkDecisionRecord = {
  id: string;
  timestamp: string;
  operation: NetworkOperation;
  destinationHost: string;
  destinationPort?: number;
  scheme?: string;
  classification: NetworkClassification;
  decision: NetworkDecision;
  reason: string;
  /** Never secrets — sanitized summary only */
  detail?: string;
};

export type EvaluateDestinationOpts = {
  url: string;
  policyClass: NetworkPolicyClass;
  operation?: NetworkOperation;
  /** Provider id when APPROVED_PROVIDER */
  providerId?: string;
  /** Skip DNS (sync-only hostname/IP checks) */
  skipDns?: boolean;
  /** Injectable DNS resolver for tests */
  resolveIps?: (hostname: string) => Promise<string[]>;
};

export type EvaluateDestinationResult = {
  ok: boolean;
  decision: NetworkDecision;
  classification: NetworkClassification;
  reason: string;
  url?: URL;
  resolvedIps?: string[];
  userMessage?: string;
};

/** Future coding sandbox network modes — hooks only for Stage 1. */
export type SandboxNetworkMode =
  | "DENY"
  | "ALLOW_PROVIDER_ONLY"
  | "ALLOW_EXPLICIT_HOSTS";

export type SandboxNetworkPolicy = {
  mode: SandboxNetworkMode;
  explicitHosts?: string[];
};
