import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  applyCleanLand,
  defaultLauncherState,
  effectiveWorkerConcurrencyLimit,
} from "./income-manager-launcher";
import { CLEAN_LANDS_TO_RAISE_CONCURRENCY } from "@/lib/rick-multi-agent-completion/income-manager-wiring";

test("clean land streak raises concurrency at threshold", () => {
  let state = defaultLauncherState();
  for (let i = 0; i < CLEAN_LANDS_TO_RAISE_CONCURRENCY; i++) {
    state = applyCleanLand(state);
  }
  assert.equal(effectiveWorkerConcurrencyLimit(state), 2);
  assert.equal(state.clean_land_streak, 0);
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
