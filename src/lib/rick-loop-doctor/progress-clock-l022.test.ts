/**
 * L-022: the progress timer counted a stuck job as progress. Progress is a land, an approval, a gate published or a worker launched; a job that is merely RUNNING
 * (or merely exists, or failed) never moves the clock. Locked three ways: the gate reader, the idle check, and a scan of every place the doctor sets the clock.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { progressFromGates } from "./roadmap-inbox";
import { checkIdle, type LoopContext } from "./next-action";

const T0 = "2026-10-19T10:00:00.000Z";

test("progressFromGates moves the clock only on an approval or a land, never on a gate that is merely created, pending or updated", () => {
  const pending = { gate_id: "g1", status: "PENDING", created_at: "2026-10-19T11:00:00.000Z", updated_at: "2026-10-19T11:30:00.000Z" };
  assert.equal(progressFromGates([pending], T0), T0);
  assert.equal(progressFromGates([{ ...pending, approved_at: "2026-10-19T11:10:00.000Z" }], T0), "2026-10-19T11:10:00.000Z");
  assert.equal(progressFromGates([{ ...pending, consumed_at: "2026-10-19T11:20:00.000Z" }], T0), "2026-10-19T11:20:00.000Z");
  assert.equal(progressFromGates([{ ...pending, approved_at: "not a time" }], T0), T0, "a garbage time is ignored");
  assert.equal(progressFromGates([{ approved_at: "2026-10-19T09:00:00.000Z" }], T0), T0, "an older approval never moves the clock back");
});

test("a RUNNING job does not make the loop look idle-free forever: with no running job and ready work, 30 quiet minutes is idle", () => {
  const ctx = { nightShiftNow: false } as unknown as LoopContext;
  const now = new Date("2026-10-19T12:00:00.000Z");
  const ready = [{ task_id: "t", roadmap_item: "r", state: "READY" }];
  const idle = checkIdle({ tasks: ready, jobs: [], lastProgressAt: T0, now, ctx });
  assert.equal(idle.idle, true, "no job, ready work, two quiet hours: idle");
  const running = checkIdle({ tasks: ready, jobs: [{ id: "j", roadmap_item: "r", state: "RUNNING" }], lastProgressAt: T0, now, ctx });
  assert.equal(running.idle, false, "a job that is running is working, not idle (the timer itself is not touched)");
});

test("every place the doctor sets lastProgressAt is a land, approval, published gate, pick-up or launch (a new place must be added here on purpose)", () => {
  const file = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "..", "..", "scripts", "rick-loop-doctor.mts");
  const lines = fs.readFileSync(file, "utf8").split("\n");
  const markers = ["result.pickedUp", "settleAwaitingGate", "describeCarryOver", "after clearing the stale handoff key", "already has a gate", "grokMsg"];
  const sets = lines.map((l, i) => ({ l, i })).filter((x) => /state\.lastProgressAt = now\.toISOString\(\)/.test(x.l));
  assert.ok(sets.length >= 6, `expected the known places, found ${sets.length}`);
  for (const s of sets) {
    const context = lines.slice(Math.max(0, s.i - 8), s.i + 1).join("\n");
    const init = /if \(!state\.lastProgressAt\)/.test(s.l);
    assert.ok(init || markers.some((m) => context.includes(m)), `line ${s.i + 1} sets the progress clock outside a known progress event; L-022: a running job is not progress`);
    assert.ok(init || !/runStatus|state === "RUNNING"|job\.state/.test(context), `line ${s.i + 1} ties progress to a job's state (L-022)`);
  }
});
