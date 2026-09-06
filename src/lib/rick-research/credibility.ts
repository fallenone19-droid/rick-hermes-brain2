import type { CollectedDoc, CredibilityTier, ResearchSource } from "@/lib/rick-research/types";
import { getSource } from "@/lib/rick-research/sources";

const TIER_WEIGHT: Record<CredibilityTier, number> = {
  high: 1,
  medium: 0.7,
  low: 0.35,
  unknown: 0.2,
};

export function credibilityWeight(sourceId: string): number {
  const source = getSource(sourceId);
  return TIER_WEIGHT[source?.credibility ?? "unknown"];
}

export function rankDocsByCredibility(
  docs: CollectedDoc[],
  sources: ResearchSource[],
): CollectedDoc[] {
  const map = new Map(sources.map((s) => [s.id, s]));
  return [...docs].sort((a, b) => {
    const wa = TIER_WEIGHT[map.get(a.sourceId)?.credibility ?? "unknown"];
    const wb = TIER_WEIGHT[map.get(b.sourceId)?.credibility ?? "unknown"];
    return wb - wa;
  });
}
