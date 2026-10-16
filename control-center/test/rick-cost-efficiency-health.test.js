import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { readRickCostEfficiencyHealth } from "../lib/rick-cost-efficiency-health.js";

describe("rick cost-efficiency health", () => {
  it("reads latest monthly report", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "rick-ce-health-"));
    const reports = path.join(dir, "rick-cost-efficiency", "reports");
    mkdirSync(reports, { recursive: true });
    writeFileSync(
      path.join(reports, "2026-10.json"),
      JSON.stringify({
        kind: "rick_cost_efficiency_monthly_v1",
        month: "2026-10",
        generatedAt: new Date().toISOString(),
        productsTracked: 2,
        proposals: [{ title: "Test proposal" }],
      }),
    );
    const h = readRickCostEfficiencyHealth({ HERMES_HOME: dir });
    assert.equal(h.ok, true);
    assert.equal(h.month, "2026-10");
    assert.equal(h.proposalCount, 1);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
