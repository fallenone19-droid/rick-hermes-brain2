/**
 * KDP activity book pipeline — pure rules (mirrors src/lib/rick-activity-books/contracts.ts).
 * roadmap_item=michael-income-activity-book-pipeline-a98beb
 */

export const ACTIVITY_BOOK_ROADMAP_ITEM =
  "michael-income-activity-book-pipeline-a98beb";

export const ACTIVITY_BOOK_DRAFT_COUNT = 3;

export const ACTIVITY_BOOK_KDP_SAFETY = Object.freeze({
  livePublish: "DISABLED",
  liveUpload: "DISABLED",
  retailerWrites: "DISABLED",
});

export const ACTIVITY_BOOK_PUZZLE_KINDS = Object.freeze([
  "maze",
  "word_search",
  "sudoku",
  "dot_to_dot",
  "crossword",
]);

export const BLOCKED_CONTENT_PROVIDERS = Object.freeze([
  "openai",
  "anthropic",
  "ollama_cloud",
  "premium_cloud",
  "cursor_cloud",
]);

export function isBlockedActivityContentProvider(provider) {
  const p = String(provider || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  if (!p) return false;
  if (BLOCKED_CONTENT_PROVIDERS.includes(p)) return true;
  return /openai|anthropic|ollama|gpt|claude|premium|cursor_cloud/.test(p);
}

export function assertActivityDraftCount(count) {
  if (count !== ACTIVITY_BOOK_DRAFT_COUNT) {
    throw new Error(
      `Activity book batch requires ${ACTIVITY_BOOK_DRAFT_COUNT} drafts (got ${count}).`,
    );
  }
}
