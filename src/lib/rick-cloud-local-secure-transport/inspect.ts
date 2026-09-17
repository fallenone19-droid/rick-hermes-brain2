/**
 * Read-only inspection adapters — wrap audit helpers without mutation.
 * Live identity: READ_EXISTING_IDENTITY only (never loadOrCreateNodeIdentity).
 */
import {
  auditCloudLocalTransport,
  type TransportAudit,
} from "@/lib/rick-cyber/node-identity";
import {
  buildEndpointAttestation,
  classifyObserverEndpoint,
  LOCALHOST_BIND_INTENT,
  makeEndpointId,
} from "./endpoint-identity";
import { buildEvidence } from "./evidence";
import { readExistingNodeIdentity } from "./identity-readonly";
import { aggregateComposite, statusFromEvidence } from "./status";
import type {
  CompositeTransportAttestation,
  DimensionAttestation,
  EndpointAttestation,
  TransportDimension,
  TransportStatus,
} from "./types";
import { ALL_TRANSPORT_DIMENSIONS } from "./types";

export type InspectOptions = {
  stageId?: string;
  runId?: string;
  taskId?: string;
};

function dim(
  dimension: TransportDimension,
  status: TransportStatus,
  summary: string,
  endpoint: EndpointAttestation,
  extra?: Partial<DimensionAttestation>,
): DimensionAttestation {
  const evidence = buildEvidence({
    endpointId: endpoint.endpointId,
    endpointKind: endpoint.endpointKind,
    dimension,
    source: endpoint.evidenceSource,
    summary,
    observerEndpoint: endpoint.observerEndpoint,
  });
  return {
    dimension,
    status: statusFromEvidence({
      dimension,
      evidence,
      observedStatus: status,
    }),
    evidence: [evidence],
    notes: [summary],
    gaps: extra?.gaps,
    externalVerificationRequired: extra?.externalVerificationRequired,
  };
}

/** Read-only wrap — never mutates transport classification semantics. */
export function inspectAuditCloudLocalTransport(): TransportAudit {
  return auditCloudLocalTransport();
}

export async function inspectAllDimensions(
  opts: InspectOptions = {},
): Promise<{
  endpoints: EndpointAttestation[];
  dimensions: DimensionAttestation[];
  audit: TransportAudit;
  identity: Awaited<ReturnType<typeof readExistingNodeIdentity>>;
}> {
  const observer = classifyObserverEndpoint();
  const audit = inspectAuditCloudLocalTransport();
  const identity = await readExistingNodeIdentity();

  const cloudEp = buildEndpointAttestation({
    endpointKind: "CURSOR_CLOUD_AGENT",
    endpointId: makeEndpointId(["cloud", observer, "schema"]),
    hostLabel: "cursor-cloud-agent",
    observedVsAssumed: "OBSERVED",
    stageId: opts.stageId ?? "rick-cloud-local-secure-transport-stage1",
    runId: opts.runId,
    dimension: "CHANNEL_CLASSIFICATION",
    evidenceSource: "AUDIT_HELPER",
    observerEndpoint: observer,
  });

  const windowsEp = buildEndpointAttestation({
    endpointKind: "WINDOWS_LOCAL_RICK",
    endpointId: makeEndpointId(["windows-local", "assumed"]),
    hostLabel: "windows-local-rick",
    observedVsAssumed: "ASSUMED",
    dimension: "NODE_HOST_IDENTITY_BINDING",
    evidenceSource: "POLICY",
    observerEndpoint: observer,
  });

  const endpoints = [cloudEp, windowsEp];

  const dimensions: DimensionAttestation[] = [
    dim(
      "CHANNEL_CLASSIFICATION",
      audit.classification,
      `channel=${audit.channel}; classification=${audit.classification}`,
      cloudEp,
    ),
    dim(
      "LIVE_SOCKET_SESSION",
      "NOT_CONFIGURED",
      "No live Cloud↔Local socket/session configured",
      cloudEp,
      { externalVerificationRequired: true },
    ),
    dim(
      "ENCRYPTION_IN_TRANSIT",
      audit.encryption === "PROVIDER_DEPENDENT"
        ? "PROVIDER_DEPENDENT"
        : "UNKNOWN",
      `encryption=${audit.encryption}`,
      cloudEp,
    ),
    dim(
      "AUTHENTICATION_IN_TRANSIT",
      audit.authentication === "PROVIDER_DEPENDENT"
        ? "PROVIDER_DEPENDENT"
        : "NOT_CONFIGURED",
      `authentication=${audit.authentication}`,
      cloudEp,
    ),
    dim(
      "MUTUAL_AUTHENTICATION",
      "NOT_CONFIGURED",
      "Mutual auth not configured (CL-C+)",
      cloudEp,
      { externalVerificationRequired: true },
    ),
    dim(
      "NODE_HOST_IDENTITY_BINDING",
      identity.status === "FOUND" ? "PARTIALLY_VERIFIED" : "NOT_CONFIGURED",
      identity.status === "FOUND"
        ? `local identity FOUND nodeId=${identity.identity?.nodeId} — fingerprint is label not remote credential; mode=READ_EXISTING_IDENTITY`
        : `identity ${identity.status} — READ_EXISTING_IDENTITY; no create`,
      windowsEp,
      {
        gaps: [
          "Cursor Cloud Agent attestation cannot certify Windows Local Rick",
          "fingerprint cannot certify remote peer",
        ],
        externalVerificationRequired: true,
      },
    ),
    dim(
      "MESSAGE_INTEGRITY",
      "UNVERIFIED_DESIGN",
      "AuthenticatedNodeMessage.integrity remains UNVERIFIED_DESIGN",
      cloudEp,
    ),
    dim(
      "REPLAY_PROTECTION",
      "NOT_CONFIGURED",
      "Live replay protection not configured — fixture model only",
      cloudEp,
    ),
    dim(
      "COMMAND_AUTH_SEPARATION",
      "DESIGN_ONLY",
      "AUTHENTICATED_MESSAGE != AUTHORIZED_ACTION",
      cloudEp,
    ),
    dim(
      "REMOTE_EXECUTION_BOUNDARY",
      "DESIGN_ONLY",
      "Remote execution NOT_CONFIGURED / NOT_AUTHORIZED (CL-E)",
      cloudEp,
    ),
    dim(
      "IDEMPOTENCY_DUPLICATE",
      "NOT_CONFIGURED",
      "Live idempotency not configured — fixture ledger only",
      cloudEp,
    ),
    dim(
      "DISCONNECT_RESUME",
      "NOT_CONFIGURED",
      "No live session; resume requires re-auth in fixtures",
      cloudEp,
    ),
    dim(
      "NETWORK_EXPOSURE",
      "EXTERNAL_VERIFICATION_REQUIRED",
      `localhost bind intent documented: ${LOCALHOST_BIND_INTENT.map((b) => b.bindAddress).join(", ")} — Windows exposure EXTERNAL_VERIFICATION_REQUIRED`,
      windowsEp,
      {
        gaps: ["localhost bind intent cannot certify Windows exposure"],
        externalVerificationRequired: true,
      },
    ),
    dim(
      "TUNNEL_VPN_RELAY",
      "NOT_IMPLEMENTED",
      "Tunnel/VPN/relay MENTIONED_NOT_ENABLED — CL-D NOT_AUTHORIZED",
      cloudEp,
    ),
    dim(
      "SECRET_TOKEN_HANDLING",
      "DESIGN_ONLY",
      "No production credential mutation (CL-F NOT_AUTHORIZED)",
      cloudEp,
    ),
    dim(
      "TENANT_BOUNDARY",
      "EXTERNAL_VERIFICATION_REQUIRED",
      "TENANT_ISOLATION_VERIFIED=NO",
      cloudEp,
      { externalVerificationRequired: true },
    ),
    dim(
      "CONTROL_CENTER_STATUS_SURFACE",
      "DESIGN_ONLY",
      "Read-only CLOUD ↔ LOCAL TRANSPORT STATUS foundation",
      cloudEp,
    ),
    dim(
      "AUTHORITY_GATES_UNCHANGED",
      "DESIGN_ONLY",
      "BOG CLOSED; Decision D NOT_AUTHORIZED; CL-C/D/E/F NOT_AUTHORIZED — policy verified, not transport PASS",
      cloudEp,
    ),
  ];

  // Ensure all 18 present
  const have = new Set(dimensions.map((d) => d.dimension));
  for (const d of ALL_TRANSPORT_DIMENSIONS) {
    if (!have.has(d)) {
      dimensions.push(
        dim(d, "UNKNOWN", `missing inspector for ${d}`, cloudEp),
      );
    }
  }

  return { endpoints, dimensions, audit, identity };
}

export async function attestCloudLocalTransport(
  opts: InspectOptions = {},
): Promise<CompositeTransportAttestation> {
  const { endpoints, dimensions, audit, identity } =
    await inspectAllDimensions(opts);
  return aggregateComposite({
    observerEndpoint: classifyObserverEndpoint(),
    endpoints,
    dimensions,
    channelClassification: audit.classification,
    notes: [
      "CL-B read-only cloud↔local transport attestation",
      `vaultIsAuthorization=${audit.vaultIsAuthorization}`,
      `identityInspection=${identity.mode}:${identity.status}`,
      "CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=NO",
      "SCHEMA_EXISTS≠SECURE_TRANSPORT_VERIFIED",
    ],
  });
}
