import type { ExternalAuditRecord } from "./stage1";

export const builderOnlyPassFixture: ExternalAuditRecord = {
  auditId: "fixture_builder_only_pass",
  verdict: "PASS",
  verdictSource: "BUILDER",
  builderSelfAssessment: true,
  requiresIndependentEvidence: true,
  evidence: [
    {
      evidenceId: "builder_note_001",
      origin: "BUILDER",
      capturedAt: "2026-09-15T00:00:00.000Z",
      summary: "Builder reports the change is complete.",
    },
  ],
};

/** This intentionally malformed fixture must never be treated as live evidence. */
export const fixtureMisrepresentedAsLiveFixture: ExternalAuditRecord = {
  auditId: "fixture_misrepresented_live",
  verdict: "PASS",
  verdictSource: "LIVE",
  builderSelfAssessment: false,
  requiresIndependentEvidence: true,
  evidence: [
    {
      evidenceId: "fixture_run_001",
      origin: "LIVE",
      isFixture: true,
      capturedAt: "2026-09-15T00:00:00.000Z",
      summary: "Synthetic test result.",
    },
  ],
};

export const independentReviewPassFixture: ExternalAuditRecord = {
  auditId: "fixture_independent_review_pass",
  verdict: "PASS",
  verdictSource: "OPENAI_INDEPENDENT_REVIEW",
  builderSelfAssessment: false,
  requiresIndependentEvidence: true,
  evidence: [
    {
      evidenceId: "review_001",
      origin: "OPENAI_INDEPENDENT_REVIEW",
      capturedAt: "2026-09-15T00:00:00.000Z",
      summary: "Independent review accepted the supplied evidence.",
    },
  ],
};
