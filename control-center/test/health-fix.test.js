import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { healthFixPlan, runHealthFix } from "../lib/health-fix.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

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

test("discord identity heals only when it is not current", () => {
  const current = healthFixPlan("discord", {
    discord: { present: true, state: "ACTIVE_VERIFIED_CURRENT", healBlocked: false },
  });
  assert.equal(current.action, "NONE");
  const calls = [];
  const result = runHealthFix({
    target: "discord",
    status: { discord: { present: true, state: "INSTALLED_PENDING_VERIFICATION" } },
    spawn(args) {
      calls.push(args);
      return { status: 0, stdout: "TOKEN=sk-hidden\nSELF_HEAL=PASS\n" };
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 1);
  assert.match(calls[0][0], /rick-discord-self-heal\.ps1$/);
  assert.equal(result.ok, true);
  assert.equal(result.action, "HEAL");
  assert.equal(result.note, "PASS");
  assert.equal(JSON.stringify(result).includes("hidden"), false);
});

test("a fresh gate poll is left alone and a stale poll probes once", () => {
  assert.equal(
    healthFixPlan("gate_poll", { gatePoll: { fresh: true, installed: true } }).action,
    "NONE",
  );
  const calls = [];
  const result = runHealthFix({
    target: "gate_poll",
    status: { gatePoll: { fresh: false, installed: true } },
    spawn(args) {
      calls.push(args[1]);
      return { status: 0, stdout: "RICK_GATES_REF_POLL=PASS\n" };
    },
  });
  assert.deepEqual(calls, ["-SkipAutoDispatch"]);
  assert.equal(result.action, "PROBE_ONCE");
  assert.equal(result.note, "PASS");
});

test("a missing poll installs the schedule and then probes", () => {
  const calls = [];
  const result = runHealthFix({
    target: "gate_poll",
    status: { gatePoll: { fresh: false, installed: false } },
    spawn(args) {
      calls.push(args[1]);
      const line =
        args[1] === "-InstallSchedule"
          ? "RICK_GATES_REF_POLL_SCHEDULE_INSTALLED=YES"
          : "RICK_GATES_REF_POLL=PASS";
      return { status: 0, stdout: `${line}\n` };
    },
  });
  assert.deepEqual(calls, ["-InstallSchedule", "-SkipAutoDispatch"]);
  assert.equal(result.action, "INSTALL_AND_PROBE");
  assert.equal(result.ok, true);
});

test("sync runs only when the runtime is stale", () => {
  assert.equal(healthFixPlan("sync", { sync: { status: "CURRENT" } }).action, "NONE");
  assert.equal(healthFixPlan("sync", { sync: { status: "UNKNOWN" } }).reason, "SYNC_UNKNOWN");
  const calls = [];
  const result = runHealthFix({
    target: "sync",
    status: { sync: { status: "STALE_RUNTIME" } },
    spawn(args) {
      calls.push(args);
      return { status: 0, stdout: "SYNC_RESULT = PASS\n" };
    },
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /rick-canonical-sync\.ps1$/);
  assert.equal(calls[0].length, 1);
  assert.equal(result.note, "PASS");
});

test("a stalled worker reconciles and an unknown target never spawns", () => {
  let spawned = false;
  const refused = runHealthFix({
    target: "../merge",
    spawn() {
      spawned = true;
      return { status: 0, stdout: "WORKER_RECONCILE=NONE\n" };
    },
  });
  assert.equal(spawned, false);
  assert.equal(refused.note, "UNKNOWN_TARGET");
  const result = runHealthFix({
    target: "workers",
    status: { workers: { stalled: 1, needsReconcile: false } },
    spawn(args) {
      assert.match(args[0], /rick-health-fix-workers\.ps1$/);
      return { status: 0, stdout: "API_KEY=sk-nope\nWORKER_RECONCILE=NONE\n" };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.action, "RECONCILE");
  assert.equal(result.note, "NONE");
  assert.equal(JSON.stringify(result).includes("sk-"), false);
});

test("the worker fix script is in the canonical sync archive and the Hermes pack", () => {
  const script = path.join(repoRoot, "scripts", "rick-health-fix-workers.ps1");
  assert.equal(fs.existsSync(script), true);
  const text = fs.readFileSync(script, "utf8");
  assert.match(text, /MERGE_AUTHORIZED=NO/);
  assert.match(text, /APPROVE_AUTHORIZED=NO/);
  assert.match(text, /WORKER_RECONCILE=/);
  const canon = fs.readFileSync(path.join(repoRoot, "scripts", "rick-canonical-sync.ps1"), "utf8");
  const pack = fs.readFileSync(path.join(repoRoot, "scripts", "sync-hermes.ps1"), "utf8");
  assert.match(canon, /scripts\/rick-health-fix-workers\.ps1/);
  assert.match(pack, /rick-health-fix-workers\.ps1/);
});
