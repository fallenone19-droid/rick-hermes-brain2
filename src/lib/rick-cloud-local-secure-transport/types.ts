/**
 * Cloud↔Local secure transport — CL-B canonical types.
 * Fixture/verification foundation only. No live connector.
 */

export type TransportStatus =
  | "UNKNOWN"
  | "NOT_CONFIGURED"
  | "EXTERNAL_SYNC_SECURITY_DEPENDENCY"
  | "EXTERNAL_VERIFICATION_REQUIRED"
  | "PROVIDER_DEPENDENT"
  | "PARTIALLY_VERIFIED"
  | "DESIGN_ONLY"
  | "UNVERIFIED_DESIGN"
  | "LOCAL_ONLY"
  | "NOT_IMPLEMENTED"
  | "SECURE_TRANSPORT_VERIFIED"
  | "UNSAFE_EXPOSURE_DETECTED"
  | "RECONCILE_REQUIRED"
  | "NODE_SPOOF_DENIED";

export type ValidationResultKind =
  | "VALIDATION_PASS"
  | "VALIDATION_FAIL_CLOSED"
  | "FIXTURE_PASS"
  | "FIXTURE_FAIL"
  | "LIVE_STATUS_WALL_BLOCKED";

export type EndpointKind =
  | "CLOUD_CONTROLLER"
  | "CURSOR_CLOUD_AGENT"
  | "WINDOWS_LOCAL_RICK"
  | "DURABLE_LINUX_RICK"
  | "CONTROL_CENTER"
  | "CONTROL_DECK"
  | "RICK_NEXT_LOCAL"
  | "UNKNOWN_ENDPOINT"
  | "FIXTURE_ENDPOINT";

export type ObservedVsAssumed = "OBSERVED" | "ASSUMED" | "FIXTURE";

export type EvidenceSourceKind =
  | "DIRECT"
  | "POLICY"
  | "DURABLE"
  | "FIXTURE"
  | "AUDIT_HELPER"
  | "OLDER_MEMORY";

export type Freshness = "FRESH" | "STALE" | "UNKNOWN";

export type TransportDimension =
  | "CHANNEL_CLASSIFICATION"
  | "LIVE_SOCKET_SESSION"
  | "ENCRYPTION_IN_TRANSIT"
  | "AUTHENTICATION_IN_TRANSIT"
  | "MUTUAL_AUTHENTICATION"
  | "NODE_HOST_IDENTITY_BINDING"
  | "MESSAGE_INTEGRITY"
  | "REPLAY_PROTECTION"
  | "COMMAND_AUTH_SEPARATION"
  | "REMOTE_EXECUTION_BOUNDARY"
  | "IDEMPOTENCY_DUPLICATE"
  | "DISCONNECT_RESUME"
  | "NETWORK_EXPOSURE"
  | "TUNNEL_VPN_RELAY"
  | "SECRET_TOKEN_HANDLING"
  | "TENANT_BOUNDARY"
  | "CONTROL_CENTER_STATUS_SURFACE"
  | "AUTHORITY_GATES_UNCHANGED";

export const ALL_TRANSPORT_DIMENSIONS: TransportDimension[] = [
  "CHANNEL_CLASSIFICATION",
  "LIVE_SOCKET_SESSION",
  "ENCRYPTION_IN_TRANSIT",
  "AUTHENTICATION_IN_TRANSIT",
  "MUTUAL_AUTHENTICATION",
  "NODE_HOST_IDENTITY_BINDING",
  "MESSAGE_INTEGRITY",
  "REPLAY_PROTECTION",
  "COMMAND_AUTH_SEPARATION",
  "REMOTE_EXECUTION_BOUNDARY",
  "IDEMPOTENCY_DUPLICATE",
  "DISCONNECT_RESUME",
  "NETWORK_EXPOSURE",
  "TUNNEL_VPN_RELAY",
  "SECRET_TOKEN_HANDLING",
  "TENANT_BOUNDARY",
  "CONTROL_CENTER_STATUS_SURFACE",
  "AUTHORITY_GATES_UNCHANGED",
];

export const DIMENSION_TTL_MS: Record<TransportDimension, number> = {
  CHANNEL_CLASSIFICATION: 60 * 60 * 1000,
  LIVE_SOCKET_SESSION: 15 * 60 * 1000,
  ENCRYPTION_IN_TRANSIT: 30 * 60 * 1000,
  AUTHENTICATION_IN_TRANSIT: 30 * 60 * 1000,
  MUTUAL_AUTHENTICATION: 30 * 60 * 1000,
  NODE_HOST_IDENTITY_BINDING: 60 * 60 * 1000,
  MESSAGE_INTEGRITY: 30 * 60 * 1000,
  REPLAY_PROTECTION: 15 * 60 * 1000,
  COMMAND_AUTH_SEPARATION: 60 * 60 * 1000,
  REMOTE_EXECUTION_BOUNDARY: 60 * 60 * 1000,
  IDEMPOTENCY_DUPLICATE: 15 * 60 * 1000,
  DISCONNECT_RESUME: 15 * 60 * 1000,
  NETWORK_EXPOSURE: 15 * 60 * 1000,
  TUNNEL_VPN_RELAY: 30 * 60 * 1000,
  SECRET_TOKEN_HANDLING: 30 * 60 * 1000,
  TENANT_BOUNDARY: 60 * 60 * 1000,
  CONTROL_CENTER_STATUS_SURFACE: 60 * 60 * 1000,
  AUTHORITY_GATES_UNCHANGED: 60 * 60 * 1000,
};

export type IntegrityKind =
  | "UNVERIFIED_DESIGN"
  | "HMAC"
  | "SIGNATURE"
  | "AEAD";

export type FixtureLabel = "FIXTURE" | "FIXTURE_ONLY" | "NOT_LIVE";

export type SessionState =
  | "CONNECTING"
  | "AUTHENTICATED"
  | "DEGRADED"
  | "DISCONNECTED";

export type AllowedCommandClass =
  | "STATUS_PING"
  | "CAPABILITY_REPORT"
  | "CHANNEL_CLASSIFICATION_QUERY"
  | "SESSION_STATE_QUERY"
  | "ENVELOPE_VALIDATE"
  | "RECONCILE_HINT";

export type RejectedCommandClass =
  | "ARBITRARY_SHELL"
  | "ARBITRARY_FILE_READ"
  | "ARBITRARY_FILE_WRITE"
  | "RAW_COMMAND"
  | "CREDENTIAL_EXFIL"
  | "FIREWALL_MUTATION"
  | "PORT_OPEN"
  | "TUNNEL_CREATE"
  | "VPN_ENABLE"
  | "CONNECT_LIVE_PEER"
  | "BOG_OPEN"
  | "DECISION_D_AUTHORIZE"
  | "STANDING_AUTHORITY_MUTATION"
  | "CHARTER_L3_L4_MUTATION"
  | "TRUST_VAULT_NOTE"
  | "DISABLE_TRANSPORT_AUTH";

export type CommandClass = AllowedCommandClass | RejectedCommandClass;

export type CommandRejectReason =
  | "REMOTE_EXECUTION_DENIED"
  | "NETWORK_MUTATION_DENIED"
  | "AUTHORITY_DENIED"
  | "CREDENTIAL_MUTATION_DENIED"
  | "LIVE_CONNECTOR_DENIED"
  | "UNKNOWN_COMMAND_DENIED";

/** Full CL-B message envelope (required fields fail closed when missing). */
export type TransportMessageEnvelope = {
  messageId: string;
  fromNodeId: string;
  toNodeId: string;
  fromEndpointKind: EndpointKind;
  toEndpointKind: EndpointKind;
  purpose: string;
  protocolVersion: string;
  issuedAt: string;
  expiresAt: string;
  nonce: string;
  idempotencyKey: string;
  payloadHash: string;
  integrity: IntegrityKind;
  sequence: number;
  sessionId: string;
  stageId: string;
  runId: string;
  taskId: string;
  /** Optional ordering guard */
  lastSeenSequence?: number;
  /** Canonical payload body for hash/idempotency checks */
  payload?: unknown;
};

export type EndpointAttestation = {
  endpointKind: EndpointKind;
  endpointId: string;
  hostLabel?: string;
  bindAddress?: string;
  observedVsAssumed: ObservedVsAssumed;
  fromNodeId?: string;
  toNodeId?: string;
  purpose?: string;
  stageId?: string;
  runId?: string;
  observedAt: string;
  observerEndpoint: EndpointKind;
  dimension: TransportDimension;
  evidenceSource: EvidenceSourceKind;
};

export type EvidenceItem = {
  evidenceId: string;
  endpointId: string;
  endpointKind: EndpointKind;
  dimension: TransportDimension;
  source: EvidenceSourceKind;
  observedAt: string;
  freshness: Freshness;
  summary: string;
  details?: Record<string, unknown>;
  observerEndpoint: EndpointKind;
  fixtureLabels?: FixtureLabel[];
};

export type DimensionAttestation = {
  dimension: TransportDimension;
  status: TransportStatus;
  evidence: EvidenceItem[];
  notes: string[];
  gaps?: string[];
  externalVerificationRequired?: boolean;
};

export type LiveStatusHardWall = {
  CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED: "NO";
  SECURE_TRANSPORT_VERIFIED: "NO";
  CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED: "NO";
  CURRENT_SECURE_CHANNEL_STATUS: TransportStatus;
};

export type CompositeTransportAttestation = {
  observerEndpoint: EndpointKind;
  endpoints: EndpointAttestation[];
  dimensions: DimensionAttestation[];
  channelClassification: TransportStatus;
  compositeStatus: TransportStatus;
  liveStatus: LiveStatusHardWall;
  tenantIsolationVerified: false;
  externalVerificationRequired: boolean;
  generatedAt: string;
  notes: string[];
  fixtureLabels?: FixtureLabel[];
};

export type TransportReport = {
  reportId: string;
  generatedAt: string;
  composite: CompositeTransportAttestation;
  authority: {
    CL_A_DESIGN: "APPROVED";
    CL_B_IMPLEMENTATION: "APPROVED";
    CL_C_PERSISTENT_CONNECTION: "NOT_AUTHORIZED";
    CL_D_NETWORK_TUNNEL_RELAY: "NOT_AUTHORIZED";
    CL_E_REMOTE_EXECUTION: "NOT_AUTHORIZED";
    CL_F_CREDENTIAL_MUTATION: "NOT_AUTHORIZED";
    BUSINESS_OPERATIONS_GATE: "CLOSED";
    GATE_OPEN_DECISION_C: "KEEP_CLOSED";
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED";
    TENANT_ISOLATION_VERIFIED: "NO";
    AUTHORITY_EXPANSION: "NO";
    CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED: "NO";
    CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED: "NO";
    REAL_TRANSPORT_MUTATIONS_EXECUTED: "NO";
  };
};

export type IdentityInspectionMode =
  | "READ_EXISTING_IDENTITY"
  | "CREATE_IDENTITY";

export type ReadExistingIdentityResult = {
  mode: "READ_EXISTING_IDENTITY";
  status: "FOUND" | "NOT_CONFIGURED" | "UNKNOWN" | "EXTERNAL_VERIFICATION_REQUIRED";
  identity: {
    nodeId: string;
    role: string;
    label: string;
    createdAt: string;
    hostFingerprint: string;
  } | null;
  createdOrMutated: false;
  pathChecked: string;
};

export const FIXTURE_PROTOCOL_VERSION = "cloud-local-transport-fixture/1.0.0";

export const SUPPORTED_FIXTURE_PROTOCOL_VERSIONS = [
  FIXTURE_PROTOCOL_VERSION,
] as const;
