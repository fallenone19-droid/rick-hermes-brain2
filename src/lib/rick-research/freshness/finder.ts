/**
 * Stage 11 — find historical evidence candidates from Stage 9 store.
 * Does NOT merge runs or resolve conflicts.
 */
import type {
  EvidenceScore,
  HistoricalEvidenceCandidate,
  ResearchEvidence,
  ResearchPurpose,
  ResearchRun,
  ResearchRunSummary,
} from "@/lib/rick-research/types";
import { listResearchRuns, getResearchRun } from "@/lib/rick-research/research-history";
import { assessEvidenceFreshness } from "@/lib/rick-research/freshness/assess";
import { decideHistoricalReuse } from "@/lib/rick-research/freshness/reuse";
import { inferResearchPurposeForFreshness } from "@/lib/rick-research/freshness/purpose";

export type HistoricalReuseRequest = {
  query: string;
  purpose?: ResearchPurpose;
  currentDate?: string;
  /** Exclude this run id (usually the new run). */
  excludeRunId?: string;
  limit?: number;
  researchStoreRoot?: string;
  liveRefreshAvailable?: boolean;
};

function h(value: number, explanation: string): EvidenceScore {
  const v = Math.max(0, Math.min(1, Math.round(value * 100) / 100));
  return { value: v, basis: "HEURISTIC", explanation };
}

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 3);
}

/** Deterministic text overlap relevance (HEURISTIC). */
export function heuristicRelevance(
  query: string,
  run: ResearchRun,
  evidence: ResearchEvidence,
): EvidenceScore {
  const qTokens = new Set(tokenize(query));
  if (!qTokens.size) return h(0.2, "Empty query tokens");
  const hay = [
    run.question,
    run.originalRequest ?? "",
    run.researchPlan?.normalizedGoal ?? "",
    run.researchPlan?.goal ?? "",
    evidence.query,
    evidence.title ?? "",
    evidence.excerpt ?? "",
    evidence.sourceName,
  ]
    .join(" ")
    .toLowerCase();
  let hit = 0;
  for (const t of qTokens) {
    if (hay.includes(t)) hit++;
  }
  const ratio = hit / qTokens.size;
  return h(ratio, `Token overlap ${hit}/${qTokens.size} (HEURISTIC)`);
}

export type HistoricalResearchFinder = {
  findCandidateEvidence(
    request: HistoricalReuseRequest,
  ): Promise<HistoricalEvidenceCandidate[]>;
};

/**
 * Rank candidates for reuse selection — NOT truth probability.
 * Considers relevance, freshness, credibility/quality bands when present.
 */
export function rankReuseCandidates(
  candidates: HistoricalEvidenceCandidate[],
): HistoricalEvidenceCandidate[] {
  const freshnessRank: Record<string, number> = {
    FRESH: 4,
    TIMELESS: 4,
    AGING: 2,
    STALE: 0,
    UNKNOWN: 1,
  };
  return [...candidates].sort((a, b) => {
    const score =
      (b.relevance.value - a.relevance.value) * 3 +
      ((freshnessRank[b.freshness.freshnessClass] ?? 0) -
        (freshnessRank[a.freshness.freshnessClass] ?? 0)) *
        0.5;
    return score > 0 ? 1 : score < 0 ? -1 : b.evidence.retrievedAt.localeCompare(a.evidence.retrievedAt);
  });
}

export async function findHistoricalEvidenceCandidates(
  request: HistoricalReuseRequest,
): Promise<HistoricalEvidenceCandidate[]> {
  const purpose =
    request.purpose ?? inferResearchPurposeForFreshness(request.query);
  const limit = request.limit ?? 20;
  const summaries: ResearchRunSummary[] = await listResearchRuns(
    { text: request.query.split(/\s+/).slice(0, 3).join(" "), limit: 40 },
    request.researchStoreRoot,
  );

  // Also list recent if text filter too narrow
  const recent =
    summaries.length >= 3
      ? summaries
      : await listResearchRuns({ limit: 40 }, request.researchStoreRoot);

  const seen = new Set<string>();
  const merged = [...summaries, ...recent];
  const out: HistoricalEvidenceCandidate[] = [];

  for (const s of merged) {
    if (request.excludeRunId && s.id === request.excludeRunId) continue;
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const run = await getResearchRun(s.id, request.researchStoreRoot);
    if (!run || run.status === "running" || run.status === "planned") continue;

    for (const evidence of run.evidence ?? []) {
      const relevance = heuristicRelevance(request.query, run, evidence);
      if (relevance.value < 0.25) continue;
      const freshness = assessEvidenceFreshness(evidence, {
        purpose,
        query: request.query,
        currentDate: request.currentDate,
      });
      const reuseDecision = decideHistoricalReuse(evidence, {
        purpose,
        query: request.query,
        currentDate: request.currentDate,
        sourceRunId: run.id,
        freshness,
        liveRefreshAvailable: request.liveRefreshAvailable,
      });
      reuseDecision.relevance = relevance;
      out.push({
        sourceRunId: run.id,
        evidenceId: evidence.id,
        evidence,
        relevance,
        freshness,
        reuseDecision,
      });
    }
  }

  return rankReuseCandidates(out).slice(0, limit);
}

export const historicalResearchFinder: HistoricalResearchFinder = {
  findCandidateEvidence: findHistoricalEvidenceCandidates,
};
