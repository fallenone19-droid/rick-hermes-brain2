import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import {
  computeCheckOn,
  isCheckDue,
  appendDecisionToSkillMarkdown,
} from "../lib/income-experiment-core.js";
import {
  createIncomeExperiment,
  listDueIncomeExperiments,
  recordIncomeExperimentDecision,
  skillNoteAbsPath,
} from "../lib/income-experiment-tracker.js";
import { incomeExperimentsPageHtml } from "../lib/income-experiments-page.js";
import { navPageReadiness } from "../lib/nav.js";

function useDataDir() {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-iex-"));
  process.env.CONTROL_CENTER_DATA_DIR = dir;
  closeDb();
  runMigrations();
  return dir;
}

describe("income experiment tracker", () => {
  it("computes check dates: listing 14d, video 7d", () => {
    assert.equal(computeCheckOn("2026-10-01", "listing"), "2026-10-15");
    assert.equal(computeCheckOn("2026-10-01", "video"), "2026-10-08");
    assert.equal(computeCheckOn("2026-10-01", "product"), "2026-10-15");
    assert.equal(isCheckDue("2026-10-08", "2026-10-08"), true);
    assert.equal(isCheckDue("2026-10-09", "2026-10-08"), false);
  });

  it("tracks, flags due, decides, and writes avenue skill note", () => {
    const dataDir = useDataDir();
    const vault = mkdtempSync(path.join(tmpdir(), "vault-iex-"));
    process.env.RICK_VAULT = vault;
    try {
      const exp = createIncomeExperiment({
        title: "Test planner listing",
        kind: "listing",
        avenue: "etsy",
        startedOn: "2026-10-01",
      });
      assert.equal(exp.checkOn, "2026-10-15");
      assert.equal(listDueIncomeExperiments("2026-10-14").length, 0);
      assert.equal(listDueIncomeExperiments("2026-10-15").length, 1);

      const { experiment, skillWrite } = recordIncomeExperimentDecision(
        exp.experimentId,
        "improve",
        "Refresh photos",
        { today: "2026-10-15", env: process.env },
      );
      assert.equal(experiment.decision, "improve");
      assert.equal(skillWrite.wrote, true);
      const notePath = skillNoteAbsPath("etsy", process.env);
      const body = readFileSync(notePath, "utf8");
      assert.match(body, /Experiment decisions/);
      assert.match(body, /improve/);
      assert.match(body, /Test planner listing/);

      const html = incomeExperimentsPageHtml({ today: "2026-10-15" });
      assert.match(html, /Income experiments/);
      assert.match(html, /Track new experiment/);

      assert.equal(navPageReadiness("/income-experiments").kind, "READY");
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
      rmSync(vault, { recursive: true, force: true });
      delete process.env.RICK_VAULT;
      closeDb();
    }
  });

  it("appends to existing skill markdown", () => {
    const entry = "### x\n\n- **Decision:** scale\n";
    const out = appendDecisionToSkillMarkdown("# Etsy\n", entry);
    assert.match(out, /## Experiment decisions/);
    assert.match(out, /scale/);
  });
});
