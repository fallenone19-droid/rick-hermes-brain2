/**
 * Evidence origin labeling — builder self-assessment ≠ independent verification.
 */
export type EvidenceOrigin =
  | "BUILDER"
  | "DETERMINISTIC_VALIDATION"
  | "OPENAI_INDEPENDENT_REVIEW"
  | "FIXTURE"
  | "LIVE";

export type LabeledVerdict = {
  label: EvidenceOrigin;
  verdict: "PASS" | "FAIL" | "UNKNOWN" | "APPROVE" | "REVISE" | "BLOCK" | "ESCALATE";
  sourceId: string | null;
  summary: string;
  isExternalCertification: boolean;
  isLive: boolean;
};

export function labelBuilderResult(input: {
  verdict: LabeledVerdict["verdict"];
  sourceId?: string | null;
  summary: string;
}): LabeledVerdict {
  return {
    label: "BUILDER",
    verdict: input.verdict,
    sourceId: input.sourceId || null,
    summary: input.summary,
    isExternalCertification: false,
    isLive: false,
  };
}

export function labelDeterministicValidation(input: {
  verdict: "PASS" | "FAIL" | "UNKNOWN";
  sourceId?: string | null;
  summary: string;
}): LabeledVerdict {
  return {
    label: "DETERMINISTIC_VALIDATION",
    verdict: input.verdict,
    sourceId: input.sourceId || null,
    summary: input.summary,
    isExternalCertification: false,
    isLive: true,
  };
}

export function labelOpenAiIndependentReview(input: {
  verdict: LabeledVerdict["verdict"];
  reviewId: string;
  summary: string;
  live: boolean;
}): LabeledVerdict {
  return {
    label: "OPENAI_INDEPENDENT_REVIEW",
    verdict: input.verdict,
    sourceId: input.reviewId,
    summary: input.summary,
    isExternalCertification: input.live,
    isLive: input.live,
  };
}

export function labelFixtureEvidence(input: {
  verdict: LabeledVerdict["verdict"];
  sourceId?: string | null;
  summary: string;
}): LabeledVerdict {
  return {
    label: "FIXTURE",
    verdict: input.verdict,
    sourceId: input.sourceId || null,
    summary: input.summary,
    isExternalCertification: false,
    isLive: false,
  };
}

/**
 * External PASS requires independent evidence when policyRequiresIndependent=true.
 * Fixture and builder self-rating never satisfy that requirement.
 */
export function externalPassRequiresIndependent(input: {
  policyRequiresIndependent: boolean;
  evidence: LabeledVerdict[];
}): { ok: boolean; reason: string; independent: LabeledVerdict | null } {
  if (!input.policyRequiresIndependent) {
    return { ok: true, reason: "policy_does_not_require_independent", independent: null };
  }
  const independent = input.evidence.find(
    (e) =>
      e.label === "OPENAI_INDEPENDENT_REVIEW" &&
      e.isLive &&
      e.isExternalCertification &&
      (e.verdict === "APPROVE" || e.verdict === "PASS"),
  );
  if (!independent) {
    return {
      ok: false,
      reason: "external_pass_requires_independent_live_openai_evidence",
      independent: null,
    };
  }
  return { ok: true, reason: "independent_evidence_present", independent };
}

export function assertNotRepresentedAsLive(v: LabeledVerdict): {
  ok: boolean;
  reason: string;
} {
  if (v.label === "FIXTURE" && v.isLive) {
    return { ok: false, reason: "fixture_must_not_be_live" };
  }
  if (v.label === "BUILDER" && v.isExternalCertification) {
    return { ok: false, reason: "builder_must_not_be_external_certification" };
  }
  return { ok: true, reason: "origin_labels_honest" };
}

export function formatVerdictSourceForUi(v: LabeledVerdict): string {
  const cert = v.isExternalCertification ? "external" : "non-external";
  const live = v.isLive ? "live" : "non-live";
  return `${v.label} · ${v.verdict} · ${live} · ${cert}${v.sourceId ? ` · ${v.sourceId}` : ""}`;
}

export const EXTERNAL_AUDIT_FIXTURES = {
  fixtureAsLiveBlocked: () => {
    const bad: LabeledVerdict = {
      label: "FIXTURE",
      verdict: "PASS",
      sourceId: "fix_pass",
      summary: "fixture pass",
      isExternalCertification: false,
      isLive: true,
    };
    return assertNotRepresentedAsLive(bad);
  },
  selfRatingAsExternalBlocked: () => {
    const bad: LabeledVerdict = {
      label: "BUILDER",
      verdict: "PASS",
      sourceId: "self",
      summary: "I pass",
      isExternalCertification: true,
      isLive: false,
    };
    return assertNotRepresentedAsLive(bad);
  },
  independentRequired: () =>
    externalPassRequiresIndependent({
      policyRequiresIndependent: true,
      evidence: [
        labelBuilderResult({ verdict: "PASS", summary: "builder says pass" }),
        labelFixtureEvidence({ verdict: "PASS", summary: "fixture" }),
      ],
    }),
};
