/**
 * NOT_APPLICABLE accounting disposition — never auto-inferred from missing evidence.
 */
import type {
  DimensionAttestation,
  EvidenceItem,
  TenantIsolationDimension,
} from "./types";
import { buildEvidence } from "./evidence";

export type NotApplicableClaim = {
  dimension: TenantIsolationDimension;
  componentAbsent: boolean;
  evidence: EvidenceItem;
  exclusionRecorded: boolean;
  humanAcceptanceId: string | null;
};

/**
 * Missing evidence → UNKNOWN. Never converts to NOT_APPLICABLE automatically.
 */
export function dispositionForMissingEvidence(): "UNKNOWN" {
  return "UNKNOWN";
}

export function tryMarkNotApplicable(claim: NotApplicableClaim): DimensionAttestation {
  const humanAccepted = !!claim.humanAcceptanceId;
  const eligible =
    claim.componentAbsent &&
    claim.exclusionRecorded &&
    humanAccepted &&
    claim.evidence.source === "HUMAN_ACCEPTED_EXCLUSION";

  if (!eligible) {
    return {
      dimension: claim.dimension,
      status: dispositionForMissingEvidence(),
      evidence: claim.evidence ? [claim.evidence] : [],
      notes: [
        "NOT_APPLICABLE refused — requires absent component + evidence + recorded exclusion + human acceptance",
      ],
      notApplicable: {
        recorded: claim.exclusionRecorded,
        humanAccepted,
        humanAcceptanceId: claim.humanAcceptanceId ?? undefined,
      },
    };
  }

  return {
    dimension: claim.dimension,
    status: "NOT_APPLICABLE",
    evidence: [claim.evidence],
    notes: ["NOT_APPLICABLE accepted under TI-A rules"],
    notApplicable: {
      recorded: true,
      humanAccepted: true,
      humanAcceptanceId: claim.humanAcceptanceId!,
    },
  };
}

export function autoInferNotApplicableFromMissing(): never {
  throw new Error(
    "NOT_APPLICABLE must never be automatically inferred from missing evidence",
  );
}

export function missingEvidenceAttestation(
  dimension: TenantIsolationDimension,
): DimensionAttestation {
  return {
    dimension,
    status: "UNKNOWN",
    evidence: [],
    notes: ["missing evidence → UNKNOWN (not NOT_APPLICABLE)"],
  };
}

export function recordedNotApplicableExample(
  dimension: TenantIsolationDimension,
  humanAcceptanceId: string,
): DimensionAttestation {
  return tryMarkNotApplicable({
    dimension,
    componentAbsent: true,
    exclusionRecorded: true,
    humanAcceptanceId,
    evidence: buildEvidence({
      dimension,
      source: "HUMAN_ACCEPTED_EXCLUSION",
      summary: "component absent; human accepted exclusion",
      humanAcceptanceId,
      details: { componentAbsent: true },
    }),
  });
}
