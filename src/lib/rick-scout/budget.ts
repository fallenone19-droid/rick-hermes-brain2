/**
 * Scout budget guards — never silently exceed Brave cost caps.
 */
import type { ScoutBudget, ScoutBudgetUsage } from "./types";

export function freshUsage(): ScoutBudgetUsage {
  return {
    searchesUsed: 0,
    pagesFetched: 0,
    candidatesConsidered: 0,
    deepResearchUsed: 0,
    researchRunsUsed: 0,
    exhausted: false,
  };
}

export function assertBudget(
  budget: ScoutBudget,
  usage: ScoutBudgetUsage,
  kind: keyof ScoutBudget,
): { ok: true } | { ok: false; reason: "BUDGET_EXHAUSTED" } {
  const map: Record<keyof ScoutBudget, keyof ScoutBudgetUsage> = {
    maxSearchRequests: "searchesUsed",
    maxPageFetches: "pagesFetched",
    maxCandidates: "candidatesConsidered",
    maxDeepResearchCandidates: "deepResearchUsed",
    maxResearchRuns: "researchRunsUsed",
  };
  const usedKey = map[kind];
  const used = usage[usedKey] as number;
  const max = budget[kind];
  if (used >= max) {
    usage.exhausted = true;
    usage.exhaustedReason = "BUDGET_EXHAUSTED";
    return { ok: false, reason: "BUDGET_EXHAUSTED" };
  }
  return { ok: true };
}

export function consume(
  usage: ScoutBudgetUsage,
  field: keyof Omit<ScoutBudgetUsage, "exhausted" | "exhaustedReason">,
  n = 1,
): void {
  (usage[field] as number) += n;
}
