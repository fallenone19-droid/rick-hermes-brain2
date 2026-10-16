import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateMoneyDependentEvidence } from "./evidence";
import { buildTrendRadarReport, validateTrendRadarReport } from "./trend-radar";
import { buildTeardownScaffold, validateTeardown } from "./teardown";

describe("rick-research-marketing-excellence", () => {
  it("rejects single-source money-dependent evidence", () => {
    const errs = validateMoneyDependentEvidence([
      { source: "only-one", checked: "2026-10-01", kind: "fact" },
    ]);
    assert.ok(errs.some((e) => e.includes("SINGLE SOURCE")));
  });

  it("fixture trend radar passes validation", () => {
    const report = buildTrendRadarReport({ now: new Date("2026-10-16T12:00:00Z") });
    assert.deepEqual(validateTrendRadarReport(report, new Date("2026-10-16T12:00:00Z")), []);
  });

  it("teardown scaffold has 10 slots", () => {
    const doc = buildTeardownScaffold({
      nicheId: "test-niche",
      nicheLabel: "Test",
      platform: "etsy",
      pickMethod: "fixture",
    });
    assert.equal(doc.competitors.length, 10);
    assert.deepEqual(validateTeardown(doc), []);
  });
});
