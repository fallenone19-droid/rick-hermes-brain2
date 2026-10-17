import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { drillInspectorLogin, drillStuckJob, drillTmpFull, runWeeklyDrillIfDue } from "./drills";

// Drills 4 and 5 run the Windows guard through powershell.exe (about a minute); run them with: npx tsx scripts/rick-reliability-drills.mts --all
describe("the reliability fire drills stay green", () => {
  for (const drill of [drillStuckJob, drillInspectorLogin, drillTmpFull]) {
    it(drill.name, async () => {
      const r = await drill();
      assert.deepEqual(r.checks.filter((c) => !c.ok), [], r.name);
    });
  }
  it("the weekly drill runs once, records its result for the morning summary, and waits a week", async () => {
    const h = fs.mkdtempSync(path.join(os.tmpdir(), "drill-week-"));
    try {
      const now = new Date("2026-10-17T12:00:00Z");
      const first = await runWeeklyDrillIfDue({ hermesHome: h, now, pick: () => 0.99 });
      assert.match(String(first), /Weekly drill 3 .*passed/);
      const rec = JSON.parse(fs.readFileSync(path.join(h, "rick-loop-doctor", "drill-last.json"), "utf8"));
      assert.equal(rec.pass, true);
      assert.equal(await runWeeklyDrillIfDue({ hermesHome: h, now: new Date(now.getTime() + 3 * 86_400_000) }), null);
      assert.notEqual(await runWeeklyDrillIfDue({ hermesHome: h, now: new Date(now.getTime() + 8 * 86_400_000), pick: () => 0 }), null);
    } finally {
      fs.rmSync(h, { recursive: true, force: true });
    }
  });
});
