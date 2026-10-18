import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { creditLine } from "./credit-line";

const now = new Date("2026-10-18T12:00:00Z");

describe("creditLine", () => {
  it("without a balance it says unknown and never guesses a number left", () => {
    const l = creditLine({ now, creditSpentUsd: 4.57, poolSpentUsd: 0.68, credit: null });
    assert.match(l, /balance unknown/);
    assert.doesNotMatch(l, /left of/);
    assert.match(l, /2 day\(s\) before the credit expires/);
    assert.match(l, /\$4\.57/);
    assert.match(l, /Pro\+ included usage/);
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
