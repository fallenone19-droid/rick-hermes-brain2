/**
 * Stage 1 evidence-origin boundary. Labels identify the evidence source and
 * cannot convert fixture data or a builder assessment into certification.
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

export type AuditBoundaryDecision = { ok: boolean; reason: string };

export function isEvidenceOrigin(value: string): value is EvidenceOrigin {
  return (EVIDENCE_ORIGINS as readonly string[]).includes(value);
}

export function isLiveEvidence(evidence: AuditEvidence): boolean {
  return evidence.origin === "LIVE" && evidence.isFixture !== true;
}

export function fixtureIsNotLive(evidence: AuditEvidence): AuditBoundaryDecision {
  if (evidence.isFixture && evidence.origin !== "FIXTURE") {
    return { ok: false, reason: "Evidence marked as fixture must use the FIXTURE origin" };
  }
  if (evidence.origin === "FIXTURE") {
    return { ok: true, reason: "Fixture evidence is labeled FIXTURE, not LIVE" };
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

export function validateExternalAuditRecord(
  record: ExternalAuditRecord,
): AuditBoundaryDecision {
  for (const evidence of record.evidence) {
    const boundary = fixtureIsNotLive(evidence);
    if (!boundary.ok) return boundary;
  }
  if (
    record.verdict === "PASS" &&
    record.requiresIndependentEvidence &&
    !record.evidence.some(isIndependentEvidence)
  ) {
    return { ok: false, reason: "External PASS requires independently-originated evidence" };
  }
  return { ok: true, reason: "Evidence origins are truthfully represented" };
}

export function controlCenterVerdictSource(record: ExternalAuditRecord): string {
  if (record.evidence.some((evidence) => !fixtureIsNotLive(evidence).ok)) {
    return "INVALID EVIDENCE ORIGIN — FIXTURE NOT LIVE";
  }
  switch (record.verdictSource) {
    case "BUILDER":
      return "BUILDER SELF-ASSESSMENT — not external certification";
    case "FIXTURE":
      return "FIXTURE — test evidence only; not LIVE";
    case "OPENAI_INDEPENDENT_REVIEW":
      return "OPENAI INDEPENDENT REVIEW";
    case "DETERMINISTIC_VALIDATION":
      return "DETERMINISTIC VALIDATION";
    case "LIVE":
      return "LIVE EVIDENCE";
  }
}

export function createExternalAuditRecord(
  input: ExternalAuditRecord,
): ExternalAuditRecord {
  return { ...input, evidence: input.evidence.map((evidence) => ({ ...evidence })) };
}
