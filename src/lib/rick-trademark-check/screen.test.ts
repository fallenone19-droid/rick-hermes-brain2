import assert from "node:assert/strict";
import { test } from "node:test";
import { runListingTrademarkCheck } from "./screen";

test("blocks disney on title across list sources", () => {
  const r = runListingTrademarkCheck({
    title: "Disney Puzzle Book",
    now: new Date("2026-10-15T12:00:00.000Z"),
  });
  assert.equal(r.status, "BLOCKED");
  assert.ok(r.matchedTerms.includes("disney"));
  assert.ok(r.hits.some((h) => h.sources.includes("uspto")));
  assert.equal(r.liveUsptoEnabled, false);
});

test("keyword hit on etsy-only term", () => {
  const r = runListingTrademarkCheck({
    title: "Neutral weekly planner",
    keywords: ["lululemon style"],
    now: new Date("2026-10-15T12:00:00.000Z"),
  });
  assert.equal(r.status, "BLOCKED");
  assert.ok(r.hits.some((h) => h.field === "keyword" && h.term === "lululemon"));
});

test("passes clean niche and tags", () => {
  const r = runListingTrademarkCheck({
    title: "Undated weekly planner PDF",
    niche: "ADHD focus planning",
    keywords: ["weekly planner", "printable planner", "undated"],
    now: new Date("2026-10-15T12:00:00.000Z"),
  });
  assert.equal(r.status, "PASS");
  assert.equal(r.matchedTerms.length, 0);
  assert.deepEqual(r.sourcesChecked, ["uspto", "etsy", "amazon"]);
});

test("review required for official marker without list hit", () => {
  const r = runListingTrademarkCheck({
    title: "The Official Home Budget Tracker",
    now: new Date("2026-10-15T12:00:00.000Z"),
  });
  assert.equal(r.status, "REVIEW_REQUIRED");
});
