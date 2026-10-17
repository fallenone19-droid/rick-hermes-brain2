import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DoctorJob } from "./decide";
import { nightLaunchFilter, type NightClash } from "./night-shift";
import { BLOCKER_ALERT_MS, blockedByOf, liveReservations, RESERVATION_GATE_MS, toOpenWork, trackBlockers } from "./reservations";

const now = new Date("2026-10-17T14:00:00.000Z");
const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
const job = (o: Partial<DoctorJob> = {}): DoctorJob => ({ id: "j1", taskId: "rt_1", roadmapItem: "item-a", startedAt: ago(10), createdAt: ago(10), doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false, deadlineAt: new Date(now.getTime() + 100 * 60_000).toISOString(), lastProgressAt: ago(5), ...o });

describe("narrow expiring reservations", () => {
  it("a running job reserves; a job past its deadline, or one the reaper is failing now, holds nothing", () => {
    assert.equal(liveReservations({ now, jobs: [job()], gates: [] }).length, 1);
    assert.equal(liveReservations({ now, jobs: [job({ deadlineAt: ago(1) })], gates: [] }).length, 0);
    assert.equal(liveReservations({ now, jobs: [job({ startedAt: ago(70), createdAt: ago(70), lastProgressAt: null })], gates: [] }).length, 0, "idle clock: JOB_NO_PROGRESS holds nothing");
    assert.equal(liveReservations({ now, jobs: [job({ runStatus: "FINISHED", prNumber: 9 })], gates: [] }).length, 0, "a finished job is not running");
  });
  it("a waiting gate holds its files for 24 h and then the reservation expires", () => {
    const g = (minAgo: number) => ({ gateId: "dhg_1", roadmapItem: "item-b", pr: 5, status: "PENDING", since: ago(minAgo), files: ["a/x.ts"] });
    assert.equal(liveReservations({ now, jobs: [], gates: [g(60)] }).length, 1);
    assert.equal(liveReservations({ now, jobs: [], gates: [g(RESERVATION_GATE_MS / 60_000 + 1)] }).length, 0);
    assert.equal(liveReservations({ now, jobs: [], gates: [{ ...g(60), status: "CONSUMED" }] }).length, 0);
  });
  it("a stuck job no longer blocks a task that touches the same files, but a live one does", () => {
    // PR 723's story: a job that is over its deadline sat in the clash set until its failure had been written.
    const stuck = [{ gateId: "g", roadmapItem: "loop-x", pr: 1, status: "PENDING", since: ago(30), files: ["src/lib/x.ts"] }];
    const stuckJob = job({ roadmapItem: "stuck-item", deadlineAt: ago(5) });
    const open = toOpenWork(liveReservations({ now, jobs: [stuckJob], gates: stuck }));
    assert.deepEqual(open.map((o) => o.roadmapItem), ["loop-x"], "the stuck job is not in the clash set");
    const clashes: NightClash[] = [];
    const filter = nightLaunchFilter([{ roadmapItem: "loop-x", pr: 1, files: ["src/lib/x.ts"] }], (c) => clashes.push(c));
    assert.equal(filter({ roadmap_item: "loop-x" }), false);
    assert.equal(blockedByOf(clashes)[0].blockedBy, "loop-x");
  });
  it("every refusal names who blocks it, and the 30-minute alert fires once per blocker, then restarts after it clears", () => {
    const clash = (item: string, by: string): NightClash => ({ roadmapItem: item, reason: "FILES", byItem: by, byPr: 7, files: ["f"] });
    const blocked = blockedByOf([clash("t1", "loop-x"), clash("t2", "loop-x")]);
    assert.deepEqual(blocked.map((b) => b.blockedBy), ["loop-x", "loop-x"]);
    let r = trackBlockers({}, blocked, now);
    assert.equal(r.alert.length, 0);
    r = trackBlockers(r.state, blocked, new Date(now.getTime() + BLOCKER_ALERT_MS));
    assert.deepEqual(r.alert, [{ blocker: "loop-x", count: 2, minutes: 30 }]);
    r = trackBlockers(r.state, blocked, new Date(now.getTime() + BLOCKER_ALERT_MS + 60_000));
    assert.equal(r.alert.length, 0, "told once");
    r = trackBlockers(r.state, [], new Date(now.getTime() + 2 * BLOCKER_ALERT_MS));
    assert.deepEqual(r.state, {}, "cleared when it no longer blocks");
    r = trackBlockers(r.state, blocked, new Date(now.getTime() + 3 * BLOCKER_ALERT_MS));
    assert.equal(r.alert.length, 0, "a new block starts a new clock");
  });
});
