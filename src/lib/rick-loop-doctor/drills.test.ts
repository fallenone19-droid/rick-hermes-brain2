import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { drillDoctorDies, drillGuardDies, drillInspectorLogin, drillConflictHold, drillScheduledTreeIncomplete, drillStuckJob, drillTmpFull, runWeeklyDrillIfDue } from "./drills";

// Drills 4 and 5 run the Windows guard through powershell.exe (about a minute); run them with: npx tsx scripts/rick-reliability-drills.mts --all
describe("the reliability fire drills stay green", () => {
  for (const drill of [drillStuckJob, drillInspectorLogin, drillTmpFull, drillScheduledTreeIncomplete, drillConflictHold]) {
    it(drill.name, async () => {
      const r = await drill();
      assert.deepEqual(r.checks.filter((c) => !c.ok), [], r.name);
    });
  }
  it("the weekly drill runs in a child process once, records its result for the morning summary, and waits a week", { timeout: 120_000 }, () => {
    const h = fs.mkdtempSync(path.join(os.tmpdir(), "drill-week-"));
    try {
      const now = new Date();
      const first = runWeeklyDrillIfDue({ hermesHome: h, repoDir: process.cwd(), now, timeoutMs: 90_000 });
      assert.match(String(first), /Weekly drill \d+ .*passed/);
      const rec = JSON.parse(fs.readFileSync(path.join(h, "rick-loop-doctor", "drill-last.json"), "utf8"));
      assert.equal(rec.pass, true);
      assert.equal(runWeeklyDrillIfDue({ hermesHome: h, repoDir: process.cwd(), now: new Date(now.getTime() + 3 * 86_400_000) }), null);
    } finally {
      fs.rmSync(h, { recursive: true, force: true });
    }
  });
  // The two Windows drills take about two minutes (they run powershell.exe): RICK_DRILLS_WINDOWS=1 includes them.
  for (const drill of [drillDoctorDies, drillGuardDies]) {
    it(drill.name, { skip: process.env.RICK_DRILLS_WINDOWS !== "1", timeout: 400_000 }, async () => {
      const r = await drill();
      assert.deepEqual(r.checks.filter((c) => !c.ok), [], r.name);
    });
  }
});
