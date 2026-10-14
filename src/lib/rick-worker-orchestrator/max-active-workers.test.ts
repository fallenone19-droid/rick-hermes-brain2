import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { effectiveMaxActiveWorkers, RICK_MAX_ACTIVE_WORKERS } from "./scheduler";

test("launcher concurrency starts at one", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-launcher-"));
  const prev = process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE;
  process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE = path.join(dir, "STATE.json");
  try {
    assert.equal(RICK_MAX_ACTIVE_WORKERS, 3);
    assert.equal(effectiveMaxActiveWorkers(), 1);
    assert.equal(effectiveMaxActiveWorkers(8), 1);
    assert.equal(effectiveMaxActiveWorkers(0), 1);
  } finally {
    if (prev === undefined) delete process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE;
    else process.env.RICK_INCOME_MANAGER_LAUNCHER_STATE = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
