import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { readRickResearchMarketingHealth } from "../lib/rick-research-marketing-health.js";

describe("rick research-marketing health", () => {
  it("reads latest trend radar and scorecard", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "rick-rme-health-"));
    const root = path.join(dir, "rick-research-marketing-excellence");
    const radarDir = path.join(root, "trend-radar");
    const scoreDir = path.join(root, "scorecards");
    mkdirSync(radarDir, { recursive: true });
    mkdirSync(scoreDir, { recursive: true });
    const now = new Date().toISOString();
    writeFileSync(
      path.join(radarDir, "2026-W42.json"),
      JSON.stringify({
        kind: "rick_trend_radar_weekly_v1",
        weekId: "2026-W42",
        generatedAt: now,
        items: [],
      }),
    );
    writeFileSync(
      path.join(scoreDir, "2026-W42.json"),
      JSON.stringify({
        kind: "rick_marketing_scorecard_weekly_v1",
        weekId: "2026-W42",
        generatedAt: now,
        beatPreviousMonthMedian: true,
      }),
    );
    const h = readRickResearchMarketingHealth({ HERMES_HOME: dir }, new Date());
    assert.equal(h.ok, true);
    assert.equal(h.trendRadarWeek, "2026-W42");
    assert.equal(h.beatPreviousMonthMedian, true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
