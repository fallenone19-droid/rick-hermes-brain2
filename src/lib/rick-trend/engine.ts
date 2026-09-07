/**
 * Trend Intelligence engine — reusable across Opportunity/Books/Video/Etsy/Strategy.
 */
import { runResearch } from "@/lib/rick-research/pipeline";
import type { ResearchRun } from "@/lib/rick-research/types";
import { createResearchPlan } from "@/lib/rick-research/planning/plan";
import { buildPeriod } from "./windows";
import type { TrendProfile, TrendTimeWindow, TrendOpportunityFit } from "./types";
import { observationsFromResearchRun, searchResultCountIsNotTrendMetric } from "./observations";
import { buildTrendProfile, formatTrendProfile } from "./profile";
import { saveTrendProfile } from "./persistence";
import { projectTrendProfile } from "./obsidian";

export type RunTrendAnalysisOpts = {
  topic: string;
  window?: TrendTimeWindow;
  mode?: "live" | "fixture" | "mixed";
  maxResults?: number;
  maxPages?: number;
  maxQueries?: number;
  persist?: boolean;
  projectObsidian?: boolean;
  /** Inject research for tests. */
  researchRun?: ResearchRun;
  braveDeps?: Parameters<typeof runResearch>[0]["braveDeps"];
  pageFetchDeps?: Parameters<typeof runResearch>[0]["pageFetchDeps"];
};

export type TrendAnalysisResult = {
  profile: TrendProfile;
  research: ResearchRun;
  text: string;
  searchResultCountNote: string;
  vaultNote?: { relPath: string; content: string };
};

function historicalQueries(topic: string, maxQueries: number): string[] {
  const year = new Date().getUTCFullYear();
  const qs = [
    `${topic} trends ${year}`,
    `${topic} market ${year - 1}`,
    `${topic} ${year - 2} vs ${year - 1}`,
    `${topic} demand growth OR decline`,
    `${topic} competition landscape`,
    `${topic} customer complaints OR pain`,
  ];
  return qs.slice(0, Math.max(1, maxQueries));
}

export async function runTrendAnalysis(
  opts: RunTrendAnalysisOpts,
): Promise<TrendAnalysisResult> {
  const mode = opts.mode ?? "live";
  const window = opts.window ?? "LAST_90_DAYS";
  const maxQueries = Math.min(opts.maxQueries ?? 6, 12); // conservative Brave cost cap
  const period = buildPeriod(window);

  const plan = createResearchPlan({
    goal: `Trend analysis: Is demand/attention for "${opts.topic}" rising, falling, stable, seasonal, or insufficiently evidenced? Window=${window}`,
    purpose: "TREND",
    mode,
    budget: {
      maxQueries,
      maxPages: opts.maxPages ?? 4,
      maxSubquestions: 8,
    },
  });

  const planned = [
    ...historicalQueries(opts.topic, maxQueries),
    ...(plan.plannedQueries?.map((q) => q.query) ?? []),
  ].slice(0, maxQueries);

  const research =
    opts.researchRun ??
    (await runResearch({
      question: planned[0] ?? opts.topic,
      mode,
      maxResults: opts.maxResults ?? 8,
      maxPages: opts.maxPages ?? 4,
      planFirst: false,
      researchPlan: plan,
      plannedQueryStrings: planned.slice(1),
      credibilityPurpose: "TREND",
      persist: opts.persist !== false,
      braveDeps: opts.braveDeps,
      pageFetchDeps: opts.pageFetchDeps,
    }));

  const liveSearchCount = research.evidence.filter(
    (e) => e.metadata?.evidenceKind === "SEARCH_RESULT",
  ).length;
  const countNote = searchResultCountIsNotTrendMetric(liveSearchCount).message;

  const observations = observationsFromResearchRun(research, opts.topic);
  const conflictingEvidenceIds: string[] = [];
  for (const c of research.conflicts ?? []) {
    for (const id of c.evidenceIds ?? []) {
      if (!conflictingEvidenceIds.includes(id)) conflictingEvidenceIds.push(id);
    }
  }

  let profile = buildTrendProfile({
    topicName: opts.topic,
    period,
    observations,
    researchRunIds: [research.id],
    conflictingEvidenceIds,
    mode,
    analysisKind: "TREND",
  });

  profile = {
    ...profile,
    warnings: [...profile.warnings, countNote],
    limitations: [...profile.limitations, countNote],
  };

  if (opts.persist !== false) {
    profile = await saveTrendProfile(profile);
  }

  let vaultNote: TrendAnalysisResult["vaultNote"];
  if (opts.projectObsidian) {
    vaultNote = projectTrendProfile(profile);
  }

  return {
    profile,
    research,
    text: formatTrendProfile(profile),
    searchResultCountNote: countNote,
    vaultNote,
  };
}

export function opportunityTrendFit(profile: TrendProfile): TrendOpportunityFit {
  const demand =
    profile.channels.find((c) =>
      ["MEDIA_ACTIVITY", "TECH_ADOPTION", "SEARCH_INTEREST_PROXY", "MARKETPLACE_ACTIVITY_PROXY"].includes(
        c.family,
      ),
    )?.direction ?? profile.direction;
  const competition =
    profile.channels.find((c) =>
      ["COMPETITOR_ACTIVITY", "PRODUCT_LAUNCH_ACTIVITY"].includes(c.family),
    )?.direction ?? "INSUFFICIENT_EVIDENCE";
  const pain =
    profile.channels.find((c) =>
      ["CUSTOMER_PAIN", "COMMUNITY_DISCUSSION"].includes(c.family),
    )?.direction ?? "INSUFFICIENT_EVIDENCE";
  const pricing =
    profile.channels.find((c) => c.family === "PRICING_ACTIVITY")?.direction ??
    "INSUFFICIENT_EVIDENCE";
  const adoption =
    profile.channels.find((c) => c.family === "TECH_ADOPTION")?.direction ??
    "INSUFFICIENT_EVIDENCE";

  let matrixLabel = "research required";
  let caution = "Trend fit is a signal only — validation still required.";
  if (
    (demand === "RISING" || demand === "EMERGING") &&
    (competition === "INSUFFICIENT_EVIDENCE" || competition === "STABLE" || profile.competitionDensity === "LOW")
  ) {
    matrixLabel = "Demand rising + competition low/unclear → attractive signal";
  } else if (
    (demand === "RISING" || demand === "EMERGING") &&
    (competition === "RISING" || profile.competitionDensity === "HIGH")
  ) {
    matrixLabel = "Demand rising + competition rising → caution";
    caution = "Competition may grow faster than demand. Do not auto-enter.";
  } else if (demand === "FALLING" && profile.competitionDensity === "HIGH") {
    matrixLabel = "Demand falling + competition high → weak";
  } else if (demand === "INSUFFICIENT_EVIDENCE") {
    matrixLabel = "Demand unknown → research required";
  }

  return {
    demandDirection: demand,
    competitionDirection: competition,
    painDirection: pain,
    pricingDirection: pricing,
    adoptionDirection: adoption,
    matrixLabel,
    caution,
    validationRequired: true,
  };
}
