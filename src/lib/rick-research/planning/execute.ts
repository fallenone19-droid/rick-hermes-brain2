/**
 * Stage 8 — bounded plan executor using Stages 2–7.
 * No autonomous open-ended research loop.
 */
import type {
  EvidenceCoverageKind,
  ResearchClaim,
  ResearchEvidence,
  ResearchPlan,
  ResearchRun,
  ResearchSynthesis,
  SubquestionCoverage,
} from "@/lib/rick-research/types";
import { RESEARCH_RUN_SCHEMA_VERSION } from "@/lib/rick-research/types";
import { createResearchPlan } from "@/lib/rick-research/planning/plan";
import {
  orderSubquestions,
  validateResearchPlan,
} from "@/lib/rick-research/planning/validate";
import { synthesizeFromClaims } from "@/lib/rick-research/synthesis";
import {
  runResearch,
  type ResearchRunOpts,
} from "@/lib/rick-research/pipeline";
import { saveResearchRun } from "@/lib/rick-research/research-history";

export type ResearchPlanExecutor = {
  execute(plan: ResearchPlan, opts?: Partial<ResearchRunOpts>): Promise<ResearchRun>;
};

function coverageForSubquestion(
  subqId: string,
  question: string,
  claims: ResearchClaim[],
  evidence: ResearchEvidence[],
): SubquestionCoverage {
  const tokens = question
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 4)
    .slice(0, 8);
  const matchedClaims = claims.filter((c) => {
    const t = c.text.toLowerCase();
    return tokens.some((tok) => t.includes(tok));
  });
  const evidenceIds = [
    ...new Set(matchedClaims.flatMap((c) => c.evidenceIds)),
  ];
  const evs = evidenceIds
    .map((id) => evidence.find((e) => e.id === id))
    .filter(Boolean) as ResearchEvidence[];

  let coverage: EvidenceCoverageKind = "NONE";
  if (evs.length === 0 && matchedClaims.length === 0) {
    coverage = "NONE";
  } else if (
    evs.length &&
    evs.every((e) => e.metadata?.evidenceKind === "SEARCH_RESULT")
  ) {
    coverage = "SEARCH_ONLY";
  } else if (evs.some((e) => e.metadata?.evidenceKind === "PAGE_CONTENT")) {
    const hosts = new Set(
      evs.map((e) => {
        try {
          return e.url ? new URL(e.url).hostname : e.sourceName;
        } catch {
          return e.sourceName;
        }
      }),
    );
    coverage = hosts.size >= 2 ? "MULTI_SOURCE" : "PAGE_VERIFIED";
  } else if (matchedClaims.length) {
    coverage = "SEARCH_ONLY";
  }

  return {
    subquestionId: subqId,
    coverage,
    claimIds: matchedClaims.map((c) => c.id),
    evidenceIds,
    notes:
      coverage === "NONE"
        ? ["No matched evidence yet for this subquestion"]
        : undefined,
  };
}

/**
 * Execute a validated plan via existing runResearch, then attach
 * per-subquestion coverage and optional Stage 7 syntheses.
 */
export async function executeResearchPlan(
  plan: ResearchPlan,
  opts: Partial<ResearchRunOpts> & { question?: string } = {},
): Promise<ResearchRun> {
  const validation = validateResearchPlan(plan);
  if (!validation.ok && validation.errors.some((e) => /circular/i.test(e))) {
    throw new Error(validation.errors.join("; "));
  }

  // Freeze original plan (immutability): shallow copy stored on run
  const frozenPlan: ResearchPlan = {
    ...plan,
    subquestions: plan.subquestions.map((s) => ({ ...s })),
    plannedQueries: plan.plannedQueries.map((q) => ({ ...q })),
    warnings: [...plan.warnings],
  };

  const ordered = orderSubquestions(frozenPlan.subquestions);
  const queryBudget = frozenPlan.budget.maxQueries ?? 24;
  const pageBudget = frozenPlan.budget.maxPages ?? 24;
  const queries = frozenPlan.plannedQueries
    .filter((q) =>
      ordered.some((s) => s.id === q.subquestionId && s.status !== "BLOCKED"),
    )
    .slice(0, queryBudget);

  // Bounded: run primary research once with the goal (Stages 2–7 pipeline).
  // Planned queries are recorded on the run; full multi-query fan-out is budget-gated.
  const primaryQuery =
    queries[0]?.query ?? opts.question ?? frozenPlan.normalizedGoal;

  const credibilityPurpose =
    frozenPlan.purpose === "HISTORICAL" ? "GENERAL" : frozenPlan.purpose;

  const run = await runResearch({
    question: frozenPlan.goal,
    lane: opts.lane,
    mode: opts.mode ?? "fixture",
    manualNotes: opts.manualNotes,
    queueId: opts.queueId,
    maxResults: opts.maxResults,
    maxPages: Math.min(opts.maxPages ?? pageBudget, pageBudget),
    fetchPages: opts.fetchPages,
    credibilityPurpose,
    braveDeps: opts.braveDeps,
    pageFetchDeps: opts.pageFetchDeps,
    researchPlan: frozenPlan,
    plannedQueryStrings: [
      primaryQuery,
      ...queries.slice(1, 5).map((q) => q.query),
    ],
  });

  const claims = run.extractedClaims ?? [];
  const coverage: SubquestionCoverage[] = ordered.map((s) => {
    if (s.status === "BLOCKED") {
      return {
        subquestionId: s.id,
        coverage: "NONE",
        claimIds: [],
        evidenceIds: [],
        notes: ["Subquestion blocked — capability unavailable"],
      };
    }
    return coverageForSubquestion(s.id, s.question, claims, run.evidence);
  });

  // Stage 7 synthesis per subquestion where claims matched
  const perSqSyntheses: ResearchSynthesis[] = [];
  for (const c of coverage) {
    if (!c.claimIds.length) continue;
    const sqClaims = claims.filter((cl) => c.claimIds.includes(cl.id));
    if (sqClaims.length < 1) continue;
    const syn = synthesizeFromClaims(sqClaims, {
      runId: run.id,
      query: frozenPlan.subquestions.find((s) => s.id === c.subquestionId)
        ?.question,
      purpose: credibilityPurpose,
      mode: run.mode,
      evidence: run.evidence,
      sourceCredibility: run.sourceCredibilityAssessments,
      evidenceQuality: run.evidenceQualityAssessments,
    });
    perSqSyntheses.push(syn);
    c.synthesisId = syn.id;
  }

  // Top-level summary stays descriptive — not opportunity ranking
  const summaryBits = coverage.map((c) => {
    const sq = frozenPlan.subquestions.find((s) => s.id === c.subquestionId);
    return `${sq?.purpose ?? "GENERAL"}: coverage=${c.coverage}`;
  });
  const topLevelNote = `Subquestion coverage (not opportunity ranking): ${summaryBits.join("; ")}`;

  const enriched: ResearchRun = {
    ...run,
    version: run.version ?? RESEARCH_RUN_SCHEMA_VERSION,
    researchPlan: frozenPlan,
    subquestionCoverage: coverage,
    syntheses: [...(run.syntheses ?? []), ...perSqSyntheses],
    queries: [
      ...new Set([...(run.queries ?? []), ...queries.map((q) => q.query)]),
    ].slice(0, queryBudget),
    warnings: [...run.warnings, topLevelNote, ...validation.errors.map((e) => `PLAN: ${e}`)],
    unknowns: [
      ...run.unknowns,
      ...frozenPlan.criticalUnknowns,
    ],
  };

  if (opts.persist === false) return enriched;
  try {
    return await saveResearchRun(enriched);
  } catch {
    return enriched;
  }
}

/** Plan then execute helper. */
export async function planAndExecuteResearch(
  goal: string,
  opts: Partial<ResearchRunOpts> & {
    budget?: ResearchPlan["budget"];
    purpose?: ResearchPlan["purpose"];
  } = {},
): Promise<ResearchRun> {
  const plan = createResearchPlan({
    goal,
    purpose: opts.purpose,
    mode: opts.mode ?? "fixture",
    budget: opts.budget,
  });
  return executeResearchPlan(plan, opts);
}

export const researchPlanExecutor: ResearchPlanExecutor = {
  execute: (plan, opts) => executeResearchPlan(plan, opts),
};
