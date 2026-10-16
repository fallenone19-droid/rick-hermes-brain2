import {
  BARS,
  comparablesFor,
  evaluateBar,
  type BarGap,
  type ProductFacts,
  type ProductType,
} from "./bars";
import {
  BARS_PROVISIONAL_AS_OF,
  BARS_PROVISIONAL_NOTE,
  ROADMAP_ITEM,
} from "./contracts";

export type ProductBarEvaluation = {
  schemaVersion: 1;
  roadmapItem: typeof ROADMAP_ITEM;
  productType: ProductType;
  label: string;
  expectations: string[];
  gaps: BarGap[];
  hardGaps: BarGap[];
  pass: boolean;
  comparables: ReturnType<typeof comparablesFor>;
  provisionalAsOf: string;
  provisionalNote: string;
  evaluatedAt: string;
};

export function evaluateProductBuyerBar(
  facts: ProductFacts,
  now: Date = new Date(),
): ProductBarEvaluation {
  const bar = BARS[facts.type];
  const gaps = evaluateBar(facts);
  const hardGaps = gaps.filter((g) => g.hard);
  return {
    schemaVersion: 1,
    roadmapItem: ROADMAP_ITEM,
    productType: facts.type,
    label: bar.label,
    expectations: bar.expectations,
    gaps,
    hardGaps,
    pass: hardGaps.length === 0,
    comparables: comparablesFor(facts.type),
    provisionalAsOf: BARS_PROVISIONAL_AS_OF,
    provisionalNote: BARS_PROVISIONAL_NOTE,
    evaluatedAt: now.toISOString(),
  };
}
