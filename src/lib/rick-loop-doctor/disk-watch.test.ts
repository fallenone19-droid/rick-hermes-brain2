import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { planDoctorPass } from "./decide";
import { appendSample, detectLeak, KEEP_MS, leakMessage, LEAK_MIN_BYTES, parseDu, parseLsofDeleted, readSamples, shouldAlertLeak, shouldSample, TMP_STOP_PERCENT, type Sample } from "./disk-watch";

const made: string[] = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const MB = 1024 * 1024;
const sample = (min: number, usedMb: number, o: Partial<Sample> = {}): Sample => ({ at: new Date(Date.UTC(2026, 9, 17, 12, min)).toISOString(), usedBytes: usedMb * MB, totalBytes: 7800 * MB, usedPercent: Math.round((usedMb / 7800) * 100), top: [], deletedOpenBytes: 0, freedBytes: 0, ...o });

describe("temp-space measurement and attribution", () => {
  it("reads du output: the biggest top-level folders, not the root and not deeper levels", () => {
    const out = ["100\t/tmp/a/sub", "300\t/tmp/a", "50\t/tmp/b", "450\t/tmp", "7\t/tmp/c"].join("\n");
    assert.deepEqual(parseDu(out, "/tmp", 2), [{ dir: "/tmp/a", bytes: 300 }, { dir: "/tmp/b", bytes: 50 }]);
  });
  it("counts deleted-but-open files under /tmp once per file, and ignores other volumes", () => {
    const out = [
      "COMMAND PID USER FD TYPE DEVICE SIZE/OFF NLINK NODE NAME",
      "node 1 omni 1w REG 0,72 687 0 1512034 /tmp/claude-1000/x/out (deleted)",
      "node 1 omni 2w REG 0,72 687 0 1512034 /tmp/claude-1000/x/out (deleted)",
      "node 2 omni 3w REG 0,72 1000 0 99 /tmp/big (deleted)",
      "sh 3 omni 10r REG 8,48 911 0 281683 /home/omni/.cursor-server/bin/x (deleted)",
    ].join("\n");
    assert.equal(parseLsofDeleted(out), 687 + 1000);
  });
  it("samples every 15 minutes and keeps 7 days", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "dw-"));
    made.push(d);
    const f = path.join(d, "u.jsonl");
    const now = new Date(Date.UTC(2026, 9, 17, 12, 20));
    assert.equal(shouldSample([], now), true);
    assert.equal(shouldSample([sample(10, 100)], now), false);
    assert.equal(shouldSample([sample(0, 100)], now), true);
    appendSample(f, { ...sample(0, 100), at: new Date(now.getTime() - KEEP_MS - 1000).toISOString() }, now);
    appendSample(f, sample(15, 120), now);
    assert.equal(readSamples(f).length, 1, "the 8-day-old sample is dropped");
  });
  it("a leak is writes ahead of cleanups two intervals in a row, and it names the folder that grew most", () => {
    const top = (a: number, b: number) => [{ dir: "/tmp/tsx-1000", bytes: a * MB }, { dir: "/tmp/other", bytes: b * MB }];
    const s = [sample(0, 1000, { top: top(900, 50) }), sample(15, 1200, { top: top(1100, 50) }), sample(30, 1400, { top: top(1300, 52) })];
    const l = detectLeak(s);
    assert.equal(l.leaking, true);
    assert.equal(l.culprit, "/tmp/tsx-1000");
    assert.match(leakMessage(l), /leaking.*\/tmp\/tsx-1000/);
  });
  it("a suite running right now is not a leak: growth that is a live test run's private folder is taken off (the 2026-10-20 false alarm), but real growth beside it still counts", () => {
    const run = (at: number, used: number, live: number) => sample(at, used, { liveRunBytes: live * MB });
    assert.equal(detectLeak([run(0, 1000, 0), run(15, 1500, 500), run(30, 2000, 1000)]).leaking, false, "a gigabyte of growth, all of it a live run");
    const l = detectLeak([run(0, 1000, 0), run(15, 1700, 500), run(30, 2400, 1000)]);
    assert.equal(l.leaking, true, "1700 then 2400 MB used with live runs at 500 then 1000 MB: 200 MB per interval is not explained, so it is still a leak");
    assert.equal(l.growthBytes, 400 * MB);
    assert.equal(detectLeak([sample(0, 1000), sample(15, 1500), sample(30, 2000)]).leaking, true, "with no live run recorded, nothing changes");
  });
  it("cleanups that keep up are not a leak; one growing interval is not a leak; growth below the noise floor is not a leak", () => {
    assert.equal(detectLeak([sample(0, 1000), sample(15, 1000), sample(30, 1000)]).leaking, false);
    assert.equal(detectLeak([sample(0, 1000), sample(15, 1300), sample(30, 1300)]).leaking, false);
    assert.equal(detectLeak([sample(0, 1000), sample(15, 1000 + LEAK_MIN_BYTES / MB / 2), sample(30, 1000 + LEAK_MIN_BYTES / MB)]).leaking, false);
    assert.equal(detectLeak([sample(0, 1000)]).leaking, false);
    // cleanups that keep up: used stays flat although 500 MB was freed each interval -> NOT a leak (found by the Inspector)
    assert.equal(detectLeak([sample(0, 1000), sample(15, 1000, { freedBytes: 500 * MB }), sample(30, 1000, { freedBytes: 500 * MB })]).leaking, false);
    // real growth with no cleanups: +200 MB per interval -> a leak, growth reported net
    const grow = detectLeak([sample(0, 1000), sample(15, 1200), sample(30, 1400)]);
    assert.equal(grow.leaking, true);
    assert.equal(grow.growthBytes, 400 * MB);
  });
  it("the leak alert is told at most once per 6 hours", () => {
    const now = new Date(Date.UTC(2026, 9, 17, 18, 0));
    assert.equal(shouldAlertLeak(null, now), true);
    assert.equal(shouldAlertLeak(new Date(now.getTime() - 60 * 60_000).toISOString(), now), false);
    assert.equal(shouldAlertLeak(new Date(now.getTime() - 7 * 3_600_000).toISOString(), now), true);
  });
  it(`at ${TMP_STOP_PERCENT}% full no new worker starts, with a plain reason; below it launches continue`, () => {
    const base = { now: new Date(), jobs: [], runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] };
    const stop = planDoctorPass({ ...base, tmpUsedPercent: TMP_STOP_PERCENT });
    assert.ok(!stop.some((a) => a.kind === "launch_next"));
    assert.match(String((stop.find((a) => a.kind === "no_launch") as { reason: string }).reason), /temporary space is 90% full/);
    assert.ok(planDoctorPass({ ...base, tmpUsedPercent: TMP_STOP_PERCENT - 1 }).some((a) => a.kind === "launch_next"));
  });
});
