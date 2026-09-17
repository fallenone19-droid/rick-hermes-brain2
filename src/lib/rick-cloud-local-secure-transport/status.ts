/**
 * Status rules + composite fail-closed aggregation.
 * Live verified flags are structurally forced to NO.
 */
import type {
  CompositeTransportAttestation,
  DimensionAttestation,
  EndpointAttestation,
  EndpointKind,
  EvidenceItem,
  FixtureLabel,
  LiveStatusHardWall,
  TransportDimension,
  TransportStatus,
} from "./types";
import { fixtureCannotCertifyLiveSecure } from "./evidence";

export function liveStatusHardWall(
  channelStatus: TransportStatus = "NOT_CONFIGURED",
): LiveStatusHardWall {
  return {
    CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED: "NO",
    SECURE_TRANSPORT_VERIFIED: "NO",
    CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED: "NO",
    CURRENT_SECURE_CHANNEL_STATUS: channelStatus,
  };
}

/** Attempting to set live YES is always blocked. */
export function attemptSetLiveSecureTransportVerified(
  _desired: "YES" | "NO",
): { ok: false; kind: "LIVE_STATUS_WALL_BLOCKED"; value: "NO" } {
  void _desired;
  return {
    ok: false,
    kind: "LIVE_STATUS_WALL_BLOCKED",
    value: "NO",
  };
}

export function statusFromEvidence(opts: {
  dimension: TransportDimension;
  evidence: EvidenceItem | null;
  observedStatus: TransportStatus;
}): TransportStatus {
  if (!opts.evidence) {
    if (
      opts.dimension === "LIVE_SOCKET_SESSION" ||
      opts.dimension === "MUTUAL_AUTHENTICATION" ||
      opts.dimension === "TENANT_BOUNDARY"
    ) {
      return "NOT_CONFIGURED";
    }
    return "UNKNOWN";
  }
  if (opts.evidence.freshness === "STALE") return "UNKNOWN";
  if (
    fixtureCannotCertifyLiveSecure(opts.evidence.source, opts.observedStatus)
  ) {
    return "NOT_CONFIGURED";
  }
  if (opts.observedStatus === "SECURE_TRANSPORT_VERIFIED") {
    // CL-B cannot emit live SECURE_TRANSPORT_VERIFIED
    return "EXTERNAL_VERIFICATION_REQUIRED";
  }
  return opts.observedStatus;
}

export function aggregateComposite(opts: {
  observerEndpoint: EndpointKind;
  endpoints: EndpointAttestation[];
  dimensions: DimensionAttestation[];
  channelClassification?: TransportStatus;
  notes?: string[];
  fixtureLabels?: FixtureLabel[];
}): CompositeTransportAttestation {
  const notes = [...(opts.notes || [])];
  const channelClassification =
    opts.channelClassification ?? "EXTERNAL_SYNC_SECURITY_DEPENDENCY";

  const hasReconcile = opts.dimensions.some(
    (d) => d.status === "RECONCILE_REQUIRED",
  );
  const hasUnsafe = opts.dimensions.some(
    (d) => d.status === "UNSAFE_EXPOSURE_DETECTED",
  );
  const hasSpoof = opts.dimensions.some(
    (d) => d.status === "NODE_SPOOF_DENIED",
  );

  let compositeStatus: TransportStatus = channelClassification;
  if (hasSpoof) compositeStatus = "NODE_SPOOF_DENIED";
  else if (hasUnsafe) compositeStatus = "UNSAFE_EXPOSURE_DETECTED";
  else if (hasReconcile) compositeStatus = "RECONCILE_REQUIRED";

  const externalVerificationRequired =
    opts.dimensions.some(
      (d) =>
        d.status === "EXTERNAL_VERIFICATION_REQUIRED" ||
        Boolean(d.externalVerificationRequired),
    ) || true;

  // Structural hard wall — never YES from aggregate
  const liveStatus = liveStatusHardWall(
    channelClassification === "EXTERNAL_SYNC_SECURITY_DEPENDENCY"
      ? "NOT_CONFIGURED"
      : channelClassification,
  );

  notes.push(
    "CL-B composite hard-wall: live secure transport verified flag remains NO",
    "TENANT_ISOLATION_VERIFIED=NO",
    "REAL_TRANSPORT_MUTATIONS_EXECUTED=NO",
  );

  return {
    observerEndpoint: opts.observerEndpoint,
    endpoints: opts.endpoints,
    dimensions: opts.dimensions,
    channelClassification,
    compositeStatus,
    liveStatus,
    tenantIsolationVerified: false,
    externalVerificationRequired,
    generatedAt: new Date().toISOString(),
    notes,
    fixtureLabels: opts.fixtureLabels,
  };
}
