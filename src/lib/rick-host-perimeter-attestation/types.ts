/**
 * Host/perimeter attestation — canonical types (HP-B read-only).
 * No mutation authority.
 */

export type PerimeterStatus =
  | "UNKNOWN"
  | "NOT_ENFORCED"
  | "PARTIALLY_ENFORCED"
  | "ENFORCED_VERIFIED"
  | "EXTERNAL_VERIFICATION_REQUIRED"
  | "MISCONFIGURED"
  | "UNSAFE_EXPOSURE_DETECTED";

export type HostKind =
  | "CURSOR_CLOUD_AGENT"
  | "WINDOWS_LOCAL_RICK"
  | "DURABLE_LINUX_UBUNTU"
  | "CLOUD_PROVIDER_PERIMETER"
  | "UNKNOWN_HOST";

export type EvidenceScope =
  | "LISTENERS"
  | "HOST_FIREWALL"
  | "CLOUD_SG"
  | "TLS"
  | "REMOTE_ACCESS"
  | "COMPOSITE";

export type ExposureClass =
  | "LOCALHOST"
  | "LAN_NON_LOOPBACK"
  | "PUBLIC"
  | "UNKNOWN";

export type EvidenceSourceKind =
  | "DIRECT_OBSERVATION"
  | "OS_PROVIDER_ATTESTATION"
  | "DURABLE_ATTESTATION"
  | "OLDER_MEMORY_REPORT"
  | "FIXTURE";

export type Freshness = "FRESH" | "STALE" | "UNKNOWN";

export type Platform = "windows" | "linux" | "darwin" | "unknown";

export type RuntimeKind =
  | "windows_native"
  | "wsl"
  | "linux_vm"
  | "cloud_linux"
  | "docker"
  | "unknown";

/** Known Rick-related ports (application intent). */
export const KNOWN_RICK_PORTS = [3847, 11434, 8788] as const;

export type HostIdentity = {
  hostKind: HostKind;
  hostId: string;
  hostnameObserved?: string;
  platform: Platform;
  runtimeKind: RuntimeKind;
  observedAt: string;
  observerRuntime: HostKind;
};

export type EvidenceItem = {
  evidenceId: string;
  hostId: string;
  hostKind: HostKind;
  scope: EvidenceScope;
  source: EvidenceSourceKind;
  observedAt: string;
  freshness: Freshness;
  summary: string;
  details?: Record<string, unknown>;
};

export type ScopeAttestation = {
  scope: EvidenceScope;
  status: PerimeterStatus;
  host: HostIdentity;
  evidence: EvidenceItem[];
  exposureClass?: ExposureClass;
  notes: string[];
};

export type CompositeAttestation = {
  host: HostIdentity;
  scopes: ScopeAttestation[];
  compositeStatus: PerimeterStatus;
  windowsLocalHostVerified: boolean;
  externalOpsVerificationRequired: boolean;
  generatedAt: string;
  notes: string[];
};

export type RemediationProposal = {
  kind: "REMEDIATION_PROPOSAL";
  PROPOSAL_ONLY: true;
  NOT_EXECUTED: true;
  REQUIRES_HP_C_OR_HP_D: true;
  title: string;
  bodyMarkdown: string;
  createdAt: string;
  hostId: string;
  scope: EvidenceScope;
};

export type PerimeterReport = {
  reportId: string;
  generatedAt: string;
  composite: CompositeAttestation;
  remediation?: RemediationProposal;
  authority: {
    HP_A_DESIGN: "APPROVED";
    HP_B_IMPLEMENTATION: "APPROVED";
    HP_C_HOST_FIREWALL_MUTATION: "NOT_AUTHORIZED";
    HP_D_CLOUD_PERIMETER_MUTATION: "NOT_AUTHORIZED";
    HP_E_PUBLIC_REMOTE_EXPOSURE: "NOT_AUTHORIZED";
    BUSINESS_OPERATIONS_GATE: "CLOSED";
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED";
    AUTHORITY_EXPANSION: "NO";
    NETWORK_MUTATION_AUTHORITY: "NOT_AUTHORIZED";
    REAL_NETWORK_MUTATIONS_EXECUTED: "NO";
  };
};

/** Default TTLs (ms) by scope — freshness within same hostId+scope only. */
export const SCOPE_TTL_MS: Record<EvidenceScope, number> = {
  LISTENERS: 15 * 60 * 1000,
  HOST_FIREWALL: 60 * 60 * 1000,
  CLOUD_SG: 24 * 60 * 60 * 1000,
  TLS: 60 * 60 * 1000,
  REMOTE_ACCESS: 60 * 60 * 1000,
  COMPOSITE: 15 * 60 * 1000,
};
