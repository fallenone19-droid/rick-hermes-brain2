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

test("when the config says enabled:false the planner sends nothing", () => {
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

test("the phone summary: one line on the night, one on what to do, plain English, no ids", async () => {
  const { buildMorningPush } = await import("../lib/morning-summary.js");
  const now = new Date("2026-10-18T12:10:00Z"); // 08:10 ET
  const src = {
    tasks: [],
    jobs: [{ state: "FAILED_TERMINAL", roadmap_item: "income-kdp-research", updated_at: "2026-10-18T05:00:00Z" }],
    gates: [
      { status: "CONSUMED", pr_number: 779, roadmap_item: "rick-chat-upgrade", consumed_at: "2026-10-18T03:00:00Z" },
      { status: "PENDING", gate_id: "dhg_575a0818af0db041", pr_number: 780, created_at: "2026-10-18T04:00:00Z" },
    ],
  };
  const out = buildMorningPush({ src, now, cfg, grades: [{ grade: "B", inspectedAt: "2026-10-18T03:08:00Z" }, { grade: "A", inspectedAt: "2026-10-10T03:08:00Z" }], spend: { estimatedUsd: 27.4, capUsd: 45 } });
  const [one, two] = out.message.split("\n");
  assert.equal(out.title, "Good morning");
  assert.equal(one, "Overnight: 1 landed. 1 task failed. Inspector grades: B. Spend: about $27.4 of $45 (estimate).");
  assert.equal(two, "1 item waits for you. Open Home.");
  assert.doesNotMatch(out.message, /dhg_|[0-9a-f]{7,}/);
  const stopped = buildMorningPush({ src: { tasks: [], jobs: [], gates: [] }, now, cfg, stoppedLine: "The monthly Cursor spend cap is reached" });
  assert.equal(stopped.message, "Rick is stopped: The monthly Cursor spend cap is reached. Overnight: 0 landed.\nOpen Home to see what to do.");
  assert.equal(buildMorningPush({ src: { tasks: [], jobs: [], gates: [] }, now, cfg }).message.split("\n")[1], "Nothing needs you.");
});

test("a config file that only sets the hour leaves the summary ON; only an explicit false turns it off", async () => {
  const { normalizeMorningSummaryConfig } = await import("../lib/morning-summary-config.js");
  assert.equal(normalizeMorningSummaryConfig({ report_hour: 8 }).enabled, true);
  assert.equal(normalizeMorningSummaryConfig({}).enabled, true);
  assert.equal(normalizeMorningSummaryConfig({ enabled: false }).enabled, false);
  assert.equal(normalizeMorningSummaryConfig({ enabled: "no" }).enabled, false);
});
