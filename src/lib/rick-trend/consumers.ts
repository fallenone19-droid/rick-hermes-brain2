/**
 * Lane consumers for Trend Intelligence Stage 1.
 */
import { runTrendAnalysis, opportunityTrendFit, type TrendAnalysisResult } from "./engine";
import type { TrendProfile } from "./types";
import { formatTrendProfile } from "./profile";

export async function analyzeBookGenreTrends(opts: {
  genreQuestion: string;
  mode?: "live" | "fixture" | "mixed";
  braveDeps?: TrendAnalysisResult extends never ? never : Parameters<typeof runTrendAnalysis>[0]["braveDeps"];
  pageFetchDeps?: Parameters<typeof runTrendAnalysis>[0]["pageFetchDeps"];
  persist?: boolean;
}): Promise<TrendAnalysisResult & { disclaimer: string }> {
  const result = await runTrendAnalysis({
    topic: opts.genreQuestion,
    mode: opts.mode ?? "live",
    window: "LAST_12_MONTHS",
    braveDeps: opts.braveDeps,
    pageFetchDeps: opts.pageFetchDeps,
    persist: opts.persist,
    maxQueries: 5,
  });
  return {
    ...result,
    disclaimer:
      "Book trends use general-web evidence only. BookScan / retailer sales ranks are UNKNOWN without native data.",
    text: [
      result.text,
      "",
      "Books consumer: genre/subgenre attention via coverage, releases, reader discussion — not BookScan.",
      "BookScan / native sales data: UNAVAILABLE",
    ].join("\n"),
  };
}

export async function analyzeVideoTopicTrends(opts: {
  topicQuestion: string;
  mode?: "live" | "fixture" | "mixed";
  braveDeps?: Parameters<typeof runTrendAnalysis>[0]["braveDeps"];
  pageFetchDeps?: Parameters<typeof runTrendAnalysis>[0]["pageFetchDeps"];
  persist?: boolean;
}): Promise<TrendAnalysisResult & { disclaimer: string }> {
  const result = await runTrendAnalysis({
    topic: opts.topicQuestion,
    mode: opts.mode ?? "live",
    window: "LAST_90_DAYS",
    braveDeps: opts.braveDeps,
    pageFetchDeps: opts.pageFetchDeps,
    persist: opts.persist,
    maxQueries: 5,
  });
  return {
    ...result,
    disclaimer: "YouTube native analytics = unavailable until integrated later.",
    text: [
      result.text,
      "",
      "Video consumer: format/topic/creator activity via general web.",
      "YouTube native analytics: UNAVAILABLE",
    ].join("\n"),
  };
}

export async function analyzeEtsyThemeTrends(opts: {
  themeQuestion: string;
  mode?: "live" | "fixture" | "mixed";
  braveDeps?: Parameters<typeof runTrendAnalysis>[0]["braveDeps"];
  pageFetchDeps?: Parameters<typeof runTrendAnalysis>[0]["pageFetchDeps"];
  persist?: boolean;
}): Promise<TrendAnalysisResult & { disclaimer: string }> {
  const result = await runTrendAnalysis({
    topic: opts.themeQuestion,
    mode: opts.mode ?? "live",
    window: "LAST_12_MONTHS",
    braveDeps: opts.braveDeps,
    pageFetchDeps: opts.pageFetchDeps,
    persist: opts.persist,
    maxQueries: 5,
  });
  return {
    ...result,
    disclaimer: "Etsy-native sales/search metrics = UNKNOWN.",
    text: [
      result.text,
      "",
      "Etsy consumer: digital-product themes via public web / seller discussion only.",
      "Etsy-native sales/search metrics: UNKNOWN",
    ].join("\n"),
  };
}

export async function analyzeSoftwareMarketTrends(opts: {
  topicQuestion: string;
  mode?: "live" | "fixture" | "mixed";
  braveDeps?: Parameters<typeof runTrendAnalysis>[0]["braveDeps"];
  pageFetchDeps?: Parameters<typeof runTrendAnalysis>[0]["pageFetchDeps"];
  persist?: boolean;
}): Promise<TrendAnalysisResult> {
  const result = await runTrendAnalysis({
    topic: opts.topicQuestion,
    mode: opts.mode ?? "live",
    window: "LAST_12_MONTHS",
    braveDeps: opts.braveDeps,
    pageFetchDeps: opts.pageFetchDeps,
    persist: opts.persist,
    maxQueries: 6,
  });
  return {
    ...result,
    text: [
      result.text,
      "",
      "Software consumer: pain, competitors, pricing, funding/activity, adoption signals.",
    ].join("\n"),
  };
}

export function formatBusinessStrategyTrendBrief(profile: TrendProfile): string {
  const fit = opportunityTrendFit(profile);
  return [
    "## Business strategy — trend brief",
    `Snapshot vs trend: ${profile.analysisKind}`,
    formatTrendProfile(profile),
    "",
    "Opportunity fit matrix:",
    `- Demand: ${fit.demandDirection}`,
    `- Competition: ${fit.competitionDirection}`,
    `- Pain: ${fit.painDirection}`,
    `- Pricing: ${fit.pricingDirection}`,
    `- Adoption: ${fit.adoptionDirection}`,
    `- Matrix: ${fit.matrixLabel}`,
    `- Caution: ${fit.caution}`,
    "",
    "Validation required: YES (STRONG TREND ≠ VALIDATED BUSINESS)",
    "Investigate now vs wait: use readiness + confidence; do not auto-execute.",
  ].join("\n");
}

export async function analyzeOpportunityTrends(opts: {
  candidates: Array<{ id: string; title: string }>;
  mode?: "live" | "fixture" | "mixed";
  /** Test injection: prebuilt profiles by candidate id */
  profiles?: Record<string, TrendProfile>;
  braveDeps?: Parameters<typeof runTrendAnalysis>[0]["braveDeps"];
  persist?: boolean;
}): Promise<
  Array<{
    candidateId: string;
    title: string;
    profile: TrendProfile;
    fit: ReturnType<typeof opportunityTrendFit>;
    text: string;
  }>
> {
  const out = [];
  for (const c of opts.candidates.slice(0, 5)) {
    let profile = opts.profiles?.[c.id];
    if (!profile) {
      const r = await runTrendAnalysis({
        topic: c.title,
        mode: opts.mode ?? "fixture",
        braveDeps: opts.braveDeps,
        persist: opts.persist ?? false,
        maxQueries: 3,
      });
      profile = r.profile;
    }
    const fit = opportunityTrendFit(profile);
    out.push({
      candidateId: c.id,
      title: c.title,
      profile,
      fit,
      text: [
        `Candidate ${c.id}: ${c.title}`,
        `Demand ${fit.demandDirection} · Competition ${fit.competitionDirection} · Confidence ${profile.confidence}`,
        `Evidence strength: ${profile.readiness}`,
        `Unknowns: ${profile.unknowns.join(", ") || "none"}`,
        fit.matrixLabel,
        "Validation required: YES",
      ].join("\n"),
    });
  }
  return out;
}
