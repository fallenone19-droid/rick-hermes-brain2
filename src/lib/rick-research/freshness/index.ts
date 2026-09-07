/**
 * Stage 11 — freshness / historical reuse public API.
 */
export {
  DEFAULT_FRESHNESS_POLICIES,
  getFreshnessPolicy,
  msToDays,
  DAY,
  MONTH,
} from "@/lib/rick-research/freshness/policy";
export {
  assessEvidenceFreshness,
  looksTimelessFact,
  type AssessFreshnessOpts,
} from "@/lib/rick-research/freshness/assess";
export { inferResearchPurposeForFreshness } from "@/lib/rick-research/freshness/purpose";
export {
  decideHistoricalReuse,
  type DecideReuseOpts,
} from "@/lib/rick-research/freshness/reuse";
export {
  findHistoricalEvidenceCandidates,
  historicalResearchFinder,
  heuristicRelevance,
  rankReuseCandidates,
  type HistoricalReuseRequest,
  type HistoricalResearchFinder,
} from "@/lib/rick-research/freshness/finder";
export {
  contentHashFromText,
  evidenceContentHash,
  compareHistoricalContent,
  buildReusedEvidenceReference,
  createRefreshedEvidence,
  type CompareContentOpts,
} from "@/lib/rick-research/freshness/refresh";
export {
  detectCurrentnessPhrases,
  validateCurrentnessLanguage,
  dateQualifyHistoricalClaim,
  formatRefreshFailureMessage,
  type CurrentnessValidation,
} from "@/lib/rick-research/freshness/currentness";
export {
  formatFreshnessAssessment,
  formatReuseDecision,
  formatHistoricalCandidate,
  formatReusedEvidenceDisclosure,
  formatRunEvidenceComposition,
} from "@/lib/rick-research/freshness/format";

import type { ResearchRun, ResearchPurpose } from "@/lib/rick-research/types";
import { assessEvidenceFreshness } from "@/lib/rick-research/freshness/assess";
import { decideHistoricalReuse } from "@/lib/rick-research/freshness/reuse";
import {
  findHistoricalEvidenceCandidates,
  type HistoricalReuseRequest,
} from "@/lib/rick-research/freshness/finder";
import {
  buildReusedEvidenceReference,
} from "@/lib/rick-research/freshness/refresh";
import { inferResearchPurposeForFreshness } from "@/lib/rick-research/freshness/purpose";
import { formatRefreshFailureMessage } from "@/lib/rick-research/freshness/currentness";
import { nowIso } from "@/lib/rick-research/ids";

/**
 * Attach Stage 11 freshness assessments for every evidence item on a run
 * (does not mutate evidence objects).
 */
export function attachFreshnessAssessments(
  run: ResearchRun,
  opts?: { purpose?: ResearchPurpose; currentDate?: string; query?: string },
): ResearchRun {
  const purpose =
    opts?.purpose ??
    inferResearchPurposeForFreshness(opts?.query ?? run.question);
  const freshnessAssessments = (run.evidence ?? []).map((e) =>
    assessEvidenceFreshness(e, {
      purpose,
      query: opts?.query ?? run.question,
      currentDate: opts?.currentDate,
    }),
  );
  return {
    ...run,
    freshnessAssessments,
    updatedAt: nowIso(),
  };
}

/**
 * Evaluate historical candidates for a new query and optionally build
 * reuse refs for REUSE / REUSE_WITH_WARNING (never silent current claim).
 */
export async function evaluateHistoricalReuseForQuery(
  request: HistoricalReuseRequest,
): Promise<{
  purpose: ResearchPurpose;
  candidates: Awaited<ReturnType<typeof findHistoricalEvidenceCandidates>>;
  refreshRequired: boolean;
  reusable: Awaited<ReturnType<typeof findHistoricalEvidenceCandidates>>;
  refreshFailureMessage?: string;
}> {
  const purpose =
    request.purpose ?? inferResearchPurposeForFreshness(request.query);
  const candidates = await findHistoricalEvidenceCandidates({
    ...request,
    purpose,
  });
  const refreshRequired = candidates.some(
    (c) => c.reuseDecision.decision === "REFRESH_REQUIRED",
  );
  const reusable = candidates.filter(
    (c) =>
      c.reuseDecision.decision === "REUSE" ||
      c.reuseDecision.decision === "REUSE_WITH_WARNING",
  );

  let refreshFailureMessage: string | undefined;
  if (refreshRequired && request.liveRefreshAvailable === false) {
    const stale = candidates.find(
      (c) => c.reuseDecision.decision === "REFRESH_REQUIRED",
    );
    refreshFailureMessage = formatRefreshFailureMessage({
      historicalValue: stale?.evidence.excerpt,
      retrievedAt: stale?.evidence.retrievedAt ?? "unknown",
      purpose,
    });
  }

  return {
    purpose,
    candidates,
    refreshRequired,
    reusable,
    refreshFailureMessage,
  };
}

/**
 * Apply deliberate reuse into a NEW run (references only; source run unchanged).
 */
export function applyHistoricalReuseToRun(
  newRun: ResearchRun,
  candidates: Awaited<ReturnType<typeof findHistoricalEvidenceCandidates>>,
): ResearchRun {
  const decisions = candidates.map((c) => c.reuseDecision);
  const freshnessAssessments = [
    ...(newRun.freshnessAssessments ?? []),
    ...candidates.map((c) => c.freshness),
  ];
  const refs = candidates
    .filter(
      (c) =>
        c.reuseDecision.decision === "REUSE" ||
        c.reuseDecision.decision === "REUSE_WITH_WARNING",
    )
    .map((c) =>
      buildReusedEvidenceReference({
        sourceRunId: c.sourceRunId,
        evidence: c.evidence,
        decision: c.reuseDecision,
        freshness: c.freshness,
      }),
    );

  const warnings = [...(newRun.warnings ?? [])];
  if (refs.length) {
    warnings.push(
      `Historical evidence reused: ${refs.length} items (not newly fetched)`,
    );
  }
  if (candidates.some((c) => c.reuseDecision.decision === "REFRESH_REQUIRED")) {
    warnings.push(
      "REFRESH_REQUIRED for some historical candidates — do not phrase as current without fresh evidence",
    );
  }

  return {
    ...newRun,
    freshnessAssessments,
    historicalReuseDecisions: decisions,
    reusedEvidenceRefs: refs,
    warnings,
    updatedAt: nowIso(),
  };
}

// Re-export decide + assess for convenience in apply path
void decideHistoricalReuse;
void assessEvidenceFreshness;
