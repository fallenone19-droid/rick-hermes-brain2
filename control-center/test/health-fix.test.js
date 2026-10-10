import assert from "node:assert/strict";
import test from "node:test";
import { healthFixPlan, runHealthFix } from "../lib/health-fix.js";

test("an up listener needs no fix", () => {
  const plan = healthFixPlan({ installed: true, listening: true });
  assert.equal(plan.action, "NONE");
  let spawned = false;
  const result = runHealthFix({
    status: { installed: true, listening: true },
    spawn() {
      spawned = true;
      return { status: 0, stdout: "" };
    },
  });
  assert.equal(spawned, false);
  assert.equal(result.ok, true);
  assert.equal(result.note, "LISTENER_UP");
});

test("a down listener probes once", () => {
  const calls = [];
  const result = runHealthFix({
    status: { installed: true, listening: false },
    spawn(args) {
      calls.push(args);
      return {
        status: 0,
        stdout: "OLLAMA_API_KEY=hidden\nCC_KEEPALIVE_NOTE=STARTED\n",
      };
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1], "-Once");
  assert.equal(result.ok, true);
  assert.equal(result.action, "PROBE_ONCE");
  assert.equal(result.note, "STARTED");
  assert.equal(JSON.stringify(result).includes("hidden"), false);
});

test("a missing task installs then probes", () => {
  const calls = [];
  const result = runHealthFix({
    status: { installed: false, listening: false },
    spawn(args) {
      calls.push(args[1]);
      const note = args[1] === "-Once" ? "LISTENER_UP" : "IGNORED";
      return { status: 0, stdout: `CC_KEEPALIVE_NOTE=${note}\n` };
    },
  });
  assert.deepEqual(calls, ["-InstallSchedule", "-Once"]);
  assert.equal(result.action, "INSTALL_AND_PROBE");
  assert.equal(result.listening, true);
});

test("a failed probe does not claim the listener is up", () => {
  const result = runHealthFix({
    status: { installed: true, listening: false },
    spawn() {
      return { status: 2, stdout: "CC_KEEPALIVE_NOTE=STARTED\n" };
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.note, "START_FAILED");
  assert.equal(result.listening, false);
});
