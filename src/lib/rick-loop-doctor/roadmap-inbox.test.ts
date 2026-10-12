import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { entryProblem, isNewEntry, listPosition, pickUpInbox, planPriority, progressFromGates, type InboxEntry, type InboxTask } from "./roadmap-inbox";

const NOW = new Date("2026-10-12T23:30:00.000Z");
const task = (item: string, priority: number, state = "READY"): InboxTask => ({ task_id: `rt_${item}`, roadmap_item: item, title: item, state, priority });
const entry = (over: Partial<InboxEntry> = {}): InboxEntry => ({
  id: "ri_aaaaaa111111",
  title: "Check the nightly backup",
  description: "Read the log",
  position: { mode: "bottom" },
  added_by: "michael",
  added_at: "2026-10-12T23:00:00.000Z",
  status: "new",
  picked_up_at: null,
  task_id: null,
  ...over,
});
const base = () => [task("run", 99, "RUNNING"), task("a", 10), task("b", 20), task("c", 30), task("blocked", 5, "BLOCKED_DEPENDENCY"), task("old", 1, "DONE")];

/** In-memory ledger with the same idempotency rule as createRoadmapTask. */
function fakeLedger(initial: InboxTask[]) {
  const tasks = [...initial];
  return {
    tasks,
    loadTasks: async () => tasks.map((t) => ({ ...t })),
    createTask: async (o: { roadmap_item: string; title: string; priority: number; idempotency_key: string }) => {
      const hit = tasks.find((t) => t.idempotency_key === o.idempotency_key);
      if (hit) return hit;
      const t: InboxTask = { task_id: `rt_${o.roadmap_item}`, roadmap_item: o.roadmap_item, title: o.title, state: "READY", priority: o.priority, idempotency_key: o.idempotency_key };
      tasks.push(t);
      return t;
    },
  };
}

const order = (tasks: InboxTask[]) => tasks.filter((t) => t.state === "READY").sort((a, b) => a.priority - b.priority).map((t) => t.roadmap_item);

test("Top goes first, Bottom goes last, After X goes right after X", async () => {
  for (const [position, expectFirst, expectLast] of [
    [{ mode: "top" }, "NEW", "c"],
    [{ mode: "bottom" }, "a", "NEW"],
  ] as const) {
    const l = fakeLedger(base());
    const r = await pickUpInbox({ entries: [entry({ position })], now: NOW, ...l });
    assert.equal(r.pickedUp, 1);
    const got = order(l.tasks).map((x) => (x.startsWith("michael-") ? "NEW" : x));
    assert.equal(got[0], expectFirst);
    assert.equal(got[got.length - 1], expectLast);
  }
  const l = fakeLedger(base());
  await pickUpInbox({ entries: [entry({ position: { mode: "after", after_item: "a" } })], now: NOW, ...l });
  assert.deepEqual(order(l.tasks).map((x) => (x.startsWith("michael-") ? "NEW" : x)), ["a", "NEW", "b", "c"]);
});

test("pickup keeps who and when, marks the entry, and logs the position", async () => {
  const l = fakeLedger(base());
  const e = entry({ position: { mode: "after", after_item: "a" } });
  const r = await pickUpInbox({ entries: [e], now: NOW, ...l });
  const created = l.tasks.find((t) => t.roadmap_item.startsWith("michael-check-the-nightly-backup"));
  assert.ok(created);
  assert.equal(created!.state, "READY");
  assert.equal(created!.title, "Check the nightly backup. Read the log");
  assert.deepEqual(r.patches[e.id!], { status: "picked_up", picked_up_at: NOW.toISOString(), task_id: created!.task_id });
  // Roadmap list: running first, then Next in priority order, so a=2, NEW=3.
  assert.equal(r.lines[0], "Picked up Michael's roadmap item: Check the nightly backup → #3");
});

test("picking up twice is impossible", async () => {
  const l = fakeLedger(base());
  const e = entry();
  const first = await pickUpInbox({ entries: [e], now: NOW, ...l });
  const count = l.tasks.length;
  const marked = { ...e, ...first.patches[e.id!] };
  assert.equal(isNewEntry(marked), false);
  const second = await pickUpInbox({ entries: [marked], now: NOW, ...l });
  assert.equal(second.pickedUp, 0);
  assert.equal(l.tasks.length, count);
  // Crash between creating the task and marking the entry: the re-run finds the task by its idempotency key.
  const third = await pickUpInbox({ entries: [e], now: NOW, ...l });
  assert.equal(l.tasks.length, count);
  assert.equal(third.patches[e.id!].task_id, first.patches[e.id!].task_id);
});

test("a bad entry is rejected with a reason and does not stop the rest", async () => {
  const l = fakeLedger(base());
  const bad = [
    entry({ id: "ri_1", title: "" }),
    entry({ id: "ri_2", position: { mode: "after", after_item: "nope" } }),
    entry({ id: "ri_3", position: { mode: "after", after_item: "old" } }),
    entry({ id: "ri_4", description: "Bearer abc" }),
    entry({ id: "ri_5", added_by: "someone" }),
    entry({ id: "ri_6", position: { mode: "sideways" } }),
    null as unknown as InboxEntry,
  ];
  const good = entry({ id: "ri_ok", title: "Fine one", added_at: "2026-10-12T23:10:00.000Z" });
  const r = await pickUpInbox({ entries: [...bad, good], now: NOW, ...l });
  assert.equal(r.pickedUp, 1);
  assert.equal(r.rejected, 6);
  for (const id of ["ri_1", "ri_2", "ri_3", "ri_4", "ri_5", "ri_6"]) {
    assert.equal(r.patches[id].status, "rejected");
    assert.ok(r.patches[id].rejected_reason);
  }
  assert.match(r.patches.ri_3.rejected_reason!, /already done/);
  assert.equal(r.patches.ri_ok.status, "picked_up");
});

test("a ledger failure leaves the entry for the next pass instead of crashing", async () => {
  const r = await pickUpInbox({
    entries: [entry()],
    now: NOW,
    loadTasks: async () => {
      throw new Error("MALFORMED_ROADMAP_TASK_LEDGER");
    },
    createTask: async () => {
      throw new Error("unreachable");
    },
  });
  assert.equal(r.pickedUp, 0);
  assert.deepEqual(r.patches, {});
  assert.match(r.lines[0], /yet: MALFORMED/);
});

test("priority planning edge cases", () => {
  assert.equal(entryProblem(entry()), null);
  const top = planPriority(entry({ position: { mode: "top" } }), [task("a", 1)]);
  assert.ok(top.ok && top.priority > 0 && top.priority < 1);
  assert.equal(listPosition(base(), "rt_c"), 4);
});

test("a gate approval or a land counts as progress", () => {
  const gates = [
    { gate_id: "g1", approved_at: "2026-10-12T22:32:00.000Z", consumed_at: "2026-10-12T22:32:24.000Z" },
    { gate_id: "g2", approved_at: "2026-10-12T19:00:00.000Z" },
  ];
  assert.equal(progressFromGates(gates, "2026-10-12T19:37:00.000Z"), "2026-10-12T22:32:24.000Z");
  assert.equal(progressFromGates(gates, "2026-10-12T23:00:00.000Z"), "2026-10-12T23:00:00.000Z");
  assert.equal(progressFromGates([], null), null);
  assert.equal(progressFromGates(gates, null), "2026-10-12T22:32:24.000Z");
});

test("with the real ledger code: created task carries added_by and the re-run does not duplicate it", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "inbox-ledger-"));
  const file = path.join(dir, "ROADMAP_TASKS.json");
  writeFileSync(file, JSON.stringify({ schemaVersion: 1, kind: "roadmap_task_ledger_v1", tasks: [], hourly_unattended_polling: "OFF", liveness_invariant_enforced: "YES", updated_at: "x" }));
  process.env.RICK_ROADMAP_TASKS_PATH = file;
  const { createRoadmapTask, loadTaskLedger } = await import("../rick-worker-orchestrator/task-state");
  const deps = {
    now: NOW,
    loadTasks: async () => (await loadTaskLedger()).tasks as unknown as InboxTask[],
    createTask: async (o: Parameters<typeof createRoadmapTask>[0]) => (await createRoadmapTask(o)) as unknown as InboxTask,
  };
  const e = entry();
  await pickUpInbox({ entries: [e], ...deps });
  await pickUpInbox({ entries: [e], ...deps });
  const tasks = JSON.parse(readFileSync(file, "utf8")).tasks;
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].added_by, "michael");
  assert.equal(tasks[0].added_at, e.added_at);
  assert.equal(tasks[0].inbox_id, e.id);
  assert.equal(tasks[0].state, "READY");
});
