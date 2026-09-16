/**
 * Read-only cloud perimeter representation.
 * Loads durable attestation only — does not write or mutate provider state.
 */
import type { HostIdentity, PerimeterStatus, ScopeAttestation } from "./types";
import { cloudPerimeterIdentity } from "./host-identity";
import { buildEvidence } from "./evidence";
import { statusFromEvidence } from "./status";
import { loadCloudAttestationReadOnly } from "./read-only-facade";

export type CloudInspectionInput = {
  observer: HostIdentity;
  fixture?: {
    status: PerimeterStatus;
    summary: string;
    publicPorts?: number[];
  };
};

export async function inspectCloudPerimeter(
  input: CloudInspectionInput,
): Promise<ScopeAttestation> {
  const host = cloudPerimeterIdentity(input.observer);
  const notes: string[] = [
    "cloud credential possession ≠ mutation authority",
    "HP-D NOT_AUTHORIZED",
  ];

  if (input.fixture) {
    const evidence = buildEvidence({
      hostId: host.hostId,
      hostKind: host.hostKind,
      scope: "CLOUD_SG",
      source: "FIXTURE",
      summary: input.fixture.summary,
      details: { publicPorts: input.fixture.publicPorts ?? [] },
    });
    return {
      scope: "CLOUD_SG",
      status: statusFromEvidence({
        scope: "CLOUD_SG",
        evidence,
        observedStatus: input.fixture.status,
      }),
      host,
      evidence: [evidence],
      notes: [...notes, "fixture cloud inspection"],
    };
  }

  const att = await loadCloudAttestationReadOnly();
  let observedStatus: PerimeterStatus = "EXTERNAL_VERIFICATION_REQUIRED";
  let summary = "cloud perimeter UNKNOWN — EXTERNAL_OPS_VERIFICATION_REQUIRED";

  if (!att) {
    observedStatus = "EXTERNAL_VERIFICATION_REQUIRED";
  } else if (att.externalOpsRequired || att.status === "UNKNOWN") {
    observedStatus = "EXTERNAL_VERIFICATION_REQUIRED";
    summary = att.note || summary;
  } else if (att.status === "PARTIAL") {
    observedStatus = "PARTIALLY_ENFORCED";
    summary = att.note || "cloud perimeter PARTIAL";
  } else if (att.status === "VERIFIED") {
    // Durable manual attestation — OS_PROVIDER / DURABLE; still not mutation
    observedStatus = "ENFORCED_VERIFIED";
    summary = att.note || "cloud perimeter durable VERIFIED attestation";
  }

  const evidence = buildEvidence({
    hostId: host.hostId,
    hostKind: host.hostKind,
    scope: "CLOUD_SG",
    source: att ? "DURABLE_ATTESTATION" : "DIRECT_OBSERVATION",
    summary,
    details: att
      ? {
          status: att.status,
          publicPorts: att.publicPorts,
          restrictedPorts: att.restrictedPorts,
          externalOpsRequired: att.externalOpsRequired,
          // never include secrets
        }
      : { missing: true },
  });

  return {
    scope: "CLOUD_SG",
    status: statusFromEvidence({
      scope: "CLOUD_SG",
      evidence,
      observedStatus,
    }),
    host,
    evidence: [evidence],
    notes,
  };
}
