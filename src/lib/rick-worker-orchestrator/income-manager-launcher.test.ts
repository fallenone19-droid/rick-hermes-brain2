import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  applyCleanLand,
  applyFailedLand,
  concurrencyBlockedReason,
  concurrencyHoldActive,
  defaultLauncherState,
  effectiveWorkerConcurrencyLimit,
  storedConcurrencyLimit,
} from "./income-manager-launcher";
import { CLEAN_LANDS_TO_RAISE_CONCURRENCY } from "@/lib/rick-multi-agent-completion/income-manager-wiring";

test("clean land streak raises concurrency at threshold", () => {
  let state = defaultLauncherState();
  for (let i = 0; i < CLEAN_LANDS_TO_RAISE_CONCURRENCY; i++) {
    state = applyCleanLand(state);
  }
  assert.equal(effectiveWorkerConcurrencyLimit(state, { daily: true, monthlySpend: true }), 2, "raised only when both caps are enforced");
  assert.equal(state.clean_land_streak, 0);
});

test("more than one worker needs both caps enforced, and the stored limit is then honoured up to the ceiling", () => {
  let state = defaultLauncherState();
  for (let i = 0; i < CLEAN_LANDS_TO_RAISE_CONCURRENCY * 2; i++) state = applyCleanLand(state);
  assert.ok(state.worker_concurrency_limit >= 2, "the stored limit may rise");
  assert.equal(concurrencyBlockedReason(), null, "both caps are enforced in code");
  assert.equal(effectiveWorkerConcurrencyLimit(state), Math.min(state.worker_concurrency_limit, 3));
  assert.match(String(concurrencyBlockedReason({ daily: true, monthlySpend: false })), /monthly spend cap is not enforced/);
  assert.equal(effectiveWorkerConcurrencyLimit(state, { daily: true, monthlySpend: false }), 1);
  assert.equal(effectiveWorkerConcurrencyLimit(state, { daily: false, monthlySpend: true }), 1);
});

test("a failed land resets the clean-land streak to 0", () => {
  let state = defaultLauncherState();
  for (let i = 0; i < 4; i++) state = applyCleanLand(state);
  assert.equal(state.clean_land_streak, 4);
  state = applyFailedLand(state);
  assert.equal(state.clean_land_streak, 0);
  for (let i = 0; i < 4; i++) state = applyCleanLand(state);
  assert.equal(state.worker_concurrency_limit, 1, "4 after a failure is not 5 in a row, so no raise");
});

test("the JS mirror used by Health has the same cap flags and the same answer", async () => {
  const ts = await import("./income-manager-launcher");
  const js = await import("../../../control-center/lib/income-manager-launcher.js");
  assert.equal(js.DAILY_LAUNCH_CAP_ENFORCED, ts.DAILY_LAUNCH_CAP_ENFORCED);
  assert.equal(js.MONTHLY_SPEND_CAP_ENFORCED, ts.MONTHLY_SPEND_CAP_ENFORCED);
  assert.equal(js.concurrencyBlockedReason(), ts.concurrencyBlockedReason());
});

test("record failed land persists a zero streak under temp path", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-launcher-fail-"));
  const prev = process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE;
  process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE = path.join(dir, "STATE.json");
  try {
    const m = await import("./income-manager-launcher");
    await m.recordCleanLand();
    await m.recordCleanLand();
    assert.equal(m.readLauncherConcurrencyStateSync().clean_land_streak, 2);
    await m.recordFailedLand();
    assert.equal(m.readLauncherConcurrencyStateSync().clean_land_streak, 0);
  } finally {
    if (prev === undefined) delete process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE;
    else process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("record clean land persists under temp path", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-launcher-"));
  const prev = process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE;
  process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE = path.join(dir, "STATE.json");
  try {
    const { recordCleanLand, readLauncherConcurrencyStateSync } = await import(
      "./income-manager-launcher"
    );
    await recordCleanLand();
    assert.equal(readLauncherConcurrencyStateSync().clean_land_streak, 1);
  } finally {
    if (prev === undefined) delete process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE;
    else process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const HOLD_NOW = new Date("2026-10-16T22:00:00.000Z");
const heldState = (over: Record<string, unknown> = {}) => ({ ...defaultLauncherState(HOLD_NOW), worker_concurrency_limit: 2, concurrency_hold_until: "2026-10-17T22:00:00.000Z", concurrency_hold_reason: "first 24 hours after the quality audit", ...over });

test("a hold keeps the limit at 1 whatever the stored limit says, until its time is up", () => {
  const s = heldState();
  assert.equal(concurrencyHoldActive(s, HOLD_NOW), true);
  assert.equal(effectiveWorkerConcurrencyLimit(s, undefined, HOLD_NOW), 1);
  assert.equal(effectiveWorkerConcurrencyLimit(s, undefined, new Date("2026-10-17T21:59:59.000Z")), 1);
  assert.equal(concurrencyHoldActive(s, new Date("2026-10-17T22:00:01.000Z")), false);
  assert.equal(effectiveWorkerConcurrencyLimit(s, undefined, new Date("2026-10-17T22:00:01.000Z")), 2, "after the hold the stored limit applies");
  assert.equal(effectiveWorkerConcurrencyLimit({ ...s, concurrency_hold_until: null }, undefined, HOLD_NOW), 2);
  assert.equal(effectiveWorkerConcurrencyLimit({ ...s, concurrency_hold_until: "garbage" }, undefined, HOLD_NOW), 2, "an unreadable hold is not a hold");
});

test("clean landings do not raise the limit during a hold, or ever when auto_raise is false", () => {
  let held = heldState({ worker_concurrency_limit: 1 });
  for (let i = 0; i < CLEAN_LANDS_TO_RAISE_CONCURRENCY * 3; i++) held = applyCleanLand(held, HOLD_NOW);
  assert.equal(held.worker_concurrency_limit, 1, "no raise during the hold");
  let manual = heldState({ worker_concurrency_limit: 1, concurrency_hold_until: null, auto_raise: false });
  for (let i = 0; i < CLEAN_LANDS_TO_RAISE_CONCURRENCY * 3; i++) manual = applyCleanLand(manual, HOLD_NOW);
  assert.equal(manual.worker_concurrency_limit, 1, "auto_raise false: only a person raises it");
  // control: with no hold and auto_raise on, the old behaviour is unchanged
  let free = heldState({ worker_concurrency_limit: 1, concurrency_hold_until: null });
  for (let i = 0; i < CLEAN_LANDS_TO_RAISE_CONCURRENCY; i++) free = applyCleanLand(free, HOLD_NOW);
  assert.equal(free.worker_concurrency_limit, 2);
});

test("the stored hold and auto_raise survive a read, and the Command Center copy reads them the same way", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hold-"));
  try {
    const file = path.join(dir, "STATE.json");
    fs.writeFileSync(file, JSON.stringify({ version: 1, worker_concurrency_limit: 2, clean_land_streak: 3, daily_launch_cap: 3, spend_cap_usd: 60, concurrency_hold_until: "2026-10-17T22:00:00.000Z", concurrency_hold_reason: "first 24 hours", auto_raise: false, updated_at: "2026-10-16T22:00:00.000Z" }));
    const { readLauncherConcurrencyStateSync } = await import("./income-manager-launcher");
    const ts = readLauncherConcurrencyStateSync({ RICK_INCOME_MANAGER_LAUNCHER_STATE: file } as never);
    const js = (await import("../../../control-center/lib/income-manager-launcher.js")).readLauncherConcurrencyState({ RICK_INCOME_MANAGER_LAUNCHER_STATE: file });
    for (const st of [ts, js]) {
      assert.equal(st.concurrency_hold_until, "2026-10-17T22:00:00.000Z");
      assert.equal(st.concurrency_hold_reason, "first 24 hours");
      assert.equal(st.auto_raise, false);
    }
    const jsMod = await import("../../../control-center/lib/income-manager-launcher.js");
    assert.equal(jsMod.effectiveWorkerConcurrencyLimit(js, undefined, HOLD_NOW), 1);
    assert.equal(jsMod.concurrencyHoldActive(js, HOLD_NOW), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the no-limit test: two workers at once for 24 hours, one after it ends or when a backstop cuts it", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-test-mode-"));
  const prev = { f: process.env.RICK_TEST_MODE_FILE, h: process.env.HERMES_HOME };
  try {
    process.env.HERMES_HOME = dir;
    process.env.RICK_TEST_MODE_FILE = path.join(dir, "RICK_TEST_MODE.json");
    const state = defaultLauncherState();
    const start = new Date("2026-10-18T14:30:00Z");
    fs.writeFileSync(process.env.RICK_TEST_MODE_FILE, JSON.stringify({ started_at: start.toISOString(), hours: 24, workers: 2 }));
    assert.equal(effectiveWorkerConcurrencyLimit(state, undefined, new Date(start.getTime() + 3_600_000)), 2);
    assert.equal(effectiveWorkerConcurrencyLimit(state, undefined, new Date(start.getTime() + 25 * 3_600_000)), 1, "over: back to the normal limit");
    fs.mkdirSync(path.join(dir, "rick-test"));
    fs.writeFileSync(path.join(dir, "rick-test", "BACKSTOP.json"), JSON.stringify({ workers_cap: 1, reason: "Claude Max" }));
    assert.equal(effectiveWorkerConcurrencyLimit(state, undefined, new Date(start.getTime() + 3_600_000)), 1, "a backstop cuts it to one");
  } finally {
    for (const [k, v] of [["RICK_TEST_MODE_FILE", prev.f], ["HERMES_HOME", prev.h]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the test's two workers are never saved: a clean land during the test keeps the stored limit, and a hold still wins", async () => {
  const fsm = await import("node:fs");
  const osm = await import("node:os");
  const pathm = await import("node:path");
  const dir = fsm.mkdtempSync(pathm.join(osm.tmpdir(), "rick-test-mode2-"));
  const prev = { f: process.env.RICK_TEST_MODE_FILE, h: process.env.HERMES_HOME };
  try {
    process.env.HERMES_HOME = dir;
    process.env.RICK_TEST_MODE_FILE = pathm.join(dir, "RICK_TEST_MODE.json");
    const start = new Date("2026-10-18T14:30:00Z");
    const during = new Date(start.getTime() + 3_600_000);
    fsm.writeFileSync(process.env.RICK_TEST_MODE_FILE, JSON.stringify({ started_at: start.toISOString(), hours: 24, workers: 2 }));
    const state = defaultLauncherState();
    assert.equal(effectiveWorkerConcurrencyLimit(state, undefined, during), 2);
    const landed = applyCleanLand(state, during);
    assert.equal(landed.worker_concurrency_limit, 1, "the saved limit is still one: after the 24 hours Rick is back to it");
    assert.equal(storedConcurrencyLimit(landed, undefined, during), 1);
    const held = { ...state, concurrency_hold_until: new Date(during.getTime() + 3_600_000).toISOString(), concurrency_hold_reason: "failed lands" };
    assert.equal(effectiveWorkerConcurrencyLimit(held, undefined, during), 1, "a hold keeps one worker even during the test");
  } finally {
    for (const [k, v] of [["RICK_TEST_MODE_FILE", prev.f], ["HERMES_HOME", prev.h]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fsm.rmSync(dir, { recursive: true, force: true });
  }
});

test("the JS mirror shows the same worker limit as the code that launches, during and after the test, with a hold and with a backstop", async () => {
  const ts = await import("./income-manager-launcher");
  const js = await import("../../../control-center/lib/income-manager-launcher.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-mirror-"));
  const prev = { f: process.env.RICK_TEST_MODE_FILE, h: process.env.HERMES_HOME };
  try {
    process.env.HERMES_HOME = dir;
    process.env.RICK_TEST_MODE_FILE = path.join(dir, "RICK_TEST_MODE.json");
    const start = new Date("2026-10-18T14:30:00Z");
    const during = new Date(start.getTime() + 3_600_000);
    const after = new Date(start.getTime() + 25 * 3_600_000);
    const state = ts.defaultLauncherState();
    fs.writeFileSync(process.env.RICK_TEST_MODE_FILE, JSON.stringify({ started_at: start.toISOString(), hours: 24, workers: 2 }));
    assert.equal(js.effectiveWorkerConcurrencyLimit(state, undefined, during), 2);
    assert.equal(js.effectiveWorkerConcurrencyLimit(state, undefined, during), ts.effectiveWorkerConcurrencyLimit(state, undefined, during));
    assert.equal(js.effectiveWorkerConcurrencyLimit(state, undefined, after), ts.effectiveWorkerConcurrencyLimit(state, undefined, after));
    const held = { ...state, concurrency_hold_until: new Date(during.getTime() + 3_600_000).toISOString() };
    assert.equal(js.effectiveWorkerConcurrencyLimit(held, undefined, during), 1);
    fs.mkdirSync(path.join(dir, "rick-test"));
    fs.writeFileSync(path.join(dir, "rick-test", "BACKSTOP.json"), JSON.stringify({ workers_cap: 1 }));
    assert.equal(js.effectiveWorkerConcurrencyLimit(state, undefined, during), 1);
    assert.equal(ts.effectiveWorkerConcurrencyLimit(state, undefined, during), 1);
  } finally {
    for (const [k, v] of [["RICK_TEST_MODE_FILE", prev.f], ["HERMES_HOME", prev.h]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
