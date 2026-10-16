import assert from "node:assert/strict";
import { test } from "node:test";
import { countWorkerGatesWaiting, DOCTOR_WAITING_GATE_CAP, planDoctorPass, type DoctorJob } from "./decide";
import { nightLaunchFilter } from "./night-shift";

const now = new Date("2026-10-16T18:30:00.000Z");
const running = (id: string): DoctorJob => ({ id, taskId: `rt_${id}`, roadmapItem: id, startedAt: "2026-10-16T18:20:00.000Z", doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false });
const base = { now, jobs: [] as DoctorJob[], runnableTaskCount: 5, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [], maxWorkers: 2 };
const kinds = (a: ReturnType<typeof planDoctorPass>) => a.map((x) => x.kind);

test("Claude Code's own approvals (branch claude/...) do not count toward the waiting cap", () => {
  const rows = [
    { status: "PENDING", branch: "claude/toolkit-e-waifu2x" },
    { status: "PENDING", branch: "claude/toolkit-c-adapters" },
    { status: "PENDING", branch: "claude/toolkit-d-voice" },
    { status: "PENDING", branch: "cursor/rick-income-x" },
    { status: "APPROVED", branch: "cursor/other" },
  ];
  assert.equal(countWorkerGatesWaiting(rows), 1);
});

test("with approvals waiting and free slots, Rick starts the next task", () => {
  assert.deepEqual(kinds(planDoctorPass({ ...base, waitingGateCount: 3 })), ["launch_next"]);
  assert.deepEqual(kinds(planDoctorPass({ ...base, waitingGateCount: 3, jobs: [running("a")] })), ["launch_next"]);
});

test("many worker approvals still stop new work, and the log says which rule did it", () => {
  const a = planDoctorPass({ ...base, waitingGateCount: DOCTOR_WAITING_GATE_CAP });
  assert.deepEqual(a.map((x) => x.kind), ["no_launch"]);
  assert.match(String((a[0] as { reason: string }).reason), /worker approvals are waiting on Michael \(limit 8\)/);
});

test("every other reason for not launching is named", () => {
  const reason = (over: Partial<typeof base> & { spendCapReached?: boolean; runningAreas?: string[]; nextRoadmapItem?: string }) => String((planDoctorPass({ ...base, ...over })[0] as { reason?: string }).reason);
  assert.match(reason({ spendCapReached: true }), /spend cap/);
  assert.match(reason({ launchesToday: 99 }), /launch limit/);
  assert.match(reason({ jobs: [running("a"), running("b")] }), /2 of 2 worker slots/);
  assert.match(reason({ jobs: [running("a")], maxWorkers: 1 }), /1 of 1 worker slots/);
  assert.match(reason({ jobs: [running("income-x")], runningAreas: ["income-x"], nextRoadmapItem: "income-y" }), /same area/);
});

test("a waiting approval only blocks a task that touches the same files", () => {
  const clashes: string[] = [];
  const allow = nightLaunchFilter([{ roadmapItem: "toolkit-d-voice", pr: 676, files: ["src/lib/rick-toolkit/voice.ts", "package.json"] }], (c) => clashes.push(c.roadmapItem));
  assert.equal(allow({ roadmap_item: "income-unit-economics" }), true, "unrelated task starts");
  assert.equal(allow({ roadmap_item: "toolkit-d-voice" }), false, "the same item is refused");
  assert.deepEqual(clashes, ["toolkit-d-voice"]);
});
