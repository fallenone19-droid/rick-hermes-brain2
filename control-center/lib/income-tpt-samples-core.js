/**
 * TPT samples pipeline — pure rules (mirrors src/lib/rick-tpt-samples/contracts.ts).
 * roadmap_item=income-tpt-samples
 */

export const TPT_SAMPLES_ROADMAP_ITEM = "income-tpt-samples";

export const TPT_SAMPLES_DRAFT_COUNT = 3;

export const TPT_SAMPLES_MARKETPLACE_SAFETY = Object.freeze({
  liveList: "DISABLED",
  tptUpload: "DISABLED",
  retailerWrites: "DISABLED",
});

export const TPT_SAMPLES_DEFAULT_PRODUCTS = Object.freeze([
  {
    productKind: "worksheets",
    theme: "equivalent_fractions",
    title: "Equivalent Fractions Practice Worksheets",
  },
  {
    productKind: "homeschool_pack",
    theme: "weekly_homeschool",
    title: "Weekly Homeschool Planner & Learning Log",
  },
  {
    productKind: "flashcards",
    theme: "prefix_suffix_vocab",
    title: "Prefix & Suffix Vocabulary Flashcards",
  },
]);

export function assertTptSamplesDraftCount(count) {
  if (count !== TPT_SAMPLES_DRAFT_COUNT) {
    throw new Error(
      `TPT samples batch requires ${TPT_SAMPLES_DRAFT_COUNT} drafts (got ${count}).`,
    );
  }
}
