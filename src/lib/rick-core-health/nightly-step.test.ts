import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { nightlyFiles, nightlyReport, nightlyStep } from "./nightly-step";
import type { NightlyRecord } from "./nightly";

const sandbox = () => fs.mkdtempSync(path.join(os.tmpdir(), "nightly-step-"));
const EDT_3_05 = new Date("2026-10-20T07:05:00Z");
const finished = (over: Partial<NightlyRecord> = {}): NightlyRecord => ({ date: "2026-10-19", startedAt: "2026-10-19T07:05:00.000Z", finishedAt: "2026-10-19T09:00:00.000Z", steps: [], coreHealthTotal: 82.5, suiteFailingFiles: 5, badLicenses: ["x@1 (LGPL-3.0-or-later)"], scannedTo: "abc", worse: [], ...over });
const put = (home: string, rec: NightlyRecord) => { const f = nightlyFiles(home); fs.mkdirSync(f.dir, { recursive: true }); fs.writeFileSync(f.last, JSON.stringify(rec)); };

test("the first pass after 3 AM New York starts tonight's run once: the start is written down (with last night's numbers carried), a second pass sees it running and starts nothing", () => {
  const home = sandbox();
  try {
    put(home, finished());
    const started: string[] = [];
    assert.equal(nightlyStep({ hermesHome: home, now: new Date("2026-10-20T06:00:00Z"), spawn: (d) => started.push(d) }), "not-due", "02:00 EDT");
    assert.equal(nightlyStep({ hermesHome: home, now: EDT_3_05, spawn: (d) => started.push(d) }), "started");
    assert.deepEqual(started, ["2026-10-20"]);
    const rec = JSON.parse(fs.readFileSync(nightlyFiles(home).last, "utf8")) as NightlyRecord;
    assert.equal(rec.date, "2026-10-20");
    assert.equal(rec.finishedAt, null);
    assert.equal(rec.coreHealthTotal, 82.5, "last night's numbers ride along for the comparison");
    assert.deepEqual(rec.badLicenses, ["x@1 (LGPL-3.0-or-later)"]);
    assert.equal(rec.scannedTo, "abc");
    assert.equal(nightlyStep({ hermesHome: home, now: new Date(EDT_3_05.getTime() + 300_000), spawn: (d) => started.push(d) }), "running");
    assert.equal(started.length, 1, "started exactly once");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("switched off, or a run that already finished tonight: nothing starts; a run that never finished is started again after two hours", () => {
  const home = sandbox();
  try {
    let n = 0;
    const spawn = () => { n += 1; };
    fs.writeFileSync(path.join(home, "RICK_NIGHTLY.json"), '{"enabled": false}');
    assert.equal(nightlyStep({ hermesHome: home, now: EDT_3_05, spawn }), "disabled");
    fs.rmSync(path.join(home, "RICK_NIGHTLY.json"));
    put(home, finished({ date: "2026-10-20", finishedAt: "2026-10-20T09:00:00.000Z" }));
    assert.equal(nightlyStep({ hermesHome: home, now: new Date("2026-10-20T15:00:00Z"), spawn }), "not-due");
    put(home, finished({ date: "2026-10-20", startedAt: "2026-10-20T07:05:00.000Z", finishedAt: null }));
    assert.equal(nightlyStep({ hermesHome: home, now: new Date("2026-10-20T09:00:00Z"), spawn }), "running", "an hour and 55 minutes");
    assert.equal(nightlyStep({ hermesHome: home, now: new Date("2026-10-20T09:30:00Z"), spawn }), "started", "over two hours and never finished");
    assert.equal(n, 1);
    fs.writeFileSync(nightlyFiles(home).last, "{ damaged");
    assert.equal(nightlyStep({ hermesHome: home, now: new Date("2026-10-21T07:05:00Z"), spawn }), "started", "a damaged record is no record: tonight's run starts");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a finished run is reported exactly once; only a WORSE one carries an alert text", () => {
  const home = sandbox();
  try {
    assert.equal(nightlyReport({ hermesHome: home }), null, "nothing yet");
    put(home, finished({ date: "2026-10-20", startedAt: "2026-10-20T07:05:00.000Z", finishedAt: null }));
    assert.equal(nightlyReport({ hermesHome: home }), null, "still running: not reported");
    put(home, finished({ date: "2026-10-20", finishedAt: "2026-10-20T09:00:00.000Z" }));
    const calm = nightlyReport({ hermesHome: home });
    assert.match(calm!.line, /no news/);
    assert.equal(calm!.alert, null);
    assert.equal(nightlyReport({ hermesHome: home }), null, "the same run is not reported twice");
    put(home, finished({ date: "2026-10-21", finishedAt: "2026-10-21T09:00:00.000Z", worse: ["Core Health fell from 82.5% to 80.0%", "drill: drill 6 FAILED"] }));
    const bad = nightlyReport({ hermesHome: home })!;
    assert.match(bad.line, /WORSE/);
    assert.equal(bad.alert?.key, "nightly-2026-10-21");
    assert.match(bad.alert!.message, /Core Health fell from 82\.5% to 80\.0%; drill: drill 6 FAILED/);
    assert.equal(nightlyReport({ hermesHome: home }), null);
    fs.writeFileSync(nightlyFiles(home).reported, "{ damaged");
    assert.ok(nightlyReport({ hermesHome: home }), "a damaged 'reported' marker means: report once more, never stay silent");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
