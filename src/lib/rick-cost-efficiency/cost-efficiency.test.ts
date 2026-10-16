import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { appendFinishedProductCost, readLedgerLines } from "./ledger";
import { buildMonthlyReport } from "./monthly-report";
import { recommendStepModel } from "./model-step";
import {
  classifyNightBatch,
  classifyPipelineReuse,
  promptCacheAdvice,
  suggestFreeTools,
} from "./practices";

describe("rick-cost-efficiency", () => {
  it("prefers local cheapest model unless premium requested", () => {
    const local = recommendStepModel({
      step: "draft listing copy",
      intentKind: "brainstorm",
    });
    assert.equal(local.location, "local");
    assert.equal(local.premiumEscalation, false);

    const premium = recommendStepModel({
      step: "craft polish",
      intentKind: "plan",
      premiumRequested: true,
      mode: "cloud",
    });
    assert.equal(premium.premiumEscalation, true);
  });

  it("classifies night batch and pipeline reuse", () => {
    assert.equal(classifyNightBatch("nightly bulk render").eligible, true);
    assert.equal(classifyPipelineReuse({ task: "one-off script" }).reusable, false);
    assert.equal(
      promptCacheAdvice({ staticPrefixChars: 500, variableTailChars: 80 }).shouldCache,
      true,
    );
    assert.ok(suggestFreeTools("transcode video clip").includes("ffmpeg"));
  });

  const hermes = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ce-test-"));
  after(() => {
    fs.rmSync(hermes, { recursive: true, force: true });
  });

  it("ledger + monthly proposals", () => {
    appendFinishedProductCost(hermes, {
      productId: "p1",
      productKind: "etsy-listing",
      title: "Planner",
      units: 1,
      estimatedUsd: null,
      breakdown: {
        apiUsd: null,
        platformFeesUsd: 0.2,
        humanMinutes: 15,
        notes: "fixture",
      },
      modelSteps: [
        {
          step: "copy",
          model: "glm-5.3",
          location: "cloud",
          costTier: "medium",
          premiumRequested: false,
        },
      ],
      pipelineId: null,
      oneOffScript: true,
      usedFreeTools: ["svg"],
      promptCacheReuse: false,
      scheduledNightBatch: false,
    });

    const lines = readLedgerLines(hermes);
    assert.equal(lines.length, 1);

    const month = new Date().toISOString().slice(0, 7);
    const report = buildMonthlyReport({ hermesHome: hermes, month });
    assert.ok(report.proposals.some((p) => p.id === "promote-one-offs-to-pipelines"));
    assert.ok(report.proposals.some((p) => p.id === "track-finished-product-usd"));
  });
});
