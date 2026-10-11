import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readKillSwitch, writeKillSwitch } from "../lib/kill-switch.js";

describe("kill switch", () => {
  it("stops and restarts from the same file", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "rick-kill-"));
    const env = { RICK_KILL_SWITCH_FILE: path.join(dir, "RICK_KILL_SWITCH.json") };
    assert.equal(readKillSwitch(env), false);
    writeKillSwitch(true, env);
    assert.equal(readKillSwitch(env), true);
    writeKillSwitch(false, env);
    assert.equal(readKillSwitch(env), false);
  });
});
