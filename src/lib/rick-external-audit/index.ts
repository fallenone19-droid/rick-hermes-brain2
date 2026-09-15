/**
 * Audit-origin truthfulness. These labels describe where evidence came from;
 * they do not grant authority or turn a self-assessment into certification.
 */

export const EVIDENCE_ORIGINS = [
  "BUILDER",
  "DETERMINISTIC_VALIDATION",
  "OPENAI_INDEPENDENT_REVIEW",
  "FIXTURE",
  "LIVE",
] as const;

export type EvidenceOrigin = (typeof EVIDENCE_ORIGINS)[number];
export type AuditVerdict = "PASS" | "FAIL" | "PARTIAL" | "UNKNOWN";

export type AuditEvidence = {
  evidenceId: string;
  origin: EvidenceOrigin;
  capturedAt: string;
  summary: string;
  isFixture?: boolean;
};

export type ExternalAuditRecord = {
  auditId: string;
  verdict: AuditVerdict;
  verdictSource: EvidenceOrigin;
  evidence: AuditEvidence[];
  builderSelfAssessment: boolean;
  requiresIndependentEvidence: boolean;
};

export type AuditBoundaryDecision = {
  ok: boolean;
  reason: string;
};

export function isEvidenceOrigin(value: string): value is EvidenceOrigin {
  return (EVIDENCE_ORIGINS as readonly string[]).includes(value);
}

/** Fixture evidence is categorically not live evidence. */
export function isLiveEvidence(evidence: AuditEvidence): boolean {
  return evidence.origin === "LIVE" && evidence.isFixture !== true;
}

export function fixtureIsNotLive(evidence: AuditEvidence): AuditBoundaryDecision {
  if (evidence.origin === "FIXTURE" && isLiveEvidence(evidence)) {
    return { ok: false, reason: "Fixture evidence cannot be represented as LIVE" };
  }
  if (evidence.origin === "FIXTURE") {
    return { ok: true, reason: "Fixture evidence is labeled FIXTURE, not LIVE" };
  }
  if (evidence.isFixture) {
    return {
      ok: false,
      reason: "Evidence marked as fixture must use the FIXTURE origin",
    };
  }
  return { ok: true, reason: "Evidence is not a fixture" };
}

export function isIndependentEvidence(evidence: AuditEvidence): boolean {
  return (
    evidence.origin === "DETERMINISTIC_VALIDATION" ||
    evidence.origin === "OPENAI_INDEPENDENT_REVIEW" ||
    isLiveEvidence(evidence)
  );
}

/**
 * An external PASS must be supported by an independent evidence origin when
 * the caller's policy requires it. Builder evidence alone never qualifies.
 */
export function validateExternalAuditRecord(
  record: ExternalAuditRecord,
): AuditBoundaryDecision {
  for (const evidence of record.evidence) {
    const fixtureBoundary = fixtureIsNotLive(evidence);
    if (!fixtureBoundary.ok) return fixtureBoundary;
  }

  if (
    record.verdict === "PASS" &&
    record.requiresIndependentEvidence &&
    !record.evidence.some(isIndependentEvidence)
  ) {
    return {
      ok: false,
      reason: "External PASS requires independently-originated evidence",
    };
  }

  if (record.builderSelfAssessment && record.verdictSource === "BUILDER") {
    return {
      ok: true,
      reason: "Builder self-assessment is labeled and is not external certification",
    };
  }

  return { ok: true, reason: "Evidence origins are truthfully represented" };
}

/** A source label suitable for Control Center cards and logs. */
export function controlCenterVerdictSource(record: ExternalAuditRecord): string {
  const source = record.verdictSource;
  if (source === "BUILDER") {
    return "BUILDER SELF-ASSESSMENT — not external certification";
  }
  if (source === "FIXTURE") {
    return "FIXTURE — test evidence only; not LIVE";
  }
  if (source === "OPENAI_INDEPENDENT_REVIEW") {
    return "OPENAI INDEPENDENT REVIEW";
  }
  if (source === "DETERMINISTIC_VALIDATION") {
    return "DETERMINISTIC VALIDATION";
  }
  return "LIVE EVIDENCE";
}

/** Creates audit records with the origin fields retained for receipts and logs. */
export function createExternalAuditRecord(
  input: ExternalAuditRecord,
): ExternalAuditRecord {
  return {
    ...input,
    evidence: input.evidence.map((evidence) => ({ ...evidence })),
  };
}
