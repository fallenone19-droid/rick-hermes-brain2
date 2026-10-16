import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ROADMAP_ITEM } from "./contracts";
import { compareAbVariants } from "./ab-test";
import { lintListing } from "./listing-lint";
import { suggestBundlePricing } from "./pricing";

describe("rick-sales-distribution", () => {
  it("roadmap item", () => {
    assert.equal(
      ROADMAP_ITEM,
      "michael-income-sales-distribution-expert-cc64d1",
    );
  });

  it("lints etsy title and tags", () => {
    const r = lintListing("etsy", {
      title: "ADHD weekly planner printable A4 letter instant download",
      tags: Array.from({ length: 13 }, (_, i) => `tag${i}`),
    });
    assert.equal(r.ok, true);
  });

  it("errors on etsy title overflow", () => {
    const r = lintListing("etsy", {
      title: "x".repeat(141),
      tags: ["a"],
    });
    assert.equal(r.ok, false);
    assert.match(r.issues[0].code, /title/);
  });

  it("picks A/B winner only with real metrics", () => {
    const tie = compareAbVariants("title", [
      { id: "a", label: "A", metrics: { ctr: 0.04 } },
      { id: "b", label: "B", metrics: { ctr: null } },
    ]);
    assert.equal(tie.winnerId, null);

    const win = compareAbVariants("title", [
      { id: "a", label: "A", metrics: { ctr: 0.03 } },
      { id: "b", label: "B", metrics: { ctr: 0.05 } },
    ]);
    assert.equal(win.winnerId, "b");
  });

  it("suggests bundle pricing as estimate", () => {
    const band = suggestBundlePricing(4.99, 3);
    assert.ok(band.bundleUsd > band.singleUsd);
    assert.match(band.note, /ESTIMATE/);
  });
});
