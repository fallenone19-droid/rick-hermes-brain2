import assert from "node:assert/strict";
import test from "node:test";
import { buildTestReport, firstTryRate, firstTryRows, modelOfVerdict, type ReportInput, type VerdictRow } from "./test-report";

const H = 3_600_000;
const start = Date.parse("2026-10-18T14:30:00Z");
const at = (h: number) => new Date(start + h * H).toISOString();
const v = (item: string, grade: string, h: number, inspector = "claude-opus-5-5"): VerdictRow => ({ pr: Math.round(h * 10) + 900, item, grade, inspectedAt: at(h), inspector });

test("first try = the item's first inspection ever; an item that failed first and passed later is NOT a first-try pass", () => {
  const verdicts = [v("a", "B", 1), v("b", "C", 2), v("b", "B", 5), v("c", "A", 20), v("old", "B", -3)];
  const r = firstTryRate(verdicts, start, start + 24 * H);
  assert.deepEqual([r.passed, r.of, r.pct], [2, 3, 67], "a pass, b fail-then-pass, c pass");
  assert.deepEqual(firstTryRows(verdicts, start, start + 24 * H).map((x) => x.item).sort(), ["a", "b", "c"]);
  assert.equal(firstTryRate(verdicts, start - 7 * 24 * H, start).of, 1, "before the test: only 'old'");
  assert.equal(firstTryRate([v("x", "B", -30), v("x", "C", 2)], start, start + 24 * H).of, 0, "its first try was before the window");
});

test("the worker model of an inspection is the newest job for that item made before it", () => {
  const jobs = [{ item: "a", createdAt: at(0), started: true, state: "SUCCEEDED", model: "gemini-4-argon" }, { item: "a", createdAt: at(3), started: true, state: "SUCCEEDED", model: "claude-opus-5-5" }];
  assert.equal(modelOfVerdict(v("a", "B", 2), jobs), "gemini-4-argon");
  assert.equal(modelOfVerdict(v("a", "B", 4), jobs), "claude-opus-5-5");
  assert.equal(modelOfVerdict(v("zzz", "B", 4), jobs), "unknown");
});

test("the report has every section Michael listed, with real numbers", () => {
  const input: ReportInput = {
    start: at(0), end: at(24), now: at(24.1),
    verdicts: [v("a", "B", 1, "openai:gpt-6.1-sol"), v("b", "C", 2), v("b", "B", 5), v("c", "A", 20), v("d", "B", -50)],
    jobs: [{ item: "a", createdAt: at(0.5), started: true, state: "SUCCEEDED", model: "composer-2.5" }, { item: "b", createdAt: at(1), started: true, state: "SUCCEEDED", model: "gemini-4-argon" }],
    typeOf: (i) => (i === "a" ? "research-note" : "activity-book"),
    escalatedItems: ["loop-x"],
    openai: { calibration: { agreed: 9, of: 10, passed: true, costUsd: 4 }, usage: [{ at: at(-1), purpose: "calibration", costUsd: 4 }, { at: at(1), purpose: "inspection", costUsd: 0.7 }, { at: at(5), purpose: "learn", costUsd: 0.05 }], capUsd: 40 },
    rules: [{ type: "activity-book", text: "Put the kids age range on the cover.", addedAt: at(5), seen: 1 }, { type: "x", text: "old rule", addedAt: at(-90), seen: 3 }],
    cursorLine: "Cursor Models 3%, Other Models 11%", maxLine: "Claude Max usage: 40% on pace for 60%", stops: ["02:02 Rick stopped: the cap"],
  };
  const md = buildTestReport(input);
  for (const part of ["- Launched: 2 Cursor workers.", "- Passed the Inspector (grade B or better): 3 tasks.", "- Failed inspections: 1", "Gave up (3 failures, sent to you): 1 (loop-x)", "## First-try pass rate", "- Whole test: 67% (2 of 3)", "- composer-2.5: 100% (1 of 1)", "- gemini-4-argon: 0% (0 of 1)", "- research-note: 100% (1 of 1)", "| composer-2.5 | 0 | 1 | 0 | 0 | 0 |", "agree (8 needed): passed", "judged in the window: 1. Claude Inspector calls saved: 1", "about $4.75 of the $40 test cap (calibration $4.00, inspections $0.70, learning $0.05)", "[activity-book] Put the kids age range on the cover.", "Cursor (estimate): Cursor Models 3%", "Claude Max: Claude Max usage: 40%", "02:02 Rick stopped"]) assert.ok(md.includes(part), part);
  assert.ok(!md.includes("old rule"), "only rules learned in the window");
  assert.match(md, /Before the test \(the 7 days before\): 100% \(1 of 1\)/);
  assert.match(buildTestReport({ ...input, verdicts: [], jobs: [], escalatedItems: [], stops: [], rules: [] }), /no jobs yet[\s\S]*Rick did not stop/);
});

import { afterReport, NO_REPORT_YET, reportDue, testWindow } from "./schedule";

test("the report: one each morning from 8 AM New York while the test runs, and one final report right after its 24 hours", () => {
  const win = testWindow({ started_at: "2026-10-18T14:30:00Z", hours: 24 })!; // 10:30 AM ET Sunday to 10:30 AM ET Monday
  assert.equal(reportDue(new Date("2026-10-18T13:00:00Z"), win, NO_REPORT_YET), null, "not started");
  assert.equal(reportDue(new Date("2026-10-18T20:00:00Z"), win, NO_REPORT_YET), "morning", "it is after 8 AM ET: a first one (the day it started)");
  let st = afterReport(NO_REPORT_YET, "morning", new Date("2026-10-18T20:00:00Z"));
  assert.equal(reportDue(new Date("2026-10-18T22:00:00Z"), win, st), null, "once a day");
  assert.equal(reportDue(new Date("2026-10-19T11:00:00Z"), win, st), null, "7 AM ET Monday: too early");
  assert.equal(reportDue(new Date("2026-10-19T12:05:00Z"), win, st), "morning", "8:05 AM ET Monday: Michael's 8 AM report");
  st = afterReport(st, "morning", new Date("2026-10-19T12:05:00Z"));
  assert.equal(reportDue(new Date("2026-10-19T14:31:00Z"), win, st), "final", "the 24 hours are over");
  st = afterReport(st, "final", new Date("2026-10-19T14:31:00Z"));
  assert.equal(reportDue(new Date("2026-10-19T15:00:00Z"), win, st), null);
  assert.equal(reportDue(new Date("2026-10-25T15:00:00Z"), win, st), null);
  assert.equal(testWindow(null), null);
  assert.equal(reportDue(new Date("2026-10-19T15:00:00Z"), null, NO_REPORT_YET), null);
});

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("the report script runs on an empty Hermes folder (no crash, 'no jobs yet'), writes the report, and marks it done only after writing", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "report-home-"));
  const out = path.join(home, "out", "TEST-REPORT.md");
  const env = { ...process.env, HERMES_HOME: home, RICK_WORKER_JOBS_DIR: path.join(home, "jobs"), RICK_ROADMAP_TASKS_PATH: path.join(home, "T.json"), RICK_SCHEDULER_EVENTS_DIR: path.join(home, "ev") };
  const script = path.resolve(__dirname, "../../../scripts/rick-test-report.mts");
  const run = (args: string[]) => spawnSync(process.execPath, ["--import", "tsx", script, ...args], { env, encoding: "utf8", timeout: 100_000 });
  const ok = run(["--start", "2026-10-18T14:30:00Z", "--end", "2026-10-19T14:30:00Z", "--out", out, "--mark", "final"]);
  assert.equal(ok.status, 0, ok.stderr || ok.stdout);
  assert.match(fs.readFileSync(out, "utf8"), /# 24-hour no-limit test report[\s\S]*no jobs yet[\s\S]*Rick did not stop/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, "rick-test", "REPORT_STATE.json"), "utf8")).finalDone, true);
  // a script that cannot write anything is not marked done (the doctor tries again later)
  const home2 = fs.mkdtempSync(path.join(os.tmpdir(), "report-home2-"));
  fs.writeFileSync(path.join(home2, "rick-test"), "a file where the folder should be");
  fs.writeFileSync(path.join(home2, "blocker"), "x");
  const bad = spawnSync(process.execPath, ["--import", "tsx", script, "--start", "2026-10-18T14:30:00Z", "--end", "2026-10-19T14:30:00Z", "--out", path.join(home2, "blocker", "T.md"), "--mark", "final"], { env: { ...env, HERMES_HOME: home2 }, encoding: "utf8", timeout: 100_000 });
  assert.match(bad.stdout, /TEST_REPORT=NOT_WRITTEN/);
  assert.equal(fs.statSync(path.join(home2, "rick-test")).isFile(), true);
  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(home2, { recursive: true, force: true });
});

import { reportStep } from "./doctor-step";

test("the script does not mark a report done when Michael's copy could not be written, even if the Hermes copy was", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "report-home3-"));
  fs.writeFileSync(path.join(home, "blocker"), "x");
  const script = path.resolve(__dirname, "../../../scripts/rick-test-report.mts");
  const env = { ...process.env, HERMES_HOME: home, RICK_WORKER_JOBS_DIR: path.join(home, "jobs"), RICK_ROADMAP_TASKS_PATH: path.join(home, "T.json"), RICK_SCHEDULER_EVENTS_DIR: path.join(home, "ev") };
  const r = spawnSync(process.execPath, ["--import", "tsx", script, "--start", "2026-10-18T14:30:00Z", "--end", "2026-10-19T14:30:00Z", "--out", path.join(home, "blocker", "T.md"), "--mark", "final"], { env, encoding: "utf8", timeout: 100_000 });
  assert.match(r.stdout, /TEST_REPORT=NOT_WRITTEN/);
  assert.equal(fs.existsSync(path.join(home, "rick-test", "REPORT.md")), true, "the Hermes copy was written");
  assert.equal(fs.existsSync(path.join(home, "rick-test", "REPORT_STATE.json")), false, "but it is not marked done: the doctor will try again");
  fs.rmSync(home, { recursive: true, force: true });
});

test("the doctor's report step: not due = nothing; due = one start; a try in the last 30 minutes = wait; after 30 minutes it tries again", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "report-step-"));
  const calls: string[] = [];
  const spawn = (k: "morning" | "final") => { calls.push(k); };
  const at = (iso: string) => ({ hermesHome: home, now: new Date(iso), spawn });
  assert.equal(reportStep(at("2026-10-18T20:00:00Z")), "not-due", "no test file");
  fs.writeFileSync(path.join(home, "RICK_TEST_MODE.json"), JSON.stringify({ started_at: "2026-10-18T14:30:00Z", hours: 24 }));
  assert.equal(reportStep(at("2026-10-18T13:00:00Z")), "not-due", "before the test");
  assert.equal(reportStep(at("2026-10-18T20:00:00Z")), "started");
  assert.deepEqual(calls, ["morning"]);
  assert.equal(reportStep(at("2026-10-18T20:10:00Z")), "recently-tried", "the script has not marked it done yet");
  assert.equal(reportStep(at("2026-10-18T20:31:00Z")), "started", "30 minutes later it tries again");
  fs.mkdirSync(path.join(home, "rick-test"), { recursive: true });
  fs.writeFileSync(path.join(home, "rick-test", "REPORT_STATE.json"), JSON.stringify({ lastMorning: "2026-10-18", finalDone: false }));
  assert.equal(reportStep(at("2026-10-18T23:00:00Z")), "not-due", "the script marked the morning report done");
  assert.equal(reportStep(at("2026-10-19T15:00:00Z")), "started", "the 24 hours are over: the final report");
  assert.deepEqual(calls, ["morning", "morning", "final"]);
  fs.rmSync(home, { recursive: true, force: true });
});
