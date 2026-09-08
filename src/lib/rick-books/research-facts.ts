/**
 * Research facts — REAL_WORLD_FACT only; never auto-verified from LLM knowledge.
 */
import type { BookBlueprint } from "./stage2-contracts";
import type { OpenQuestion, ResearchFact } from "./stage3-contracts";
import { baseMeta } from "./continuity";

export function buildResearchFacts(
  bp: BookBlueprint,
  bookId: string,
): ResearchFact[] {
  // Requirements become tracked claims — unverified until Eyes/research passes
  return (bp.researchRequirements || []).map((r) => ({
    ...baseMeta({
      prefix: "bresf",
      bookId,
      blueprintId: bp.id,
      source: "DERIVED",
      confidence: "UNKNOWN",
      status: r.status,
    }),
    claim: r.claimOrTopic,
    evidence: r.preferredSourceType || "pending",
    credibility: "UNKNOWN",
    verification: "UNVERIFIED",
    usedWhere: [],
    highStake:
      r.status === "HIGH_STAKES_REQUIRED" || r.mustVerifyBeforeDraft,
    domain: "REAL_WORLD_FACT",
  }));
}

export function buildOpenQuestions(
  bp: BookBlueprint,
  bookId: string,
): OpenQuestion[] {
  const qs: OpenQuestion[] = [];
  for (const u of bp.unknowns || []) {
    qs.push({
      ...baseMeta({
        prefix: "boq",
        bookId,
        blueprintId: bp.id,
        source: bp.source,
      }),
      question: u,
      questionStatus: "OPEN",
      whyMatters: "Listed as blueprint unknown",
    });
  }
  for (const r of bp.researchRequirements || []) {
    if (r.status === "HIGH_STAKES_REQUIRED" || r.mustVerifyBeforeDraft) {
      qs.push({
        ...baseMeta({
          prefix: "boq",
          bookId,
          blueprintId: bp.id,
          source: bp.source,
        }),
        question: `Verify research: ${r.claimOrTopic}`,
        questionStatus: "NEEDS_RESEARCH",
        whyMatters: r.whyNeeded,
      });
    }
  }
  return qs;
}

/** LLM general knowledge is never a verified ResearchFact */
export function acceptResearchFact(
  fact: ResearchFact,
  verification: ResearchFact["verification"],
): ResearchFact {
  if (verification === "VERIFIED" || verification === "EYES_PASSED") {
    return {
      ...fact,
      verification,
      credibility: verification === "VERIFIED" ? "HIGH" : "MEDIUM",
      confidence: verification === "VERIFIED" ? "HIGH" : "MEDIUM",
      source: "RESEARCH",
    };
  }
  return { ...fact, verification: "UNVERIFIED", credibility: "UNKNOWN" };
}
