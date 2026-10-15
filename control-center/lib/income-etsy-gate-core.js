/**
 * Etsy income gate pipeline — pure rules (mirrors src/lib/rick-income-etsy-gate/contracts.ts).
 * roadmap_item=income-etsy-gate
 */

export const ETSY_GATE_ROADMAP_ITEM = "income-etsy-gate";

export const ETSY_GATE_DRAFT_COUNT = 3;

export const ETSY_GATE_SAFETY = Object.freeze({
  livePublish: "DISABLED",
  liveListingCreate: "DISABLED",
  shopWrites: "DISABLED",
  adSpend: "DISABLED",
});

export function assertEtsyGateDraftCount(count) {
  if (count !== ETSY_GATE_DRAFT_COUNT) {
    throw new Error(
      `Etsy income gate batch requires ${ETSY_GATE_DRAFT_COUNT} drafts (got ${count}).`,
    );
  }
}
