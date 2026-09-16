/**
 * Status rules + composite fail-closed aggregation.
 * No averaging. No best-case rollup. No ID/path-name PASS.
 */
import type {
  CompositeIsolationAttestation,
  DimensionAttestation,
  EvidenceItem,
  IsolationDimension,
  IsolationStatus,
  RuntimeIdentity,
} from "./types";
import {
  REQUIRED_DIMENSIONS_FOR_COMPOSITE_VERIFIED,
} from "./types";
import { fixtureCannotCertifyLive } from "./evidence";
import { isInProcessWorker } from "./runtime-identity";

const BLOCKING_FOR_COMPOSITE_VERIFIED: IsolationStatus[] = [
  "UNKNOWN",
  "NOT_ISOLATED",
  "PARTIALLY_ISOLATED",
  "EXTERNAL_VERIFICATION_REQUIRED",
  "MISCONFIGURED",
  "BOUNDARY_VIOLATION_DETECTED",
  "STALE",
];

export function statusFromEvidence(opts: {
  dimension: IsolationDimension;
  evidence: EvidenceItem | null;
  observedStatus: IsolationStatus;
}): IsolationStatus {
  if (!opts.evidence) {
    if (
      opts.dimension === "NETWORK" ||
      opts.dimension === "TENANT_CUSTOMER"
    ) {
      return "EXTERNAL_VERIFICATION_REQUIRED";
    }
    return "UNKNOWN";
  }
  if (opts.evidence.freshness === "STALE") {
    if (opts.observedStatus === "ISOLATION_VERIFIED") {
      return "STALE";
    }
    return "STALE";
  }
  if (fixtureCannotCertifyLive(opts.evidence.source, opts.observedStatus)) {
    return "UNKNOWN";
  }
  return opts.observedStatus;
}

/**
 * In-process workers share parent env — refuse full SECRET/PROCESS/NETWORK
 * ISOLATION_VERIFIED unless caller provides extraordinary direct proof flag.
 */
export function applyInProcessTruthfulness(
  runtime: RuntimeIdentity,
  dimension: IsolationDimension,
  status: IsolationStatus,
  opts?: { extraordinaryDirectProof?: boolean },
): IsolationStatus {
  if (!isInProcessWorker(runtime)) return status;
  if (opts?.extraordinaryDirectProof) return status;
  if (
    dimension === "SECRET_ENVIRONMENT" ||
    dimension === "PROCESS_SUBPROCESS" ||
    dimension === "NETWORK"
  ) {
    if (status === "ISOLATION_VERIFIED") {
      return "NOT_ISOLATED";
    }
  }
  return status;
}

export function aggregateComposite(opts: {
  runtime: RuntimeIdentity;
  dimensions: DimensionAttestation[];
  notes?: string[];
}): CompositeIsolationAttestation {
  const byDim = new Map(opts.dimensions.map((d) => [d.dimension, d]));
  const notes = [...(opts.notes || [])];

  let externalOps = opts.dimensions.some(
    (d) =>
      d.status === "EXTERNAL_VERIFICATION_REQUIRED" ||
      Boolean(d.externalVerificationRequired),
  );

  // Boundary violation wins
  if (
    opts.dimensions.some((d) => d.status === "BOUNDARY_VIOLATION_DETECTED")
  ) {
    return {
      runtime: opts.runtime,
      dimensions: opts.dimensions,
      compositeStatus: "BOUNDARY_VIOLATION_DETECTED",
      tenantIsolationVerified: false,
      externalVerificationRequired: externalOps,
      generatedAt: new Date().toISOString(),
      notes: [...notes, "boundary violation in at least one dimension"],
    };
  }

  const requiredOk = REQUIRED_DIMENSIONS_FOR_COMPOSITE_VERIFIED.every(
    (dimension) => {
      const d = byDim.get(dimension);
      if (!d) return false;
      if (BLOCKING_FOR_COMPOSITE_VERIFIED.includes(d.status)) return false;
      if (d.status !== "ISOLATION_VERIFIED") return false;
      if (d.evidence.some((e) => e.freshness === "STALE")) return false;
      if (d.evidence.some((e) => e.source === "FIXTURE")) return false;
      return true;
    },
  );

  if (requiredOk) {
    return {
      runtime: opts.runtime,
      dimensions: opts.dimensions,
      compositeStatus: "ISOLATION_VERIFIED",
      tenantIsolationVerified: false,
      externalVerificationRequired: false,
      generatedAt: new Date().toISOString(),
      notes: [
        ...notes,
        "TENANT_ISOLATION_VERIFIED remains NO — worker isolation ≠ tenant isolation",
      ],
    };
  }

  for (const dimension of REQUIRED_DIMENSIONS_FOR_COMPOSITE_VERIFIED) {
    const d = byDim.get(dimension);
    if (!d || BLOCKING_FOR_COMPOSITE_VERIFIED.includes(d.status)) {
      externalOps =
        externalOps ||
        !d ||
        d.status === "EXTERNAL_VERIFICATION_REQUIRED" ||
        d.status === "UNKNOWN";
    }
  }

  if (opts.dimensions.some((d) => d.status === "MISCONFIGURED")) {
    return {
      runtime: opts.runtime,
      dimensions: opts.dimensions,
      compositeStatus: "MISCONFIGURED",
      tenantIsolationVerified: false,
      externalVerificationRequired: externalOps,
      generatedAt: new Date().toISOString(),
      notes,
    };
  }

  if (opts.dimensions.some((d) => d.status === "STALE")) {
    return {
      runtime: opts.runtime,
      dimensions: opts.dimensions,
      compositeStatus: "STALE",
      tenantIsolationVerified: false,
      externalVerificationRequired: externalOps,
      generatedAt: new Date().toISOString(),
      notes: [...notes, "stale evidence blocks composite ISOLATION_VERIFIED"],
    };
  }

  if (opts.dimensions.some((d) => d.status === "PARTIALLY_ISOLATED")) {
    return {
      runtime: opts.runtime,
      dimensions: opts.dimensions,
      compositeStatus: "PARTIALLY_ISOLATED",
      tenantIsolationVerified: false,
      externalVerificationRequired: externalOps,
      generatedAt: new Date().toISOString(),
      notes: [
        ...notes,
        "composite cannot be ISOLATION_VERIFIED — required dimensions incomplete",
      ],
    };
  }

  if (opts.dimensions.some((d) => d.status === "NOT_ISOLATED")) {
    return {
      runtime: opts.runtime,
      dimensions: opts.dimensions,
      compositeStatus: "NOT_ISOLATED",
      tenantIsolationVerified: false,
      externalVerificationRequired: externalOps,
      generatedAt: new Date().toISOString(),
      notes,
    };
  }

  if (externalOps) {
    return {
      runtime: opts.runtime,
      dimensions: opts.dimensions,
      compositeStatus: "EXTERNAL_VERIFICATION_REQUIRED",
      tenantIsolationVerified: false,
      externalVerificationRequired: true,
      generatedAt: new Date().toISOString(),
      notes,
    };
  }

  return {
    runtime: opts.runtime,
    dimensions: opts.dimensions,
    compositeStatus: "UNKNOWN",
    tenantIsolationVerified: false,
    externalVerificationRequired: false,
    generatedAt: new Date().toISOString(),
    notes,
  };
}

/** Strong evidence in one dimension must not mask weakness in another. */
export function strongDimensionCannotMaskWeak(
  dimensions: DimensionAttestation[],
  strong: IsolationDimension,
  weak: IsolationDimension,
): boolean {
  const s = dimensions.find((d) => d.dimension === strong);
  const w = dimensions.find((d) => d.dimension === weak);
  if (!s || !w) return true;
  if (
    s.status === "ISOLATION_VERIFIED" ||
    s.status === "PARTIALLY_ISOLATED"
  ) {
    if (
      w.status === "NOT_ISOLATED" ||
      w.status === "UNKNOWN" ||
      w.status === "BOUNDARY_VIOLATION_DETECTED" ||
      w.status === "PARTIALLY_ISOLATED"
    ) {
      // Composite must not be VERIFIED — caller checks aggregate
      return true;
    }
  }
  return true;
}
