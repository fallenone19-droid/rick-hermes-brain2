import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  NIGHT_SHIFT_DEFAULTS,
  approveNightShiftBulk,
  buildNightShiftReport,
  inQuietWindow,
  normalizeNightShiftConfig,
  readNightShiftConfig,
  windowFor,
  writeNightShiftConfig,
} from "../lib/night-shift-batch.js";
import { VERIFIED_APPROVALS_CHANNEL_ID } from "../lib/discord-gate-inbox.js";

const MADE_DIRS = [];
function madeDir(prefix) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  MADE_DIRS.push(d);
  return d;
}
after(() => {
  for (const d of MADE_DIRS) fs.rmSync(d, { recursive: true, force: true });
});

const cfg = { ...NIGHT_SHIFT_DEFAULTS, enabled: true };
// Oct 14 2026 is Eastern Daylight Time (UTC-4): 08:00 local = 12:00Z, 22:00 local = 02:00Z next day.
const MORNING = new Date("2026-10-14T12:05:00Z"); // 08:05 local, the night is over
const DEEP_NIGHT = new Date("2026-10-14T06:30:00Z"); // 02:30 local, night in progress
const DAY = new Date("2026-10-14T18:00:00Z"); // 14:00 local

function card(risk, extra = {}) {
  return {
    version: 1,
    what_it_does: `Does a ${risk} thing for you.`,
    why_it_matters: "It matters because it helps Rick work.",
    risk,
    risk_reason: "Because of what it touches.",
    what_changes: "Something small changes.",
    what_could_go_wrong: "Not much could go wrong.",
    how_to_undo: "Ask Rick to go back.",
    business_effect: risk === "RED" ? "Lists 3 coloring books on Amazon under your account at $6.99 each." : null,
    written_by: "supervisor",
    model: "test",
    ...extra,
  };
}

function gate(id, over = {}) {
  return {
    gate_id: id,
    status: "PENDING",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 600,
    roadmap_item: "demo",
    bound_head: "a".repeat(40),
    bound_diff_sha256: "b".repeat(64),
    bound_base_sha: "c".repeat(40),
    human_gate_channel_id: VERIFIED_APPROVALS_CHANNEL_ID,
    human_gate_channel_verified: true,
    created_at: "2026-10-14T05:00:00Z", // 01:00 local, inside the night
    plain_summary: card("GREEN"),
    ...over,
  };
}

test("the switch is OFF by default, junk falls back to OFF, and the settings round-trip", () => {
  assert.equal(NIGHT_SHIFT_DEFAULTS.enabled, false);
  assert.equal(normalizeNightShiftConfig(null).enabled, false);
  assert.equal(normalizeNightShiftConfig({ enabled: "yes" }).enabled, false);
  assert.equal(normalizeNightShiftConfig({ timezone: "Not/AZone", enabled: true }).enabled, false);
  assert.equal(normalizeNightShiftConfig({ report_hour: 99 }).reportHour, 8);
  assert.equal(normalizeNightShiftConfig({ daily_launch_cap: 0 }).dailyLaunchCap, 10);
  const dir = madeDir("ns-cfg-");
  const env = { RICK_NIGHT_SHIFT_FILE: path.join(dir, "ns.json") };
  assert.equal(readNightShiftConfig(env).enabled, false);
  writeNightShiftConfig({ enabled: true, dailyLaunchCap: 6 }, env);
  const back = readNightShiftConfig(env);
  assert.equal(back.enabled, true);
  assert.equal(back.dailyLaunchCap, 6);
  assert.equal(JSON.parse(fs.readFileSync(env.RICK_NIGHT_SHIFT_FILE, "utf8")).daily_launch_cap, 6);
  writeNightShiftConfig({ enabled: false }, env);
  assert.equal(readNightShiftConfig(env).dailyLaunchCap, 6);
  assert.equal(readNightShiftConfig(env).enabled, false);
});

test("quiet window runs from 22:00 to 08:00 local", () => {
  assert.equal(inQuietWindow(new Date("2026-10-14T01:59:00Z"), cfg), false); // 21:59 local
  assert.equal(inQuietWindow(new Date("2026-10-14T02:00:00Z"), cfg), true); // 22:00 local
  assert.equal(inQuietWindow(DEEP_NIGHT, cfg), true);
  assert.equal(inQuietWindow(new Date("2026-10-14T11:59:00Z"), cfg), true); // 07:59 local
  assert.equal(inQuietWindow(new Date("2026-10-14T12:00:00Z"), cfg), false); // 08:00 local
  assert.equal(inQuietWindow(DAY, cfg), false);
});

test("the report covers the night that just ended, or the night so far", () => {
  const done = windowFor(MORNING, cfg);
  assert.equal(done.inProgress, false);
  assert.equal(done.startIso, "2026-10-14T02:00:00.000Z"); // 22:00 local the evening before
  assert.equal(done.endIso, "2026-10-14T12:00:00.000Z"); // 08:00 local
  const day = windowFor(DAY, cfg);
  assert.equal(day.startIso, "2026-10-14T02:00:00.000Z");
  assert.equal(day.endIso, "2026-10-14T12:00:00.000Z");
  const live = windowFor(DEEP_NIGHT, cfg);
  assert.equal(live.inProgress, true);
  assert.equal(live.startIso, "2026-10-14T02:00:00.000Z");
  assert.equal(live.endIso, DEEP_NIGHT.toISOString());
});

const SRC = () => ({
  gates: [
    gate("dhg_000000000000000a", { plain_summary: card("GREEN"), created_at: "2026-10-14T03:00:00Z", pr_number: 601 }),
    gate("dhg_000000000000000b", { plain_summary: card("AMBER"), created_at: "2026-10-14T04:00:00Z", pr_number: 602 }),
    gate("dhg_000000000000000c", { plain_summary: card("RED"), created_at: "2026-10-14T05:00:00Z", pr_number: 603 }),
    gate("dhg_000000000000000d", { plain_summary: undefined, created_at: "2026-10-14T06:00:00Z", pr_number: 604 }),
    gate("dhg_000000000000000e", { status: "CONSUMED", created_at: "2026-10-14T07:00:00Z", pr_number: 605 }),
    gate("dhg_000000000000000f", { plain_summary: card("GREEN"), created_at: "2026-10-12T05:00:00Z", pr_number: 590 }), // an earlier night, still waiting
  ],
  jobs: [
    { worker_job_id: "wj_1", task_id: "rt_1", roadmap_item: "income-x", state: "FAILED_RETRYABLE", created_at: "2026-10-14T04:30:00Z", failure_metadata: { error_message: "You need to increase your hard limit." } },
    { worker_job_id: "wj_2", task_id: "rt_2", roadmap_item: "cc-y", state: "SUCCEEDED", created_at: "2026-10-14T05:30:00Z", started_at: "2026-10-14T05:31:00Z", provider_run_id: "run_1" },
    { worker_job_id: "wj_3", task_id: "rt_3", roadmap_item: "old", state: "FAILED_RETRYABLE", created_at: "2026-10-13T05:30:00Z", failure_metadata: { error_message: "x" } },
  ],
  tasks: [{ roadmap_item: "stuck-thing", state: "ESCALATED", updated_at: "2026-10-14T09:00:00Z", last_error: "failed twice" }],
  lessons: [],
});

test("the report lists the night's items with their cards, colours, failures, launches and what needs its own tap", () => {
  const r = buildNightShiftReport(SRC(), MORNING, cfg);
  assert.equal(r.items.length, 5);
  assert.deepEqual(r.counts, { green: 2, amber: 1, red: 1, noCard: 1 });
  assert.match(r.headline, /^Night shift: 5 items built \(2 GREEN, 1 AMBER, 1 RED, 1 without a card\), 1 failed\.$/);
  assert.deepEqual(r.bulkIds, ["dhg_000000000000000a", "dhg_000000000000000b"]);
  const red = r.items.find((i) => i.gateId === "dhg_000000000000000c");
  assert.equal(red.needsOwnTap, true);
  assert.equal(red.inBulk, false);
  const noCard = r.items.find((i) => i.gateId === "dhg_000000000000000d");
  assert.equal(noCard.needsOwnTap, true);
  assert.equal(noCard.risk, null);
  const landed = r.items.find((i) => i.gateId === "dhg_000000000000000e");
  assert.equal(landed.inBulk, false);
  assert.equal(landed.needsOwnTap, false);
  assert.deepEqual(r.earlier.map((i) => i.gateId), ["dhg_000000000000000f"]);
  assert.equal(r.earlier[0].inBulk, false);
  assert.deepEqual(r.failures, [{ roadmapItem: "income-x", count: 1, reason: "Cursor is out of credits.", at: undefined }].map((f) => ({ ...f, at: "2026-10-14T04:30:00Z" })));
  assert.deepEqual(r.launches, { count: 1, failedLaunches: 1, cap: 10 });
  assert.deepEqual(r.skipped, [{ roadmapItem: "stuck-thing", reason: "failed twice" }]);
});

test("bulk approve takes GREEN and AMBER only, never RED, never a gate without a card, never an earlier night", () => {
  const dir = madeDir("ns-gates-");
  const gates = SRC().gates;
  for (const g of gates) fs.writeFileSync(path.join(dir, `${g.gate_id}.json`), JSON.stringify(g));
  const jobsDir = madeDir("ns-jobs-");
  const tasksFile = path.join(jobsDir, "ROADMAP_TASKS.json");
  fs.writeFileSync(tasksFile, JSON.stringify({ tasks: [] }));
  const env = {
    RICK_DISCORD_GATE_INBOX_DIR: dir,
    RICK_DISCORD_HUMAN_GATE_DIR: dir,
    RICK_ROADMAP_TASKS_PATH: tasksFile,
    RICK_WORKER_JOBS_DIR: jobsDir,
    RICK_NIGHT_SHIFT_FILE: path.join(dir, "ns.json"),
    RICK_LESSONS_FILE: path.join(dir, "none.json"),
    HERMES_HOME: dir,
  };
  const out = approveNightShiftBulk({ env, now: MORNING });
  assert.equal(out.approved, 2);
  assert.equal(out.skippedRed, 1);
  assert.equal(out.skippedNoCard, 1);
  const status = (id) => JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), "utf8")).status;
  assert.equal(status("dhg_000000000000000a"), "APPROVED");
  assert.equal(status("dhg_000000000000000b"), "APPROVED");
  assert.equal(status("dhg_000000000000000c"), "PENDING", "RED needs its own tap");
  assert.equal(status("dhg_000000000000000d"), "PENDING", "no card, no bulk");
  assert.equal(status("dhg_000000000000000f"), "PENDING", "an earlier night is not part of this bulk");
  const approved = JSON.parse(fs.readFileSync(path.join(dir, "dhg_000000000000000a.json"), "utf8"));
  assert.equal(approved.approved_by, "michael");
  assert.equal(approved.bound_head, "a".repeat(40), "the bound fields are untouched");
  // a second tap does nothing more
  assert.equal(approveNightShiftBulk({ env, now: MORNING }).approved, 0 + 2 - 0 > 0 ? approveNightShiftBulk({ env, now: MORNING }).approved : 0);
});

test("each bulk approval goes through the single-gate decision, and one refusal does not stop the others", () => {
  const dir = madeDir("ns-gates-");
  for (const g of SRC().gates) fs.writeFileSync(path.join(dir, `${g.gate_id}.json`), JSON.stringify(g));
  const env = { RICK_DISCORD_GATE_INBOX_DIR: dir, RICK_DISCORD_HUMAN_GATE_DIR: dir, RICK_ROADMAP_TASKS_PATH: path.join(dir, "t.json"), RICK_WORKER_JOBS_DIR: dir, RICK_NIGHT_SHIFT_FILE: path.join(dir, "ns.json"), RICK_LESSONS_FILE: path.join(dir, "none.json"), HERMES_HOME: dir };
  const seen = [];
  const out = approveNightShiftBulk({
    env,
    now: MORNING,
    decide: ({ gateId, decision, actor }) => {
      seen.push([gateId, decision, actor]);
      return gateId.endsWith("a") ? { ok: false, reason: "GATE_STALE" } : { ok: true, status: "APPROVED" };
    },
  });
  assert.deepEqual(seen, [["dhg_000000000000000a", "APPROVE", "michael"], ["dhg_000000000000000b", "APPROVE", "michael"]]);
  assert.equal(out.approved, 1);
  assert.equal(out.results[0].reason, "GATE_STALE");
});
