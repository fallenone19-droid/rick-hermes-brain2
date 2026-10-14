import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { livePortRefusal } from "../lib/live-port-guard.js";

test("a test run or a temp data folder may not use port 8788", () => {
  assert.match(livePortRefusal({ RICK_TEST_RUN: "1" }), /test run/);
  assert.match(livePortRefusal({ PORT: "8788", CONTROL_CENTER_DATA_DIR: "/tmp/cc-rig-1" }), /temp folder/);
  assert.match(livePortRefusal({ CONTROL_CENTER_DATA_DIR: path.join(os.tmpdir(), "x") }), /temp folder/); // PORT unset falls back to 8788
});

test("other ports and the real data folder are allowed", () => {
  assert.equal(livePortRefusal({ RICK_TEST_RUN: "1", PORT: "8802" }), "");
  assert.equal(livePortRefusal({ PORT: "8812", CONTROL_CENTER_DATA_DIR: "/tmp/x" }), "");
  assert.equal(livePortRefusal({ PORT: "8788", CONTROL_CENTER_DATA_DIR: "/home/omni/rick-canonical-runtime/control-center/data" }), "");
  assert.equal(livePortRefusal({}), "");
});

test("server.js exits with a clear message instead of binding 8788 in a test run", () => {
  const server = path.join(path.dirname(fileURLToPath(import.meta.url)), "../server.js");
  const r = spawnSync(process.execPath, ["--no-warnings", server], {
    env: { ...process.env, RICK_TEST_RUN: "1", PORT: "8788", CONTROL_CENTER_DATA_DIR: path.join(os.tmpdir(), "cc-guard-test-never-created") },
    encoding: "utf8",
    timeout: 20000,
  });
  assert.equal(r.status, 3);
  assert.match(r.stderr, /Refusing to start on port 8788/);
});
