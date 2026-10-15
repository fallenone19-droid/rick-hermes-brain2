import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  toBursts,
  michaelMinutesByDay,
  michaelTimeLine,
  gateDecisionTimes,
  recordMichaelActivity,
  readActivityTimes,
  currentMichaelTime,
} from "../lib/michael-time.js";
import { loadTheme } from "../lib/theme.js";
import { buildHomeModel } from "../lib/home-data.js";
import { buildNightShiftReport } from "../lib/night-shift-batch.js";

const NOW = new Date("2026-10-15T20:00:00.000Z"); // 16:00 in Indianapolis (EDT)
const at = (hhmm, day = "2026-10-15") => `${day}T${hhmm}:00.000Z`;
const MIN = 60_000;

test("a lone event counts one minute", () => {
  const b = toBursts([at("15:00")]);
  assert.equal(b.length, 1);
  assert.equal(b[0].ms, MIN);
});

test("events within 10 minutes of each other are one burst; a longer gap starts a new one", () => {
  const b = toBursts([at("15:00"), at("15:08"), at("15:17"), at("15:28"), at("15:29")]);
  assert.deepEqual(b.map((x) => x.ms / MIN), [17, 1 + 0]);
  assert.equal(toBursts([at("15:00"), at("15:11")]).length, 2);
  assert.equal(toBursts([at("15:00"), at("15:10")]).length, 1);
});

test("duplicates and bad timestamps are ignored", () => {
  assert.equal(toBursts([at("15:00"), at("15:00"), "nope", null, undefined]).length, 1);
  assert.deepEqual(toBursts([]), []);
});

test("minutes per day: seven days, oldest first, today last, burst belongs to the day it started", () => {
  const times = [
    at("15:00"), at("15:05"), // 5 min today
    at("14:00", "2026-10-14"), // 1 min yesterday
    at("23:55", "2026-10-14"), at("00:05", "2026-10-15"), // starts 19:55 local on the 14th: 10 min, counted on the 14th
  ];
  const m = michaelMinutesByDay(times, NOW);
  assert.equal(m.days.length, 7);
  assert.equal(m.days[6].day, "2026-10-15");
  assert.equal(m.today, 5);
  assert.equal(m.yesterday, 11);
  assert.equal(m.avg7, Math.round(16 / 7));
});

test("local day uses the timezone, not UTC", () => {
  // 02:30Z on the 15th is 22:30 on the 14th in Indianapolis
  const m = michaelMinutesByDay([at("02:30")], NOW);
  assert.equal(m.today, 0);
  assert.equal(m.yesterday, 1);
});

test("no events: all zeros, plain line", () => {
  const m = michaelMinutesByDay([], NOW);
  assert.equal(m.today, 0);
  assert.match(michaelTimeLine(m), /0 min today, 0 yesterday, 0 min\/day over the last 7 days \(today is at average\)/);
});

test("gate approvals and denials are Michael events", () => {
  const t = gateDecisionTimes([
    { approved_at: at("15:00") },
    { denied_at: at("15:02"), approved_at: null },
    { status: "PENDING" },
    null,
  ]);
  assert.deepEqual(t, [at("15:00"), at("15:02")]);
});

test("the activity log keeps only timestamps, throttles to one every 30 seconds, and never throws", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "mt-test-"));
  try {
    const env = { RICK_MICHAEL_ACTIVITY_FILE: path.join(dir, "a.jsonl") };
    const t0 = new Date("2026-10-15T15:00:00.000Z");
    assert.equal(recordMichaelActivity(env, t0), true);
    assert.equal(recordMichaelActivity(env, new Date(t0.getTime() + 10_000)), false);
    assert.equal(recordMichaelActivity(env, new Date(t0.getTime() + 40_000)), true);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(env.RICK_MICHAEL_ACTIVITY_FILE, "utf8").split("\n")[0])), ["at"]);
    assert.equal(readActivityTimes(env).length, 2);
    const bad = { RICK_MICHAEL_ACTIVITY_FILE: path.join(dir, "missing", "dir", "a.jsonl") };
    assert.equal(recordMichaelActivity(bad, new Date(t0.getTime() + 999_000)), false);
    assert.deepEqual(readActivityTimes(bad), []);
    assert.equal(existsSync(path.join(dir, "missing")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("currentMichaelTime joins gate decisions and the activity log", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "mt-test-"));
  try {
    const env = { RICK_MICHAEL_ACTIVITY_FILE: path.join(dir, "a.jsonl") };
    recordMichaelActivity(env, new Date(at("15:03")));
    const m = currentMichaelTime(env, [{ approved_at: at("15:00") }], NOW);
    assert.equal(m.today, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const BASE = { theme: loadTheme({}), agents: [], tasks: [], jobs: [], gates: [], passes: [], doctorLog: [], statusEvents: [], heartbeat: null, worker: { active: null, queued: [] } };

test("Home shows the tile with today's minutes and a 7-day sparkline; missing data shows a dash", () => {
  const m = michaelMinutesByDay([at("15:00"), at("15:05")], NOW);
  const withData = buildHomeModel({ ...BASE, michaelTime: m }, NOW);
  const tile = withData.kpis.find((k) => k.id === "michael-time");
  assert.equal(tile.value, "5");
  assert.equal(tile.spark.length, 7);
  assert.match(tile.sub, /min\/day over 7 days/);
  const without = buildHomeModel(BASE, NOW);
  assert.equal(without.kpis.find((k) => k.id === "michael-time").value, "—");
});

test("the night-shift report carries the Michael-time numbers", () => {
  const m = michaelMinutesByDay([at("15:00")], NOW);
  const r = buildNightShiftReport({ gates: [], jobs: [], tasks: [], michaelTime: m }, NOW, { enabled: true, dailyLaunchCap: 10, quietStartHour: 22, reportHour: 8, timeZone: "UTC" });
  assert.equal(r.michaelTime.today, 1);
});
