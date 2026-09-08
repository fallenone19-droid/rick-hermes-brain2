import type { BookAudienceProfile, EvidenceClass } from "./contracts";
import { newBookId, nowIso } from "./ids";
import { makeProvenance } from "./scoring";

export function buildAudienceProfile(opts: {
  primary: string;
  need: string;
  whyChoose: string;
  payoff: string;
  disappoints?: string;
  secondary?: string;
  ageRange?: string;
  objections?: string[];
  evidenceClass?: EvidenceClass;
}): BookAudienceProfile {
  const now = nowIso();
  return {
    id: newBookId("baud"),
    createdAt: now,
    updatedAt: now,
    primaryAudience: opts.primary,
    secondaryAudience: opts.secondary,
    ageRange: opts.ageRange,
    readerNeed: opts.need,
    whyChoose: opts.whyChoose,
    whatDisappoints: opts.disappoints || "Generic execution / weak payoff",
    expectedPayoff: opts.payoff,
    objections: opts.objections || ["Already seen this premise", "Weak ending"],
    evidence: [
      makeProvenance(
        "audience",
        opts.evidenceClass || "HEURISTIC",
        "Audience inferred from concept + market notes",
      ),
    ],
    confidence: "MEDIUM",
    unknowns: [],
    assumptions: ["Community sentiment ≠ sales data"],
    status: "ACTIVE",
  };
}
