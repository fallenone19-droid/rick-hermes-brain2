/**
 * Research ↔ Opportunity bridge (Eyes Integration Stage 1).
 * Thin links only — never duplicate ResearchRun into opportunity store.
 * Ranking path enforces Stage 13 verification gate (not decorative).
 */
import type { ResearchRun, ResearchReadinessStatus } from "@/lib/rick-research/types";
import {
  attachVerification,
  verifyResearchRun,
} from "@/lib/rick-research/verification-gate";
import { getResearchRun, saveResearchRun } from "@/lib/rick-research/research-history";
import type {
  OpportunityProject,
  OpportunityResearchLink,
  OpportunityRankingBand,
  OpportunityResearchStatus,
  OppCandidate,
  CandidateOpportunityAssessment,
  OpportunityUserConstraints,
} from "@/lib/rick-opportunity/types";
import {
  assessCandidateFromResearch,
  mayEvidenceBackedRank,
  researchStatusFromGate,
} from "@/lib/rick-opportunity/assessment";

export function linkResearchRun(opts: {
  project: OpportunityProject;
  researchRunId: string;
  candidateId?: string;
  verificationStatus?: ResearchReadinessStatus | string;
}): OpportunityProject {
  const linkedAt = new Date().toISOString();
  const existing = opts.project.researchLinks ?? [];
  const priorForCandidate = existing.filter(
    (l) => l.candidateId === opts.candidateId && l.researchRunId !== opts.researchRunId,
  );
  const link: OpportunityResearchLink = {
    opportunityId: opts.project.id,
    candidateId: opts.candidateId,
    researchRunId: opts.researchRunId,
    verificationStatus: opts.verificationStatus,
    linkedAt,
    historicalResearchRunIds: priorForCandidate.map((l) => l.researchRunId),
  };
  // Keep prior links as history; newest first for same candidate
  const others = existing.filter(
    (l) => !(l.candidateId === opts.candidateId && l.researchRunId === opts.researchRunId),
  );
  return {
    ...opts.project,
    researchLinks: [link, ...others],
    updatedAt: linkedAt,
  };
}

export function rankingBandForStatus(
  researchStatus: OpportunityResearchStatus | undefined,
  verificationStatus?: string,
): OpportunityRankingBand {
  if (
    researchStatus === "RESEARCH_READY" ||
    researchStatus === "VALIDATION_REQUIRED" ||
    researchStatus === "VALIDATING" ||
    researchStatus === "VALIDATED"
  ) {
    return verificationStatus === "READY_WITH_WARNINGS"
      ? "RESEARCH_WITH_WARNINGS"
      : "RESEARCH_READY";
  }
  if (researchStatus === "RESEARCHED_WITH_GAPS" || researchStatus === "RESEARCHING") {
    return "NEEDS_MORE_RESEARCH";
  }
  return "IDEA_ONLY";
}

const BAND_ORDER: Record<OpportunityRankingBand, number> = {
  RESEARCH_READY: 0,
  RESEARCH_WITH_WARNINGS: 1,
  NEEDS_MORE_RESEARCH: 2,
  IDEA_ONLY: 3,
};

/**
 * Sort policy: research readiness → evidence quality → attractiveness.
 * IDEA_ONLY heuristic scores must not beat research-ready candidates.
 */
export function compareForResearchAwareRank(
  a: {
    band: OpportunityRankingBand;
    attractiveness?: number;
    heuristicLts?: number;
  },
  b: {
    band: OpportunityRankingBand;
    attractiveness?: number;
    heuristicLts?: number;
  },
): number {
  const bandDiff = BAND_ORDER[a.band] - BAND_ORDER[b.band];
  if (bandDiff !== 0) return bandDiff;
  const attrA = a.attractiveness ?? -1;
  const attrB = b.attractiveness ?? -1;
  if (attrA !== attrB) return attrB - attrA;
  // Heuristic LTS only within same band — and never for cross-band promotion
  return (b.heuristicLts ?? 0) - (a.heuristicLts ?? 0);
}

/**
 * Attach ResearchRun to a candidate, verify (Stage 13), assess dimensions.
 * Fixture evidence cannot satisfy live opportunity research requirements
 * (enforced inside Eyes verification + assessment).
 */
export async function attachAndAssessResearch(opts: {
  project: OpportunityProject;
  candidateId: string;
  researchRunId: string;
  constraints?: OpportunityUserConstraints;
  /** Persist verification onto the run if missing. */
  persistVerification?: boolean;
}): Promise<{
  project: OpportunityProject;
  assessment: CandidateOpportunityAssessment;
  run: ResearchRun;
}> {
  const candidate = opts.project.candidates?.find((c) => c.id === opts.candidateId);
  if (!candidate) {
    throw new Error(`Candidate not found: ${opts.candidateId}`);
  }

  let run = await getResearchRun(opts.researchRunId);
  if (!run) throw new Error(`ResearchRun not found: ${opts.researchRunId}`);

  // Ensure Stage 13 gate present / fresh
  if (!run.verification || opts.persistVerification) {
    run = attachVerification(run, { force: true });
    if (opts.persistVerification !== false) {
      await saveResearchRun(run);
    }
  }

  // Live opportunity path: reject fixture-only runs as market evidence
  if (run.mode === "live") {
    const onlyFixture =
      (run.evidence ?? []).length > 0 &&
      (run.evidence ?? []).every((e) => e.dataKind === "FIXTURE");
    if (onlyFixture) {
      // Force gaps — fixture cannot elevate live ranking
      run = {
        ...run,
        verification: {
          ...(run.verification ?? verifyResearchRun(run)),
          status: "NEEDS_MORE_RESEARCH",
          mandatoryWarnings: [
            ...(run.verification?.mandatoryWarnings ?? []),
            "FIXTURE evidence cannot satisfy live opportunity market requirements",
          ],
          blockingIssues: [
            ...(run.verification?.blockingIssues ?? []),
            {
              id: "vissue_fixture_opp",
              type: "FIXTURE_CONTAMINATION",
              severity: "BLOCKING",
              message:
                "Live opportunity evaluation cannot use fixture-only evidence as market validation",
            },
          ],
          warnings: [
            ...(run.verification?.warnings ?? []),
            "Fixture contamination blocked evidence-backed opportunity ranking",
          ],
        },
      };
    }
  }

  const assessment = assessCandidateFromResearch({
    candidate,
    run,
    opportunityId: opts.project.id,
    constraints: opts.constraints ?? opts.project.userConstraints,
  });

  let project = linkResearchRun({
    project: opts.project,
    researchRunId: run.id,
    candidateId: candidate.id,
    verificationStatus: assessment.verificationStatus,
  });

  project = {
    ...project,
    assessmentsByCandidate: {
      ...(project.assessmentsByCandidate ?? {}),
      [candidate.id]: assessment,
    },
    researchStatus: assessment.researchStatus,
    userConstraints: opts.constraints ?? project.userConstraints,
    updatedAt: new Date().toISOString(),
  };

  return { project, assessment, run };
}

/**
 * Rebuild ranked list using research-aware sort policy.
 * Heuristic-only candidates stay in IDEA_ONLY band.
 */
export function rebuildResearchAwareRanking(
  project: OpportunityProject,
): OpportunityProject {
  if (!project.candidates?.length) return project;

  const ranked = project.candidates
    .map((c: OppCandidate) => {
      const assessment = project.assessmentsByCandidate?.[c.id];
      const scores = project.scoresByCandidate?.[c.id];
      const verificationStatus = assessment?.verificationStatus;
      const researchStatus =
        assessment?.researchStatus ??
        researchStatusFromGate(verificationStatus, !!assessment);
      const band = rankingBandForStatus(researchStatus, verificationStatus);
      const gate = mayEvidenceBackedRank(verificationStatus);

      // Evidence-backed LTS only when gate allows; otherwise heuristic stays labeled
      let longTermScore = scores?.longTermScore ?? 0;
      let scoreBasis = scores?.basis ?? ("HEURISTIC" as const);
      if (gate.allowed && assessment?.attractiveness) {
        longTermScore = Number(
          (assessment.attractiveness.value * 2).toFixed(1),
        ); // map 1–5 → ~2–10 display scale with basis label
        scoreBasis = "RESEARCH_EVIDENCE";
      }

      return {
        candidateId: c.id,
        rank: 0,
        longTermScore,
        oneLiner: `${c.title} · ${c.thesis}`,
        researchStatus,
        rankingBand: band,
        scoreBasis,
        _attractiveness: assessment?.attractiveness?.value,
        _heuristicLts: scores?.basis === "HEURISTIC" ? scores.longTermScore : 0,
        _band: band,
      };
    })
    .sort((a, b) =>
      compareForResearchAwareRank(
        {
          band: a._band,
          attractiveness: a._attractiveness,
          heuristicLts: a._heuristicLts,
        },
        {
          band: b._band,
          attractiveness: b._attractiveness,
          heuristicLts: b._heuristicLts,
        },
      ),
    )
    .map((r, i) => ({
      candidateId: r.candidateId,
      rank: i + 1,
      longTermScore: r.longTermScore,
      oneLiner: r.oneLiner,
      researchStatus: r.researchStatus,
      rankingBand: r.rankingBand,
      scoreBasis: r.scoreBasis,
    }));

  return {
    ...project,
    ranked,
    stage: project.stage === "score" ? "rank" : project.stage,
    updatedAt: new Date().toISOString(),
  };
}

export { mayEvidenceBackedRank, researchStatusFromGate };
