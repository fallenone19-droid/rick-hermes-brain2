import type { IncomeProductKind, ProductCtaRegistryEntry } from "./contracts";

/** Canonical registry — every income SKU should appear here and include the list CTA in copy. */
export const PRODUCT_CTA_REGISTRY: readonly ProductCtaRegistryEntry[] = [
  {
    productKind: "kids_printables",
    productId: "calm_counting",
    title: "Calm Counting Worksheets Pack",
    mustIncludeListCta: true,
  },
  {
    productKind: "kids_printables",
    productId: "letter_friends",
    title: "Letter Friends Trace & Play",
    mustIncludeListCta: true,
  },
  {
    productKind: "kids_printables",
    productId: "nature_explorers",
    title: "Nature Explorers Printable Activities",
    mustIncludeListCta: true,
  },
  {
    productKind: "etsy_gate",
    productId: "seller_fee_profit_sheet",
    title: "Etsy Order Fee & Profit Tracker",
    mustIncludeListCta: true,
  },
  {
    productKind: "etsy_gate",
    productId: "listing_experiment_log",
    title: "Etsy Listing Experiment Log",
    mustIncludeListCta: true,
  },
  {
    productKind: "etsy_gate",
    productId: "printable_punch_list",
    title: "Home Project Punch-List Planner",
    mustIncludeListCta: true,
  },
  {
    productKind: "kids_puzzle_template",
    productId: "sunny_puzzle_garden",
    title: "Sunny Puzzle Garden template",
    mustIncludeListCta: true,
  },
  {
    productKind: "activity_book",
    productId: "default_pipeline",
    title: "Activity book pipeline output",
    mustIncludeListCta: true,
  },
  {
    productKind: "local_site_demo",
    productId: "fixture_batch",
    title: "Local site demo pages",
    mustIncludeListCta: true,
  },
  {
    productKind: "local_site_proposal",
    productId: "batch_001",
    title: "Local site outreach batch",
    mustIncludeListCta: true,
  },
] as const;

export function registryForKind(kind: IncomeProductKind): ProductCtaRegistryEntry[] {
  return PRODUCT_CTA_REGISTRY.filter((e) => e.productKind === kind);
}
