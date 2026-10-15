import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ACTIVITY_BOOK_DRAFT_COUNT,
  ACTIVITY_BOOK_KDP_SAFETY,
  ACTIVITY_BOOK_PUZZLE_KINDS,
  ACTIVITY_BOOK_ROADMAP_ITEM,
  assertActivityDraftCount,
  isBlockedActivityContentProvider,
} from "../lib/income-activity-book-pipeline-core.js";

describe("income-activity-book-pipeline-core", () => {
  it("roadmap item and safety flags", () => {
    assert.equal(
      ACTIVITY_BOOK_ROADMAP_ITEM,
      "michael-income-activity-book-pipeline-a98beb",
    );
    assert.equal(ACTIVITY_BOOK_KDP_SAFETY.livePublish, "DISABLED");
    assert.equal(ACTIVITY_BOOK_DRAFT_COUNT, 3);
    assert.equal(ACTIVITY_BOOK_PUZZLE_KINDS.length, 5);
  });

  it("blocks AI content providers", () => {
    assert.equal(isBlockedActivityContentProvider("openai"), true);
    assert.equal(isBlockedActivityContentProvider("procedural"), false);
  });

  it("requires three drafts per batch", () => {
    assert.throws(() => assertActivityDraftCount(2));
    assertActivityDraftCount(3);
  });
});
