import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runMigrations, closeDb } from "../lib/db.js";
import {
  compositeScore,
  normalizeDimensions,
  weekIdFromIso,
  isIncomeOpportunityWeeklyEnabled,
  INCOME_OPPORTUNITY_OWNER_AGENT,
  INCOME_OPPORTUNITY_POOL_RESEARCH_SEEDS,
  WEEKLY_OPPORTUNITY_SEEDS,
} from "../lib/income-opportunity-engine-core.js";
import {
  runWeeklyIncomeOpportunityScan,
  approveWeeklyOpportunityExperiment,
  getLatestWeeklyProposal,
  listWeeklyScoutOpportunities,
  INCOME_OPPORTUNITY_LAUNCHES_WHOLE_POOL,
} from "../lib/income-opportunity-engine.js";
import { listOpportunities } from "../lib/opportunity-engine.js";
import { listIncomeExperiments } from "../lib/income-experiment-tracker.js";
import { navPageReadiness } from "../lib/nav.js";

function withTempRickRoot(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-iopp-"));
  const rickRoot = path.join(dir, "rick");
  mkdirSync(path.join(rickRoot, ".hermes", "memory"), { recursive: true });
  const prevRick = process.env.RICK_ROOT;
  const prevData = process.env.CONTROL_CENTER_DATA_DIR;
  const prevWeekly = process.env.INCOME_OPPORTUNITY_WEEKLY_ENABLED;
  process.env.RICK_ROOT = rickRoot;
  process.env.CONTROL_CENTER_DATA_DIR = dir;
  process.env.INCOME_OPPORTUNITY_WEEKLY_ENABLED = "1";
  closeDb();
  runMigrations();
  try {
    return fn({ dir, rickRoot });
  } finally {
    closeDb();
    if (prevRick === undefined) delete process.env.RICK_ROOT;
    else process.env.RICK_ROOT = prevRick;
    if (prevData === undefined) delete process.env.CONTROL_CENTER_DATA_DIR;
    else process.env.CONTROL_CENTER_DATA_DIR = prevData;
    if (prevWeekly === undefined) delete process.env.INCOME_OPPORTUNITY_WEEKLY_ENABLED;
    else process.env.INCOME_OPPORTUNITY_WEEKLY_ENABLED = prevWeekly;
  }
}

describe("income opportunity engine", () => {
  it("income-opportunity-pool research seeds are scored in the catalog", () => {
    assert.equal(INCOME_OPPORTUNITY_POOL_RESEARCH_SEEDS.length, 10);
    assert.equal(WEEKLY_OPPORTUNITY_SEEDS.length, 16);
    for (const seed of INCOME_OPPORTUNITY_POOL_RESEARCH_SEEDS) {
      assert.equal(seed.sourceTaskId, "rt_94aa96c8ced8");
      assert.ok(seed.researchNote);
      const composite = compositeScore(normalizeDimensions(seed.base));
      assert.ok(composite >= 4 && composite <= 9.5);
    }
  });

  it("composite score inverts risk dimensions", () => {
    const good = normalizeDimensions({
      demand: 9,
      competition: 2,
      startupCost: 2,
      timeToFirstDollar: 8,
      recurringPotential: 8,
      risk: 2,
      platformRuleExposure: 2,
      skillFit: 9,
    });
    const bad = normalizeDimensions({
      demand: 3,
      competition: 9,
      startupCost: 9,
      timeToFirstDollar: 2,
      recurringPotential: 3,
      risk: 9,
      platformRuleExposure: 9,
      skillFit: 3,
    });
    assert.ok(compositeScore(good) > compositeScore(bad));
  });

  it("weekly scan skipped when disabled", () => {
    withTempRickRoot(() => {
      const prev = process.env.INCOME_OPPORTUNITY_WEEKLY_ENABLED;
      delete process.env.INCOME_OPPORTUNITY_WEEKLY_ENABLED;
      const r = runWeeklyIncomeOpportunityScan({ now: "2026-10-14T12:00:00.000Z" });
      assert.equal(r.status, "SKIPPED");
      process.env.INCOME_OPPORTUNITY_WEEKLY_ENABLED = prev;
    });
  });

  it("weekly scan creates ranked rows and top-3 proposal", () => {
    withTempRickRoot(() => {
      assert.equal(isIncomeOpportunityWeeklyEnabled(), true);
      const scan = runWeeklyIncomeOpportunityScan({
        force: true,
        now: "2026-10-14T12:00:00.000Z",
      });
      assert.equal(scan.status, "OK");
      assert.equal(scan.ownerAgent, INCOME_OPPORTUNITY_OWNER_AGENT);
      assert.equal(INCOME_OPPORTUNITY_LAUNCHES_WHOLE_POOL, false);
      assert.ok(scan.poolSize >= 3);
      assert.equal(scan.proposal.opportunityIds.length, 3);
      assert.equal(weekIdFromIso("2026-10-14"), scan.weekId);

      const rows = listOpportunities("ALL");
      assert.ok(rows.length >= 3);
      assert.equal(navPageReadiness("/opportunities").kind, "READY");

      const weekly = listWeeklyScoutOpportunities();
      assert.ok(weekly[0].compositeScore >= weekly[1].compositeScore);

      const proposal = getLatestWeeklyProposal();
      assert.ok(proposal);
      assert.equal(proposal.opportunityIds.length, 3);
    });
  });

  it("approve creates one experiment without launching pool", () => {
    withTempRickRoot(() => {
      const scan = runWeeklyIncomeOpportunityScan({
        force: true,
        now: "2026-10-15T12:00:00.000Z",
      });
      const topId = scan.proposal.opportunityIds[0];
      const before = listIncomeExperiments().length;
      const out = approveWeeklyOpportunityExperiment(topId, {
        budgetUsd: 30,
        checkOn: "2026-11-01",
      });
      assert.ok(out.experiment.experimentId);
      assert.equal(listIncomeExperiments().length, before + 1);
      const weekly = listWeeklyScoutOpportunities();
      const approved = weekly.filter((w) => w.approved);
      assert.equal(approved.length, 1);
      assert.ok(weekly.length > 1);
    });
  });
});
