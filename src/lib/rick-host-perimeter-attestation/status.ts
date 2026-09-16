/**
 * Status rules + composite fail-closed aggregation.
 */
import type {
  CompositeAttestation,
  EvidenceItem,
  EvidenceScope,
  HostIdentity,
  PerimeterStatus,
  ScopeAttestation,
} from "./types";
import { fixtureCannotCertifyLive } from "./evidence";

const BLOCKING_FOR_COMPOSITE_VERIFIED: PerimeterStatus[] = [
  "UNKNOWN",
  "EXTERNAL_VERIFICATION_REQUIRED",
  "MISCONFIGURED",
  "UNSAFE_EXPOSURE_DETECTED",
];

/** Required scopes for a composite ENFORCED_VERIFIED claim. */
export const REQUIRED_SCOPES_FOR_COMPOSITE_VERIFIED: EvidenceScope[] = [
  "LISTENERS",
  "HOST_FIREWALL",
  "CLOUD_SG",
];

export function statusFromEvidence(opts: {
  scope: EvidenceScope;
  evidence: EvidenceItem | null;
  observedStatus: PerimeterStatus;
}): PerimeterStatus {
  if (!opts.evidence) {
    return opts.scope === "CLOUD_SG" || opts.scope === "HOST_FIREWALL"
      ? "EXTERNAL_VERIFICATION_REQUIRED"
      : "UNKNOWN";
  }
  if (opts.evidence.freshness === "STALE") {
    // Stale cannot support ENFORCED_VERIFIED
    if (opts.observedStatus === "ENFORCED_VERIFIED") {
      return "EXTERNAL_VERIFICATION_REQUIRED";
    }
  }
  if (
    fixtureCannotCertifyLive(opts.evidence.source, opts.observedStatus)
  ) {
    return "UNKNOWN";
  }
  return opts.observedStatus;
}

export function aggregateComposite(opts: {
  host: HostIdentity;
  scopes: ScopeAttestation[];
  notes?: string[];
}): CompositeAttestation {
  const byScope = new Map(opts.scopes.map((s) => [s.scope, s]));
  const notes = [...(opts.notes || [])];

  let externalOps = opts.scopes.some(
    (s) => s.status === "EXTERNAL_VERIFICATION_REQUIRED",
  );
  const windowsLocalHostVerified =
    opts.host.hostKind === "WINDOWS_LOCAL_RICK" &&
    opts.scopes.every(
      (s) =>
        s.status !== "EXTERNAL_VERIFICATION_REQUIRED" &&
        s.status !== "UNKNOWN",
    );

  // Unsafe wins
  if (opts.scopes.some((s) => s.status === "UNSAFE_EXPOSURE_DETECTED")) {
    return {
      host: opts.host,
      scopes: opts.scopes,
      compositeStatus: "UNSAFE_EXPOSURE_DETECTED",
      windowsLocalHostVerified: false,
      externalOpsVerificationRequired: externalOps,
      generatedAt: new Date().toISOString(),
      notes: [...notes, "unsafe exposure in at least one scope"],
    };
  }

  // Composite ENFORCED_VERIFIED only if all required scopes are ENFORCED_VERIFIED and fresh enough
  const requiredOk = REQUIRED_SCOPES_FOR_COMPOSITE_VERIFIED.every((scope) => {
    const s = byScope.get(scope);
    if (!s) return false;
    if (BLOCKING_FOR_COMPOSITE_VERIFIED.includes(s.status)) return false;
    if (s.status !== "ENFORCED_VERIFIED") return false;
    if (s.evidence.some((e) => e.freshness === "STALE")) return false;
    if (s.evidence.some((e) => e.source === "FIXTURE")) return false;
    return true;
  });

  if (requiredOk) {
    return {
      host: opts.host,
      scopes: opts.scopes,
      compositeStatus: "ENFORCED_VERIFIED",
      windowsLocalHostVerified,
      externalOpsVerificationRequired: false,
      generatedAt: new Date().toISOString(),
      notes,
    };
  }

  // If any required missing/external
  for (const scope of REQUIRED_SCOPES_FOR_COMPOSITE_VERIFIED) {
    const s = byScope.get(scope);
    if (!s || BLOCKING_FOR_COMPOSITE_VERIFIED.includes(s.status)) {
      externalOps =
        externalOps ||
        !s ||
        s.status === "EXTERNAL_VERIFICATION_REQUIRED" ||
        s.status === "UNKNOWN";
    }
  }

  if (opts.scopes.some((s) => s.status === "MISCONFIGURED")) {
    return {
      host: opts.host,
      scopes: opts.scopes,
      compositeStatus: "MISCONFIGURED",
      windowsLocalHostVerified: false,
      externalOpsVerificationRequired: externalOps,
      generatedAt: new Date().toISOString(),
      notes,
    };
  }

  if (opts.scopes.some((s) => s.status === "PARTIALLY_ENFORCED")) {
    return {
      host: opts.host,
      scopes: opts.scopes,
      compositeStatus: "PARTIALLY_ENFORCED",
      windowsLocalHostVerified: false,
      externalOpsVerificationRequired: externalOps,
      generatedAt: new Date().toISOString(),
      notes: [
        ...notes,
        "composite cannot be ENFORCED_VERIFIED — required scopes incomplete",
      ],
    };
  }

  if (opts.scopes.some((s) => s.status === "NOT_ENFORCED")) {
    return {
      host: opts.host,
      scopes: opts.scopes,
      compositeStatus: "NOT_ENFORCED",
      windowsLocalHostVerified: false,
      externalOpsVerificationRequired: externalOps,
      generatedAt: new Date().toISOString(),
      notes,
    };
  }

  if (externalOps) {
    return {
      host: opts.host,
      scopes: opts.scopes,
      compositeStatus: "EXTERNAL_VERIFICATION_REQUIRED",
      windowsLocalHostVerified: false,
      externalOpsVerificationRequired: true,
      generatedAt: new Date().toISOString(),
      notes,
    };
  }

  return {
    host: opts.host,
    scopes: opts.scopes,
    compositeStatus: "UNKNOWN",
    windowsLocalHostVerified: false,
    externalOpsVerificationRequired: false,
    generatedAt: new Date().toISOString(),
    notes,
  };
}
