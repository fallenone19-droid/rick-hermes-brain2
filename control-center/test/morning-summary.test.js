import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildMorningSummaryMessage,
  emptyMorningSummaryState,
  inMorningPostWindow,
  morningBatchLink,
  planMorningSummary,
  todayPlanFromGoals,
  writeMorningSummaryConfig,
} from "../lib/morning-summary.js";
import { MORNING_SUMMARY_DEFAULTS } from "../lib/morning-summary-config.js";

const cfg = { ...MORNING_SUMMARY_DEFAULTS, enabled: true };
const EIGHT_FIVE = new Date("2026-10-14T12:05:00.000Z"); // 08:05 America/New_York
const SEVEN_THIRTY = new Date("2026-10-14T11:30:00.000Z");

test("ships switched off: planner sends nothing", () => {
  const planned = planMorningSummary(
    { morningSummaryCfg: { ...cfg, enabled: false }, ledger: { tasks: [], jobs: [], gates: [] } },
    emptyMorningSummaryState(),
    EIGHT_FIVE,
  );
  assert.equal(planned.sends.length, 0);
  assert.equal(planned.skipped, "OFF");
});

test("at 8am once: overnight done, batch link, money, plan; not before 8", () => {
  assert.equal(inMorningPostWindow(SEVEN_THIRTY, cfg), false);
  assert.equal(inMorningPostWindow(EIGHT_FIVE, cfg), true);

  const src = {
    tasks: [{ task_id: "t1", title: "Cost control", state: "READY", priority: 10 }],
    jobs: [],
    gates: [
      {
        gate_id: "dhg_a",
        status: "CONSUMED",
        pr_number: 600,
        roadmap_item: "rick-morning-summary",
        branch: "cursor/x",
        created_at: "2026-10-14T03:00:00.000Z",
        consumed_at: "2026-10-14T04:00:00.000Z",
      },
      {
        gate_id: "dhg_b",
        status: "PENDING",
        pr_number: 601,
        roadmap_item: "rick-phone-alerts",
        branch: "cursor/y",
        created_at: "2026-10-14T05:00:00.000Z",
      },
    ],
  };
  const built = buildMorningSummaryMessage({
    src,
    now: EIGHT_FIVE,
    cfg,
    origin: "https://rick-pc.tailnet.ts.net",
    goalsPlan: ["Ship morning summary"],
    money: { moneyIn: "$12", moneyOut: "$3", hasData: true },
    nightShiftEnabled: false,
  });
  assert.match(built.message, /Done overnight/);
  assert.match(built.message, /Landed: PR 600/);
  assert.match(built.message, /1 approval/);
  assert.match(built.message, /rick-pc\.tailnet\.ts\.net\/approvals/);
  assert.match(built.message, /In: \$12/);
  assert.match(built.message, /Ship morning summary/);

  const planned = planMorningSummary(
    {
      morningSummaryCfg: cfg,
      ledger: src,
      origin: "https://rick-pc.tailnet.ts.net",
      goalsPlan: ["Ship morning summary"],
      money: { moneyIn: "$12", moneyOut: "$3", hasData: true },
    },
    emptyMorningSummaryState(),
    EIGHT_FIVE,
  );
  assert.equal(planned.sends.length, 1);
  const again = planMorningSummary(
    { morningSummaryCfg: cfg, ledger: src },
    { postedDate: "2026-10-14" },
    EIGHT_FIVE,
  );
  assert.equal(again.sends.length, 0);
  assert.equal(again.skipped, "ALREADY_POSTED");
});

test("night shift on prefers one bulk link", () => {
  const link = morningBatchLink({
    origin: "https://rick-pc.tailnet.ts.net",
    nightShiftEnabled: true,
    bulkCount: 3,
    pendingCount: 4,
  });
  assert.match(link.url, /\/night-shift$/);
  assert.match(link.label, /one tap/i);
});

test("weekly pointer only on Sunday local", () => {
  const saturday = new Date("2026-10-17T12:05:00.000Z"); // Sat 08:05 ET
  const sunday = new Date("2026-10-18T12:05:00.000Z");
  const satMsg = buildMorningSummaryMessage({
    src: { tasks: [], jobs: [], gates: [] },
    now: saturday,
    cfg,
    money: { hasData: false },
  });
  assert.doesNotMatch(satMsg.message, /Weekly opportunity report/);
  const sunMsg = buildMorningSummaryMessage({
    src: { tasks: [], jobs: [], gates: [] },
    now: sunday,
    cfg,
    money: { hasData: false },
  });
  assert.match(sunMsg.message, /Weekly opportunity report/);
});

test("Goals.md Today section becomes plan bullets", () => {
  const plan = todayPlanFromGoals(`# Goals\n\n## Today\n- Fix alerts\n- Review PR\n\n## Later\n- x`);
  assert.deepEqual(plan, ["Fix alerts", "Review PR"]);
});

test("config file round-trip in temp hermes home", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rick-morning-cfg-"));
  const env = { HERMES_HOME: home, LOCALAPPDATA: home };
  const saved = writeMorningSummaryConfig({ enabled: true, reportHour: 8 }, env);
  assert.equal(saved.enabled, true);
  fs.rmSync(home, { recursive: true, force: true });
});
