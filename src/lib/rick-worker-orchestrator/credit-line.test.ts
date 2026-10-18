import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { creditLine, sumByBilling } from "./credit-line";

const now = new Date("2026-10-18T12:00:00Z");

describe("creditLine", () => {
  it("without a balance it says unknown and never guesses a number left", () => {
    const l = creditLine({ now, creditSpentUsd: 4.57, poolSpentUsd: 0.68, credit: null });
    assert.match(l, /balance unknown/);
    assert.doesNotMatch(l, /left of/);
    assert.match(l, /2 day\(s\) before the credit expires/);
    assert.match(l, /\$4\.57/);
    assert.match(l, /Pro\+ included usage \(Cursor Models, Other Models, Grok Bot\)/);
    assert.match(l, /stops at 90% of ANY bucket/);
  });
  it("with a balance it subtracts the estimated credit spend since and counts the days", () => {
    const l = creditLine({ now, creditSpentUsd: 10, poolSpentUsd: 3, credit: { free_credit_usd: 50, as_of: "2026-10-17", expires: "2026-10-20" } });
    assert.match(l, /about \$40\.00 left of \$50\.00/);
    assert.match(l, /as of 2026-10-17/);
  });
  it("never goes below zero and shows 0 days after expiry", () => {
    const l = creditLine({ now: new Date("2026-10-22T00:00:00Z"), creditSpentUsd: 99, poolSpentUsd: 0, credit: { free_credit_usd: 5 } });
    assert.match(l, /about \$0\.00 left/);
    assert.match(l, /0 day\(s\)/);
  });
});

describe("sumByBilling (the report's adding-up)", () => {
  const rows = [
    { model: "gemini-4-argon", estCostUsd: 4.57, createdAt: "2026-10-18T00:03:00Z" },
    { model: "composer-2.5", estCostUsd: null, createdAt: "2026-10-17T12:00:00Z" },
    { model: "composer-2.5", estCostUsd: 0.68, createdAt: "2026-10-18T01:00:00Z" },
    { model: "claude-4-sonnet-thinking", estCostUsd: null, createdAt: "2026-10-17T20:00:00Z" },
  ];
  it("credit models count as credit, pool models as pool, a launch without an estimate at the flat $0.50", () => {
    const s = sumByBilling(rows);
    assert.equal(s.pool.toFixed(2), "1.18"); // 0.50 flat + 0.68
    assert.equal(s.credit.toFixed(2), "5.07"); // 4.57 + unknown model at the flat price, counted as credit
  });
  it("a model missing from the routing table counts as credit and is named", () => {
    assert.deepEqual(sumByBilling(rows).unknownModels, ["claude-4-sonnet-thinking"]);
    assert.match(creditLine({ now, creditSpentUsd: 1, poolSpentUsd: 0, credit: null, unknownModels: ["claude-4-sonnet-thinking"] }), /not in the routing table.*claude-4-sonnet-thinking/);
  });
  it("only launches at or after the balance date count", () => {
    const s = sumByBilling(rows, "2026-10-18T00:00:00Z");
    assert.equal(s.credit.toFixed(2), "4.57");
    assert.equal(s.pool.toFixed(2), "0.68");
  });
});
