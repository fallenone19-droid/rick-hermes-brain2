import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_NIGHTLY_HOUR_ET, drillIndexFor, etParts, etWeekday, licenseProblems, nightlyDue, nightlyLine, parseNightlyConfig, secretScanOfDiff, worseThan, type NightlyRecord } from "./nightly";

const cfg = { enabled: true, hourEt: 3 };
const rec = (over: Partial<NightlyRecord> = {}): NightlyRecord => ({ date: "2026-10-19", startedAt: "2026-10-19T07:05:00.000Z", finishedAt: "2026-10-19T08:30:00.000Z", steps: [], coreHealthTotal: 82.5, suiteFailingFiles: 5, badLicenses: ["sharp@1 (LGPL-3.0-or-later)"], scannedTo: "abc", worse: [], ...over });

test("the config: on at 3 AM by default; a bad or missing file never turns it off; enabled:false and a valid hour are honoured", () => {
  assert.deepEqual(parseNightlyConfig(null), { enabled: true, hourEt: DEFAULT_NIGHTLY_HOUR_ET });
  assert.deepEqual(parseNightlyConfig("{ not json"), { enabled: true, hourEt: 3 });
  assert.deepEqual(parseNightlyConfig('{"enabled": false}'), { enabled: false, hourEt: 3 });
  assert.deepEqual(parseNightlyConfig('{"hourEt": 5}'), { enabled: true, hourEt: 5 });
  assert.equal(parseNightlyConfig('{"hourEt": 25}').hourEt, 3, "an hour outside 0-23 is ignored");
  assert.equal(parseNightlyConfig('{"hourEt": "x"}').hourEt, 3);
});

test("New York time: the date and hour follow daylight saving (EDT in October, EST in January) and the weekday is the calendar day's", () => {
  assert.deepEqual(etParts(new Date("2026-10-20T07:30:00Z")), { date: "2026-10-20", hour: 3 }, "EDT is UTC-4");
  assert.deepEqual(etParts(new Date("2026-01-15T08:30:00Z")), { date: "2026-01-15", hour: 3 }, "EST is UTC-5");
  assert.deepEqual(etParts(new Date("2026-10-20T03:59:00Z")), { date: "2026-10-19", hour: 23 }, "before midnight in New York it is still yesterday");
  assert.equal(etWeekday("2026-10-18"), 0, "2026-10-18 is a Sunday");
  assert.equal(etWeekday("2026-10-19"), 1);
});

test("due: from 3 AM New York on, once per New York day; before 3 AM or when disabled never; a PC that slept through 3 AM runs it when it wakes; an unfinished run is retried after two hours only", () => {
  const at = (iso: string) => new Date(iso);
  assert.equal(nightlyDue(at("2026-10-20T06:59:00Z"), cfg, null), false, "02:59 EDT");
  assert.equal(nightlyDue(at("2026-10-20T07:00:00Z"), cfg, null), true, "03:00 EDT, never run");
  assert.equal(nightlyDue(at("2026-10-20T07:00:00Z"), { enabled: false, hourEt: 3 }, null), false, "switched off");
  assert.equal(nightlyDue(at("2026-10-20T15:00:00Z"), cfg, rec({ date: "2026-10-19" })), true, "yesterday's run: tonight's is due even at 11 AM (the PC slept)");
  assert.equal(nightlyDue(at("2026-10-20T15:00:00Z"), cfg, rec({ date: "2026-10-20", finishedAt: "2026-10-20T11:00:00.000Z" })), false, "tonight's run is done");
  assert.equal(nightlyDue(at("2026-10-20T08:00:00Z"), cfg, rec({ date: "2026-10-20", startedAt: "2026-10-20T07:05:00.000Z", finishedAt: null })), false, "started an hour ago, not finished: still running");
  assert.equal(nightlyDue(at("2026-10-20T09:30:00Z"), cfg, rec({ date: "2026-10-20", startedAt: "2026-10-20T07:05:00.000Z", finishedAt: null })), true, "started over two hours ago and never finished: again");
  assert.equal(nightlyDue(at("2026-10-21T02:00:00Z"), cfg, rec({ date: "2026-10-20", finishedAt: "2026-10-20T11:00:00.000Z" })), false, "22:00 EDT on the 20th: the day's run is done");
});

test("the drills take turns: consecutive days pick different drills and every drill comes up within a cycle", () => {
  const n = 7;
  const days = Array.from({ length: n }, (_, i) => `2026-10-${String(10 + i).padStart(2, "0")}`);
  const picks = days.map((d) => drillIndexFor(d, n));
  assert.equal(new Set(picks).size, n, "a full cycle visits every drill once");
  for (let i = 1; i < picks.length; i++) assert.notEqual(picks[i], picks[i - 1]);
  assert.equal(drillIndexFor("2026-10-20", 0), 0, "no drills: index 0, never a crash");
  assert.ok(drillIndexFor("2026-10-20", n) < n);
});

test("license check: LGPL and undeclared licenses are problems, MIT/Apache/ISC/BSD are not, the root entry is skipped, names carry the version", () => {
  const lock = JSON.stringify({
    packages: {
      "": { name: "rick", license: "GPL-3.0" },
      "node_modules/a": { version: "1.0.0", license: "MIT" },
      "node_modules/b": { version: "2.0.0", license: "Apache-2.0" },
      "node_modules/@img/sharp-libvips": { version: "1.1.0", license: "LGPL-3.0-or-later" },
      "node_modules/nolicense": { version: "0.1.0" },
      "node_modules/c/node_modules/d": { version: "3.0.0", license: "ISC" },
    },
  });
  const problems = licenseProblems(lock);
  assert.deepEqual(problems.map((p) => p.name), ["@img/sharp-libvips@1.1.0", "nolicense@0.1.0"]);
  assert.equal(problems[0]!.verdict, "disallowed");
  assert.equal(problems[1]!.verdict, "unknown");
  assert.deepEqual(licenseProblems(JSON.stringify({ packages: {} })), []);
  assert.throws(() => licenseProblems("not json"), "an unreadable lockfile throws: the script reports it as a failed step, never as 'no problems'");
});

test("secret scan of a diff: a key added in the diff is found (and only its kind is reported), an empty diff and ordinary changes are clean", () => {
  const key = ["sk", "proj", "abcdefghijklmnopqrstuvwxyz123456"].join("-");
  const bad = secretScanOfDiff(`diff --git a/x.ts b/x.ts\n+++ b/x.ts\n+const k = "${key}";\n`);
  assert.equal(bad.ok, false);
  assert.ok(bad.findings.length > 0);
  assert.ok(!JSON.stringify(bad).includes(key), "the secret itself is never in the result");
  assert.deepEqual(secretScanOfDiff(""), { ok: true, findings: [] });
  assert.equal(secretScanOfDiff("+++ b/x.ts\n+const a = 1;\n").ok, true);
});

test("worse than the night before: a falling Core Health, more failing test files, a new bad license, or any failed step; the first night only has absolute failures; the same bad license as before is no news", () => {
  const cur = (over: Partial<Omit<NightlyRecord, "worse">> = {}) => ({ ...rec(), ...over });
  assert.deepEqual(worseThan(rec(), cur()), [], "same numbers: no news");
  assert.match(worseThan(rec(), cur({ coreHealthTotal: 80.0 }))[0]!, /Core Health fell from 82\.5% to 80\.0%/);
  assert.deepEqual(worseThan(rec(), cur({ coreHealthTotal: 82.48 })), [], "a rounding wobble under 0.05 is not news");
  assert.deepEqual(worseThan(rec(), cur({ coreHealthTotal: 90 })), [], "better is no news");
  assert.match(worseThan(rec(), cur({ suiteFailingFiles: 7 }))[0]!, /7 test files fail \(5 the night before\)/);
  assert.match(worseThan(rec(), cur({ badLicenses: ["sharp@1 (LGPL-3.0-or-later)", "evil@1 (AGPL-3.0)"] }))[0]!, /new package\(s\) with a license that is not allowed: evil@1 \(AGPL-3\.0\)/);
  assert.deepEqual(worseThan(rec(), cur({ badLicenses: [] })), [], "fewer bad licenses: no news");
  assert.match(worseThan(rec(), cur({ steps: [{ name: "drill", ok: false, detail: "drill 6 FAILED" }] }))[0]!, /^drill: drill 6 FAILED/);
  assert.deepEqual(worseThan(null, cur({ coreHealthTotal: 10 })), [], "no earlier night: no comparison");
  assert.equal(worseThan(null, cur({ steps: [{ name: "secret scan", ok: false, detail: "found" }] })).length, 1, "an absolute failure counts on the first night");
  assert.deepEqual(worseThan(rec({ coreHealthTotal: null }), cur({ coreHealthTotal: 50 })), [], "an unmeasured night before is not a baseline");
});

test("the doctor log line says WORSE with the reasons, or 'no news'", () => {
  assert.match(nightlyLine(rec({ worse: ["Core Health fell from 82.5% to 80.0%"] })), /^Nightly hardening test 2026-10-19: WORSE \(Core Health fell/);
  assert.match(nightlyLine(rec()), /^Nightly hardening test 2026-10-19: no news\. Core Health 82\.5%, 5 failing test file\(s\), 1 package\(s\)/);
  assert.match(nightlyLine(rec({ coreHealthTotal: null, suiteFailingFiles: null })), /Core Health not measured, suite not read/);
});
