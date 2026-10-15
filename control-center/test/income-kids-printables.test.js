import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  KIDS_PRINTABLES_DRAFT_COUNT,
  KIDS_PRINTABLES_MARKETPLACE_SAFETY,
  KIDS_PRINTABLES_ROADMAP_ITEM,
  assertKidsPrintablesDraftCount,
  isBlockedKidsPrintablesArtProvider,
} from "../lib/income-kids-printables-core.js";

describe("income-kids-printables-core", () => {
  it("roadmap item and safety flags", () => {
    assert.equal(
      KIDS_PRINTABLES_ROADMAP_ITEM,
      "michael-income-kids-printables-f12412",
    );
    assert.equal(KIDS_PRINTABLES_MARKETPLACE_SAFETY.liveList, "DISABLED");
    assert.equal(KIDS_PRINTABLES_MARKETPLACE_SAFETY.etsyPublish, "DISABLED");
    assert.equal(KIDS_PRINTABLES_DRAFT_COUNT, 3);
  });

  it("blocks premium cloud art providers", () => {
    assert.equal(isBlockedKidsPrintablesArtProvider("openai"), true);
    assert.equal(isBlockedKidsPrintablesArtProvider("ollama"), false);
  });

  it("requires three drafts per batch", () => {
    assert.throws(() => assertKidsPrintablesDraftCount(2));
    assertKidsPrintablesDraftCount(3);
  });
});
