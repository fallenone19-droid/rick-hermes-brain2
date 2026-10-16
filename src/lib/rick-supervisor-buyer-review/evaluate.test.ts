import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { runDeterministicBuyerReview } from "./evaluate";
import { reviewListingAsBuyer } from "./supervisor";

const FIXTURE_NOW = new Date("2026-10-15T12:00:00.000Z");

test("drops listing with fake review claims", () => {
  const r = runDeterministicBuyerReview({
    productId: "bad-social-proof",
    title: "Best planner — 5000 reviews and #1 seller",
    descriptionLines: ["Instant download PDF"],
    tags: ["planner"],
    fileTypes: ["PDF"],
    assetProvenanceNote: "Original layout",
    copyOnly: true,
    now: FIXTURE_NOW,
  });
  assert.equal(r.suggestedVerdict, "DROP");
  assert.ok(r.checks.find((c) => c.id === "reviews_honesty" && !c.pass));
});

test("batch 001 listing TEXT passes as copy-only, and says it is not a product approval", () => {
  const raw = readFileSync(
    path.join(
      process.cwd(),
      "rick/income/etsy-digital/reviews/batch-001-listings.json",
    ),
    "utf8",
  );
  const data = JSON.parse(raw) as {
    listings: Array<{
      productId: string;
      title: string;
      descriptionLines: string[];
      tags: string[];
      fileTypes?: string[];
      aiDisclosure?: string;
      assetProvenanceNote?: string;
    }>;
  };
  for (const row of data.listings) {
    const r = runDeterministicBuyerReview({
      ...row,
      copyOnly: true,
      now: FIXTURE_NOW,
    });
    assert.equal(r.basis, "copy_only");
    assert.match(r.note, /NOT a product approval/);
    assert.equal(
      r.suggestedVerdict,
      "APPROVE",
      `${row.productId} expected APPROVE got ${r.suggestedVerdict}: ${r.requiredFixes.join("; ")}`,
    );
  }
});

test("hard buyer bar blocks APPROVE when productFacts fail", () => {
  const r = runDeterministicBuyerReview({
    productId: "thin-planner",
    title: "Weekly Planner PDF Instant Download | A4 Printable",
    descriptionLines: [
      "Instant digital download.",
      "Not included: physical item shipped; personal use only.",
    ],
    tags: ["weekly planner"],
    fileTypes: ["PDF"],
    assetProvenanceNote: "Original PDF layout",
    productFacts: {
      type: "etsy_planner",
      title: "Weekly",
      qualityGate: "PASS",
      paperSizes: ["A4"],
      fileTypes: ["pdf"],
    },
    now: FIXTURE_NOW,
  });
  assert.equal(r.suggestedVerdict, "REVISE");
  assert.ok(r.checks.find((c) => c.id === "buyer_bar" && !c.pass));
});

test("fixture buyer supervisor matches deterministic APPROVE (copy-only)", async () => {
  const r = await reviewListingAsBuyer({
    fixture: true,
    input: {
      copyOnly: true,
      productId: "test-clean",
      title: "Weekly Planner PDF Instant Download | A4 Printable",
      descriptionLines: [
        "Instant digital download.",
        "Not included: physical item shipped; personal use only.",
      ],
      tags: ["weekly planner", "printable"],
      fileTypes: ["PDF"],
      assetProvenanceNote: "Original PDF layout",
      aiDisclosure: null,
      now: FIXTURE_NOW,
    },
  });
  assert.equal(r.verdict, "APPROVE");
  assert.equal(r.provider, "fixture-buyer-supervisor");
  assert.equal(r.liveOpenAiEnabled, false);
});
