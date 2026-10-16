#!/usr/bin/env npx tsx
/**
 * Smoke: policies, model step, ledger, monthly report, Health reader.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildWorkerLaunchPrompt } from "../src/lib/rick-worker-orchestrator/worker-launch-prompt";
import { WORKER_COST_EFFICIENCY_POLICY } from "../src/lib/rick-security/worker-cost-efficiency-policy";
import { appendFinishedProductCost } from "../src/lib/rick-cost-efficiency/ledger";
import {
  buildMonthlyReport,
  writeMonthlyReport,
} from "../src/lib/rick-cost-efficiency/monthly-report";
import { readRickCostEfficiencyHealth } from "../control-center/lib/rick-cost-efficiency-health.js";

function ok(msg: string) {
  console.log(`PASS — ${msg}`);
}

function tmpHermes(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "rick-ce-smoke-"));
}

function main() {
  const prompt = buildWorkerLaunchPrompt({
    title: "Cost efficiency slice",
    roadmap_item: "michael-rick-cost-efficiency-1bed47",
    task_id: "rt_smoke",
  });
  assert.ok(prompt.includes(WORKER_COST_EFFICIENCY_POLICY));
  ok("worker launch prompt includes cost-efficiency policy");

  const hermes = tmpHermes();
  try {
    appendFinishedProductCost(hermes, {
      productId: "smoke-1",
      productKind: "test",
      title: "Smoke product",
      units: 1,
      estimatedUsd: 1.5,
      breakdown: {
        apiUsd: 0.5,
        platformFeesUsd: 1,
        humanMinutes: 5,
        notes: "smoke",
      },
      modelSteps: [
        {
          step: "finish",
          model: "gemma4:31b",
          location: "local",
          costTier: "free",
          premiumRequested: false,
        },
      ],
      pipelineId: "smoke-pipeline",
      oneOffScript: false,
      usedFreeTools: ["svg"],
      promptCacheReuse: true,
      scheduledNightBatch: false,
    });

    const month = new Date().toISOString().slice(0, 7);
    const report = buildMonthlyReport({ hermesHome: hermes, month });
    writeMonthlyReport(hermes, report);
    const health = readRickCostEfficiencyHealth({ HERMES_HOME: hermes });
    assert.equal(health.ok, true);
    assert.ok(health.proposalCount >= 1);
    ok("ledger, monthly report, and Health reader");
  } finally {
    fs.rmSync(hermes, { recursive: true, force: true });
  }

  console.log("\n=== rick-cost-efficiency smoke PASS ===");
}

main();
