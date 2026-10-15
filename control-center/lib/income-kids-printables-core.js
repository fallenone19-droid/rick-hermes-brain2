/**
 * Kids printables pipeline — pure rules (mirrors src/lib/rick-kids-printables/contracts.ts).
 * roadmap_item=michael-income-kids-printables-f12412
 */

export const KIDS_PRINTABLES_ROADMAP_ITEM =
  "michael-income-kids-printables-f12412";

export const KIDS_PRINTABLES_DRAFT_COUNT = 3;

export const KIDS_PRINTABLES_MARKETPLACE_SAFETY = Object.freeze({
  liveList: "DISABLED",
  etsyPublish: "DISABLED",
  tptUpload: "DISABLED",
  retailerWrites: "DISABLED",
});

export const KIDS_PRINTABLES_DEFAULT_PACKS = Object.freeze([
  { theme: "calm_counting", title: "Calm Counting Worksheets Pack" },
  { theme: "letter_friends", title: "Letter Friends Trace & Play" },
  { theme: "nature_explorers", title: "Nature Explorers Printable Activities" },
]);

export const BLOCKED_ART_PROVIDERS = Object.freeze([
  "openai",
  "anthropic",
  "midjourney",
  "dalle",
  "premium_cloud",
  "cursor_cloud_image",
]);

export function isBlockedKidsPrintablesArtProvider(provider) {
  const p = String(provider || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  if (!p) return false;
  if (BLOCKED_ART_PROVIDERS.includes(p)) return true;
  return /openai|anthropic|midjourney|dall-?e|premium/.test(p);
}

export function assertKidsPrintablesDraftCount(count) {
  if (count !== KIDS_PRINTABLES_DRAFT_COUNT) {
    throw new Error(
      `Kids printables batch requires ${KIDS_PRINTABLES_DRAFT_COUNT} drafts (got ${count}).`,
    );
  }
}
