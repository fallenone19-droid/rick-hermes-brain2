#!/usr/bin/env npx tsx
/**
 * Smoke: trend radar, teardown, scorecard, Health reader.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appendPostMetric } from "../src/lib/rick-research-marketing-excellence/post-metrics";
import {
  buildTeardownScaffold,
  writeTeardownScaffold,
} from "../src/lib/rick-research-marketing-excellence/teardown";
import {
  buildTrendRadarReport,
  writeTrendRadarReport,
} from "../src/lib/rick-research-marketing-excellence/trend-radar";
import {
  buildWeeklyScorecard,
  writeWeeklyScorecard,
} from "../src/lib/rick-research-marketing-excellence/scorecard";
import { syncBundledPlaybooks } from "../src/lib/rick-research-marketing-excellence/playbooks";
import { readRickResearchMarketingHealth } from "../control-center/lib/rick-research-marketing-health.js";

function ok(msg: string) {
  console.log(`PASS — ${msg}`);
}

function tmpHermes(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "rick-rme-smoke-"));
}

function main() {
  const hermes = tmpHermes();
  try {
    const playbooks = syncBundledPlaybooks(hermes);
    assert.ok(playbooks.length >= 1);
    ok("bundled playbooks sync");

    const report = buildTrendRadarReport({ now: new Date("2026-10-16T12:00:00Z") });
    writeTrendRadarReport(hermes, report);

    const teardown = buildTeardownScaffold({
      nicheId: "smoke-niche",
      nicheLabel: "Smoke",
      platform: "etsy",
      pickMethod: "smoke",
      now: new Date("2026-10-16T12:00:00Z"),
    });
    writeTeardownScaffold(hermes, teardown);

    appendPostMetric(hermes, {
      recordedAt: "2026-10-10T12:00:00Z",
      postId: "p1",
      platform: "youtube",
      nicheId: "smoke",
      title: "Smoke video",
      views: 100,
      clicks: null,
      sales: null,
      conversionRate: null,
      notes: "",
      lesson: "Hook in first second helped retention",
    });
    appendPostMetric(hermes, {
      recordedAt: "2026-09-05T12:00:00Z",
      postId: "p0",
      platform: "youtube",
      nicheId: "smoke",
      title: "Older video",
      views: 50,
      clicks: null,
      sales: null,
      conversionRate: null,
      notes: "",
      lesson: "",
    });

    const card = buildWeeklyScorecard({
      hermesHome: hermes,
      now: new Date("2026-10-16T12:00:00Z"),
    });
    writeWeeklyScorecard(hermes, card);
    assert.ok(card.postsTracked === 2);
    ok("scorecard from post metrics");

    const health = readRickResearchMarketingHealth(
      { HERMES_HOME: hermes },
      new Date("2026-10-16T12:00:00Z"),
    );
    assert.ok(health.trendRadarWeek);
    assert.ok(health.scorecardWeek);
    ok("Health reader");
  } finally {
    fs.rmSync(hermes, { recursive: true, force: true });
  }

  console.log("\n=== rick-research-marketing-excellence smoke PASS ===");
}

main();
