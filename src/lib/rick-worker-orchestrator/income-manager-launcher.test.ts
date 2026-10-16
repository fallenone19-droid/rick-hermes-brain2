import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  applyCleanLand,
  applyFailedLand,
  concurrencyBlockedReason,
  defaultLauncherState,
  effectiveWorkerConcurrencyLimit,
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
