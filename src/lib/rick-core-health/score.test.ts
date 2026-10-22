import assert from "node:assert/strict";
import test from "node:test";
import { errorScore, render, total, TARGET, WEIGHTS, weakest, type Area } from "./score";

const area = (id: string, score: number): Area => ({ id, name: id, weight: WEIGHTS[id]!, score, line: "x", details: ["d"] });

test("weights add up to 100 and the total is the weighted average", () => {
  assert.equal(Object.values(WEIGHTS).reduce((a, b) => a + b, 0), 100);
  assert.equal(total(Object.keys(WEIGHTS).map((k) => area(k, 1))), 100);
  assert.equal(total(Object.keys(WEIGHTS).map((k) => area(k, 0))), 0);
  assert.equal(total([area("guards", 1), area("breaks", 0), area("drills", 0), area("suite", 0), area("security", 0), area("errors", 0)]), 25);
});

test("the weakest area is the one with the most points to gain, not just the lowest percent", () => {
  const w = weakest([area("guards", 0.1), area("errors", 0), area("suite", 0.9)]);
  assert.equal(w.id, "guards", "0.9 x 25 beats 1.0 x 10");
});

test("error score: at the baseline 0%, at a quarter of it 100%, between is a straight line, never outside 0..100", () => {
  assert.equal(errorScore(16, 16), 0);
  assert.equal(errorScore(4, 16), 1);
  assert.equal(errorScore(0, 16), 1);
  assert.equal(errorScore(10, 16), 0.5);
  assert.equal(errorScore(40, 16), 0);
  assert.equal(errorScore(0, 0), 1);
});

test("the CORE HEALTH page names the weakest area, the target and the weights", () => {
  const md = render({ at: "2026-10-18T17:00:00Z", areas: Object.keys(WEIGHTS).map((k) => area(k, k === "guards" ? 0.1 : 0.5)), baseline: null });
  assert.match(md, new RegExp(`target ${TARGET}%`));
  assert.match(md, /Weakest \(most points to gain\): guards\./);
  assert.match(md, /Weights: guards 25, breaks 20, drills 15, suite 15, security 15, errors 10/);
});

import { listenerCheckWithRetry, listenerCheck, abuseEvidence, securityScore, type RunResult, classifyMutation, countErrors, drillsScore, guardsScore, parseSuiteLog, SUITE_PENALTY, suiteScore } from "./score";

test("a missing input is NOT a perfect score: no lessons file, no suite log and no doctor log all count as unknown (0%)", () => {
  assert.equal(guardsScore(null, new Set()).score, 0);
  assert.match(guardsScore(null, new Set()).details[0]!, /INPUT MISSING/);
  assert.equal(suiteScore(null).score, 0);
  assert.equal(countErrors(null, new Date(), /x/), null);
  assert.equal(countErrors("   ", new Date(), /x/), null);
  assert.equal(guardsScore([], new Set()).score, 1, "an empty list of repeat lessons is a real 'nothing to guard'");
});

test("guards: only lessons with 5+ repeats count, and only a DONE fix task makes one guarded", () => {
  const lessons = [{ id: "L-025", repeats: 56, title: "a" }, { id: "L-004", repeats: 26, title: "b" }, { id: "L-011", repeats: 4, title: "small" }];
  const g = guardsScore(lessons, new Set(["L-004"]));
  assert.equal(g.score, 0.5);
  assert.ok(g.details.some((d) => d.startsWith("GUARDED L-004")) && g.details.some((d) => d.startsWith("open    L-025")) && !g.details.join(" ").includes("L-011"));
});

test("suite: failures are counted by FILE (from each failing entry's location line), once per file however many cases fail; a cut-off log is rejected", () => {
  const fail = (n: number, name: string, file: string) => `not ok ${n} - ${name}\n  ---\n  location: '/home/x/repo/${file}:80:1'\n  ...`;
  const log = ["TAP version 13", "ok 1 - a case", fail(2, "case one", "control-center/test/b.test.js"), fail(3, "case two", "control-center/test/b.test.js"), fail(4, "case three", "control-center/test/b.test.js"), "ok 5 - another", fail(6, "src/lib/d.test.ts", "src/lib/d.test.ts"), "# tests 120", "# pass 100", "# fail 20"].join("\n");
  const p = parseSuiteLog(log)!;
  assert.deepEqual([p.bad, p.tests, p.fail], [["control-center/test/b.test.js", "src/lib/d.test.ts"], 120, 20]);
  assert.equal(suiteScore(p).score, 1 - 2 * SUITE_PENALTY, "three failing cases in one file cost 10 points, not 30");
  assert.equal(suiteScore(parseSuiteLog("ok 1 - x/a.test.js\n# tests 1\n# fail 0"))!.score, 1);
  assert.equal(parseSuiteLog("ok 1 - x/a.test.js\nok 2 - x/b.test.js"), null, "no summary lines = the run was cut off");
  assert.equal(suiteScore({ total: 20, bad: Array.from({ length: 12 }, (_, i) => `f${i}`), tests: null, fail: null }).score, 0);
  assert.equal(SUITE_PENALTY, 0.1);
  assert.equal(parseSuiteLog("no tap here"), null);
});

test("drills: a scenario counts only when its drill passed; one with no drill never counts", () => {
  const s = [{ name: "disk", drill: 3 }, { name: "login", drill: 2 }, { name: "sleep", drill: null }];
  assert.equal(drillsScore(new Set([3]), s).score, 1 / 3);
  assert.equal(drillsScore(new Set([3, 2, 9]), s).score, 2 / 3);
  assert.deepEqual(drillsScore(new Set([3]), s).details.slice(1), ["DRILLED  disk", "FAILING  login", "no drill sleep"]);
});

test("break tests: caught only when the tests pass with the guard on and fail with it off", () => {
  assert.equal(classifyMutation({ found: true, controlPassed: true, mutatedPassed: false }).caught, true);
  assert.match(classifyMutation({ found: true, controlPassed: true, mutatedPassed: true }).why, /left every test passing/);
  assert.match(classifyMutation({ found: true, controlPassed: false, mutatedPassed: false }).why, /nothing is proven/);
  assert.match(classifyMutation({ found: false, controlPassed: true, mutatedPassed: false }).why, /not found/);
});

test("errors: counted per day and for the last 24 hours with the narrow pattern only", () => {
  const log = ["2026-10-17T10:00:00.000Z Skipped a step: x", "2026-10-18T09:00:00.000Z All fine", "2026-10-18T10:00:00.000Z Command failed: git", "2026-10-18T11:00:00.000Z Phone not sent (x)"].join("\n");
  const e = countErrors(log, new Date("2026-10-18T12:00:00Z"), /Skipped a step|Command failed|Phone not sent/)!;
  assert.deepEqual([e.last24, e.byDay.get("2026-10-17"), e.byDay.get("2026-10-18")], [2, 1, 2], "the 10-17 10:00 line is more than 24 hours old");
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { acquireLock, healthStep, markHandled, releaseLock } from "./health-step";

test("the doctor's health step: nothing before a baseline; one run per newly landed PR; a failed try waits 30 minutes; the script's own mark ends it", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "health-step-"));
  const calls: number[][] = [];
  const at = (iso: string, prs: number[]) => healthStep({ hermesHome: home, now: new Date(iso), consumedPrs: prs, spawn: (n) => { calls.push(n); } });
  assert.equal(at("2026-10-18T17:00:00Z", [780, 781]), "no-baseline");
  fs.mkdirSync(path.join(home, "rick-health"));
  fs.writeFileSync(path.join(home, "rick-health", "baseline.json"), "{}");
  assert.equal(at("2026-10-18T17:00:00Z", [780, 781]), "started");
  assert.deepEqual(calls, [[780, 781]]);
  assert.equal(at("2026-10-18T17:10:00Z", [780, 781]), "recently-tried");
  assert.equal(at("2026-10-18T17:31:00Z", [780, 781]), "started", "the script never marked it done: try again");
  markHandled(path.join(home, "rick-health"), [780, 781], new Date("2026-10-18T18:00:00Z"));
  assert.equal(at("2026-10-18T18:30:00Z", [780, 781]), "up-to-date");
  assert.equal(at("2026-10-18T18:31:00Z", [780, 781, 784]), "started", "a newer landing");
  assert.deepEqual(calls, [[780, 781], [780, 781], [784]]);
  markHandled(path.join(home, "rick-health"), [784], new Date("2026-10-18T19:00:00Z"));
  assert.equal(at("2026-10-18T19:10:00Z", [779, 780, 781, 784]), "started", "an older landing that shows up late is still measured (no number high-water mark)");
  assert.deepEqual(calls[3], [779]);
  assert.equal(at("2026-10-18T19:31:00Z", []), "up-to-date");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, "rick-health", "STATE.json"), "utf8")).handled, [780, 781, 784]);
  fs.rmSync(home, { recursive: true, force: true });
});

test("the doctor really calls the health step, in its own try block (removing the call or sharing the report's try fails this)", () => {
  const src = fs.readFileSync(path.resolve(__dirname, "../../../scripts/rick-loop-doctor.mts"), "utf8");
  assert.match(src, /import \{ healthStep \} from "\.\.\/src\/lib\/rick-core-health\/health-step"/);
  assert.match(src, /try \{\s*\n\s*const health = healthStep\(\{[\s\S]*?"--mark-pr", prs\.join\(","\)[\s\S]*?Core Health step skipped/, "its own try, its own 'skipped' line");
});

import { ERR_PATTERN, MUTATIONS } from "./targets";

test("the break-test targets are real: every line the tool switches off still exists in the repo (a moved guard is noticed here, not silently scored)", () => {
  const root = path.resolve(__dirname, "../../..");
  for (const m of MUTATIONS) assert.ok(fs.readFileSync(path.join(root, m.file), "utf8").includes(m.find), `${m.guard}: ${m.file} no longer contains the line to switch off`);
  assert.equal(new Set(MUTATIONS.map((m) => m.guard)).size, MUTATIONS.length);
  assert.ok(MUTATIONS.length >= 6, "approvals, merger, spending cap, notification rule, secret scan, kill switch");
});

test("the error pattern counts real doctor errors and leaves normal inspection flow alone", () => {
  for (const line of ["Skipped a step: git timed out", "Command failed: /usr/bin/git", "Phone not sent (NTFY)", "DOCTOR_TREE_SYNTAX_ERROR=x", "Core Health step skipped: x"]) assert.match(line, ERR_PATTERN, line);
  for (const line of ["Could not publish a gate for pull request 5: INSPECTOR_QUEUED:RUNNING", "Launched the next task", "Pull request 3 is waiting for the Inspector."]) assert.doesNotMatch(line, ERR_PATTERN, line);
});

test("health step: a fresh run lock means 'running' (no pile-up); a stale lock does not; an old suite log asks for a refresh and a young one does not", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "health-lock-"));
  fs.mkdirSync(path.join(home, "rick-health"));
  fs.writeFileSync(path.join(home, "rick-health", "baseline.json"), "{}");
  const spawned: Array<[number[], boolean]> = [];
  const at = (iso: string) => healthStep({ hermesHome: home, now: new Date(iso), consumedPrs: [900], spawn: (pr, refresh) => { spawned.push([pr, refresh]); } });
  fs.writeFileSync(path.join(home, "rick-health", "RUN.lock"), JSON.stringify({ at: "2026-10-18T17:00:00Z" }));
  assert.equal(at("2026-10-18T17:30:00Z"), "running");
  assert.deepEqual(spawned, []);
  assert.equal(at("2026-10-18T19:00:00Z"), "started", "a lock older than 90 minutes is stale");
  assert.deepEqual(spawned, [[[900], true]], "no suite log yet: refresh it");
  fs.writeFileSync(path.join(home, "rick-health", "suite.log"), "ok 1 - a");
  fs.rmSync(path.join(home, "rick-health", "RUN.lock"), { force: true });
  fs.rmSync(path.join(home, "rick-health", "TRIED.json"), { force: true });
  assert.equal(at(new Date(Date.now() + 60_000).toISOString()), "started");
  assert.deepEqual(spawned[1], [[900], false], "a young suite log is not refreshed");
  fs.rmSync(home, { recursive: true, force: true });
});

test("run lock: taken atomically (a second taker is refused), released only by its owner, and a stale one is taken over", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "health-atomic-"));
  const lock = path.join(dir, "RUN.lock");
  const t0 = new Date("2026-10-18T17:00:00Z");
  assert.equal(acquireLock(lock, t0, 111), true);
  assert.equal(acquireLock(lock, new Date("2026-10-18T17:10:00Z"), 222), false, "held by 111");
  releaseLock(lock, 222);
  assert.ok(fs.existsSync(lock), "another pid cannot release it");
  assert.equal(acquireLock(lock, new Date("2026-10-18T18:45:00Z"), 333), true, "older than 90 minutes: stale, taken over");
  releaseLock(lock, 111);
  assert.ok(fs.existsSync(lock), "the run that outlived its lock must not delete the new owner's lock");
  releaseLock(lock, 333);
  assert.ok(!fs.existsSync(lock));
  fs.rmSync(dir, { recursive: true, force: true });
});

import { spawnSync } from "node:child_process";

test("assembly: the real script, run against a temporary home with a saved suite log, reports the suite, the missing drills input rules and writes nothing without --write", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "health-assembly-"));
  fs.mkdirSync(path.join(home, "rick-health"));
  fs.mkdirSync(path.join(home, "rick-loop-doctor"));
  fs.writeFileSync(path.join(home, "rick-health", "suite.log"), "ok 1 - x/a.test.js\nnot ok 2 - x/b.test.js\n# tests 5\n# pass 4\n# fail 1\n");
  const page = path.join(home, "PAGE.md");
  const r = spawnSync(process.execPath, [...process.execArgv, path.resolve(__dirname, "../../../scripts/rick-core-health.mts"), "--no-mutations", "--no-drills"], { encoding: "utf8", env: { ...process.env, HERMES_HOME: home, RICK_CORE_HEALTH_PAGE: page }, timeout: 120_000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /FAILING x\/b\.test\.js/);
  assert.match(r.stdout, /1 test file\(s\) failing/);
  assert.match(r.stdout, /INPUT MISSING: the doctor log/, "a missing log is unknown, never perfect");
  assert.ok(!fs.existsSync(page), "no --write, no page");
  fs.rmSync(home, { recursive: true, force: true });
});

test("security: abuse credit needs every run to complete affirmatively; failing, timed-out, malformed or empty runs give none; the area is thirds", () => {
  const smoke = (o: Partial<RunResult> = {}): RunResult => ({ name: "smoke", kind: "smoke", status: 0, stdout: "x\nRICK_SECURITY_ABUSE_SMOKE=PASS\n", ...o });
  const tests = (o: Partial<RunResult> = {}): RunResult => ({ name: "tests", kind: "tests", status: 0, stdout: "# pass 14\n# fail 0\n", ...o });
  assert.equal(abuseEvidence([smoke(), tests()]).ok, true);
  assert.equal(abuseEvidence([]).ok, false, "nothing configured");
  assert.equal(abuseEvidence([smoke({ stdout: "" }), tests()]).ok, false, "no PASS line");
  assert.equal(abuseEvidence([smoke(), tests({ stdout: "# pass 0\n# fail 0\n" })]).ok, false, "nothing ran");
  assert.equal(abuseEvidence([smoke(), tests({ stdout: "# pass 13\n# fail 1\n", status: 1 })]).ok, false, "a failure");
  assert.equal(abuseEvidence([smoke(), tests({ stdout: "garbage" })]).ok, false, "malformed");
  assert.equal(abuseEvidence([smoke({ status: null, error: "spawnSync ETIMEDOUT" }), tests()]).ok, false, "timed out");
  assert.equal(securityScore({ secretScan: true, notPublic: true, abuse: true }), 1);
  assert.equal(securityScore({ secretScan: true, notPublic: false, abuse: true }), 2 / 3);
  assert.equal(securityScore({ secretScan: false, notPublic: false, abuse: false }), 0);
});

test("assembly with --write --baseline --mark-pr: writes the page, baseline.json and history, marks the landings, and releases the lock", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "health-write-"));
  fs.mkdirSync(path.join(home, "rick-loop-doctor"));
  fs.mkdirSync(path.join(home, "rick-health"));
  fs.writeFileSync(path.join(home, "rick-health", "suite.log"), "ok 1 - a\n# tests 1\n# fail 0\n");
  const page = path.join(home, "PAGE.md");
  const r = spawnSync(process.execPath, [...process.execArgv, path.resolve(__dirname, "../../../scripts/rick-core-health.mts"), "--write", "--baseline", "--no-mutations", "--no-drills", "--mark-pr", "801,802"], { encoding: "utf8", env: { ...process.env, HERMES_HOME: home, RICK_CORE_HEALTH_PAGE: page }, timeout: 240_000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /CORE_HEALTH=WRITTEN/);
  assert.match(fs.readFileSync(page, "utf8"), /^# CORE HEALTH/);
  const d = path.join(home, "rick-health");
  assert.ok(JSON.parse(fs.readFileSync(path.join(d, "baseline.json"), "utf8")).areas.security !== undefined);
  assert.equal(fs.readFileSync(path.join(d, "history.jsonl"), "utf8").trim().split("\n").length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, "STATE.json"), "utf8")).handled, [801, 802]);
  assert.ok(!fs.existsSync(path.join(d, "RUN.lock")), "lock released");
  fs.rmSync(home, { recursive: true, force: true });
});

import { collectBreaks, evaluateMutation, judgeRun, suiteRunCompleted, type MutationIo, type RunOut } from "./break-collector";

const ok: RunOut = { status: 0, stdout: "# pass 5\n# fail 0\n" };
const bad: RunOut = { status: 1, stdout: "# pass 3\n# fail 2\n" };
const mut = { guard: "g", file: "f.ts", find: "return false;", replace: "return true;", run: ["t"] };
/** A fake repo: one file, and a runner that answers by whether the guard line is still there. */
function fakeIo(on: RunOut, off: RunOut, text = "x\nreturn false;\n") {
  let file = text;
  const writes: string[] = [];
  const io: MutationIo = { read: () => file, write: (_f, t) => { file = t; writes.push(t); }, run: () => (file.includes("return false;") ? on : off) };
  return { io, writes, current: () => file, original: text };
}

test("break collector: a guard is CAUGHT only when the control passes and the guard-off run really fails", () => {
  const f = fakeIo(ok, bad);
  assert.deepEqual(evaluateMutation(mut, f.io), { caught: true, why: "" });
  assert.equal(f.current(), f.original, "the file is always put back");
});

test("break collector: a surviving mutation, a failing control and a missing guard line are misses with a reason", () => {
  assert.match(evaluateMutation(mut, fakeIo(ok, ok).io).why, /left every test passing/);
  assert.match(evaluateMutation(mut, fakeIo(bad, bad).io).why, /fail even with the guard on/);
  assert.match(evaluateMutation(mut, fakeIo(ok, bad, "nothing here\n").io).why, /not found/);
});

test("break collector: timeouts, signals, spawn failures and output without a summary are never a catch (failure-as-success)", () => {
  const timeout: RunOut = { status: null, signal: "SIGTERM", stdout: "" };
  const spawnFail: RunOut = { status: null, stdout: "", error: "spawnSync npx ENOENT" };
  const noSummary: RunOut = { status: 1, stdout: "TAP version 13\nnot ok 1 - x\n" };
  for (const off of [timeout, spawnFail, noSummary]) {
    const f = fakeIo(ok, off);
    const r = evaluateMutation(mut, f.io);
    assert.equal(r.caught, false);
    assert.match(r.why, /broken, not a catch/);
    assert.equal(f.current(), f.original);
  }
  assert.match(evaluateMutation(mut, fakeIo(timeout, bad).io).why, /control run is broken/);
  assert.equal(judgeRun({ status: 0, stdout: "# pass 0\n# fail 0\n" }).state, "broken", "exit 0 with nothing run is not a pass");
  assert.equal(judgeRun({ status: 1, stdout: "# pass 1\n# fail 0\n" }).state, "broken", "a non-zero exit with no failing test is not a catch");
});

test("break collector: a smoke script (no TAP) passes on exit 0 with its success line, fails when an assertion throws, and a timeout or a missing line is broken", () => {
  const M = "SMOKE=PASS";
  assert.equal(judgeRun({ status: 0, stdout: "a\nSMOKE=PASS\n" }, M).state, "pass");
  assert.equal(judgeRun({ status: 1, stdout: "partial\n", stderr: "AssertionError [ERR_ASSERTION]: x" }, M).state, "fail");
  assert.equal(judgeRun({ status: 0, stdout: "nothing\n" }, M).state, "broken");
  assert.equal(judgeRun({ status: null, signal: "SIGTERM", stdout: "" }, M).state, "broken");
  assert.equal(judgeRun({ status: 1, stdout: "SMOKE=PASS\n" }, M).state, "broken");
});

test("assembly, all six areas and the total from known inputs: guards, suite and security come out as computed; missing guard evidence is 0%, never 100%", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "health-six-"));
  fs.mkdirSync(path.join(home, "rick-loop-doctor"));
  fs.mkdirSync(path.join(home, "rick-health"));
  fs.writeFileSync(path.join(home, "rick-health", "suite.log"), "not ok 1 - a\n  ---\n  location: '/r/control-center/test/a.test.js:1:1'\n  ...\nok 2 - b\n# tests 4\n# fail 1\n");
  fs.writeFileSync(path.join(home, "rick-loop-doctor", "LOG.txt"), "2026-10-18T10:00:00.000Z All fine\n");
  const ledger = path.join(home, "tasks.json");
  fs.writeFileSync(ledger, JSON.stringify({ tasks: [{ roadmap_item: "loop-lesson-fix-l-001", state: "DONE" }, { roadmap_item: "loop-lesson-fix-l-002", state: "READY" }] }));
  const run = () => spawnSync(process.execPath, [...process.execArgv, path.resolve(__dirname, "../../../scripts/rick-core-health.mts"), "--no-mutations", "--no-drills"], { encoding: "utf8", env: { ...process.env, HERMES_HOME: home, RICK_CORE_HEALTH_PAGE: path.join(home, "P.md"), RICK_ROADMAP_TASKS_PATH: ledger }, timeout: 240_000 });
  const row = (out: string, name: string) => new RegExp(`\\| ${name} \\| \\d+ \\| ([\\d.]+)%`).exec(out)?.[1];
  // no lessons-status.json: the most heavily weighted area has no evidence and must be 0
  let r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(row(r.stdout, "Repeat-mistake guards"), "0");
  assert.equal(row(r.stdout, "Test suite green"), "90", "one failing file costs 10 points");
  assert.equal(row(r.stdout, "Break tests"), "0", "skipped is 0");
  assert.equal(row(r.stdout, "Drills"), "0", "skipped is 0");
  // with the lesson evidence: 1 of 2 repeat lessons is guarded
  fs.writeFileSync(path.join(home, "rick-loop-doctor", "lessons-status.json"), JSON.stringify({ repeats: [{ id: "L-001", repeats: 6, title: "a" }, { id: "L-002", repeats: 9, title: "b" }] }));
  r = run();
  assert.equal(row(r.stdout, "Repeat-mistake guards"), "50");
  assert.match(r.stdout, /GUARDED L-001/);
  assert.match(r.stdout, /open +L-002/);
  const security = Number(row(r.stdout, "Security"));
  assert.ok(security > 0 && security <= 100);
  fs.rmSync(home, { recursive: true, force: true });
});

test("a failed suite refresh keeps the old log, leaves the landing pending and exits non-zero; a complete refresh replaces the log and marks it handled", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "health-refresh-"));
  const d = path.join(home, "rick-health");
  fs.mkdirSync(d);
  fs.mkdirSync(path.join(home, "rick-loop-doctor"));
  const old = "ok 1 - x/old.test.js\n# tests 1\n# fail 0\n";
  fs.writeFileSync(path.join(d, "suite.log"), old);
  const run = (cmd: string[]) => spawnSync(process.execPath, [...process.execArgv, path.resolve(__dirname, "../../../scripts/rick-core-health.mts"), "--write", "--no-mutations", "--no-drills", "--refresh-suite", "--mark-pr", "810"], { encoding: "utf8", env: { ...process.env, HERMES_HOME: home, RICK_CORE_HEALTH_PAGE: path.join(home, "P.md"), RICK_HEALTH_SUITE_CMD: JSON.stringify(cmd) }, timeout: 240_000 });
  let r = run(["node", "-e", "console.log('ok 1 - x/a.test.js')"]);
  assert.equal(r.status, 2, "cut-off run: non-zero");
  assert.match(r.stdout, /SUITE_REFRESH_FAILED/);
  assert.equal(fs.readFileSync(path.join(d, "suite.log"), "utf8"), old, "the old log is kept");
  assert.ok(!fs.existsSync(path.join(d, "STATE.json")), "the landing stays pending");
  const failed = fs.readFileSync(path.join(d, "suite.failed.log"), "utf8");
  assert.match(failed, /suite refresh failed .*: the suite output has no summary/, "why it failed is on the first line");
  assert.match(failed, /ok 1 - x\/a\.test\.js/, "what the run printed is kept for the morning");
  r = run(["node", "-e", "console.log('ok 1 - x/new.test.js\\n# tests 3\\n# fail 0')"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(path.join(d, "suite.log"), "utf8"), /new\.test\.js/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, "STATE.json"), "utf8")).handled, [810]);
  fs.rmSync(home, { recursive: true, force: true });
});

test("a suite refresh is completed only when it was not killed and its exit code agrees with its summary; a red suite that finished is accepted", () => {
  const green = "# tests 5\n# pass 5\n# fail 0\n# cancelled 0\n";
  const red = "# tests 5\n# pass 4\n# fail 1\n# cancelled 0\n";
  assert.equal(suiteRunCompleted({ status: 0, stdout: green }).ok, true);
  assert.equal(suiteRunCompleted({ status: 1, stdout: red }).ok, true, "a red suite is what is being measured");
  assert.equal(suiteRunCompleted({ status: null, signal: "SIGTERM", stdout: green }).ok, false, "killed");
  assert.match(suiteRunCompleted({ status: null, signal: "SIGTERM", stdout: green }).why, /killed/);
  assert.equal(suiteRunCompleted({ status: null, stdout: green, error: "spawnSync ETIMEDOUT" }).ok, false, "timeout error");
  assert.equal(suiteRunCompleted({ status: null, stdout: green }).ok, false, "no exit code");
  assert.equal(suiteRunCompleted({ status: 0, stdout: red }).ok, false, "exit 0 but failures");
  assert.equal(suiteRunCompleted({ status: 1, stdout: green }).ok, false, "non-zero exit but nothing failed");
  assert.equal(suiteRunCompleted({ status: 0, stdout: "ok 1 - a" }).ok, false, "no summary");
});

test("assembly totals agree everywhere: the page total, baseline.json and history.jsonl equal the weights times the area scores shown on the page", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "health-total-"));
  fs.mkdirSync(path.join(home, "rick-loop-doctor"));
  fs.mkdirSync(path.join(home, "rick-health"));
  fs.writeFileSync(path.join(home, "rick-health", "suite.log"), "not ok 1 - a\n  ---\n  location: '/r/control-center/test/a.test.js:1:1'\n  ...\n# tests 2\n# fail 1\n");
  fs.writeFileSync(path.join(home, "rick-loop-doctor", "lessons-status.json"), JSON.stringify({ repeats: [{ id: "L-001", repeats: 6, title: "a" }, { id: "L-002", repeats: 9, title: "b" }] }));
  const ledger = path.join(home, "tasks.json");
  fs.writeFileSync(ledger, JSON.stringify({ tasks: [{ roadmap_item: "loop-lesson-fix-l-001", state: "DONE" }] }));
  const page = path.join(home, "P.md");
  const r = spawnSync(process.execPath, [...process.execArgv, path.resolve(__dirname, "../../../scripts/rick-core-health.mts"), "--write", "--baseline", "--no-mutations", "--no-drills"], { encoding: "utf8", env: { ...process.env, HERMES_HOME: home, RICK_CORE_HEALTH_PAGE: page, RICK_ROADMAP_TASKS_PATH: ledger }, timeout: 240_000 });
  assert.equal(r.status, 0, r.stderr);
  const md = fs.readFileSync(page, "utf8");
  const rows = [...md.matchAll(/^\| ([^|]+) \| (\d+) \| ([\d.]+)% \|/gm)].map((m) => ({ name: m[1]!, weight: Number(m[2]), pct: Number(m[3]) }));
  assert.equal(rows.length, 6);
  assert.equal(rows.reduce((a, x) => a + x.weight, 0), 100);
  const expected = Math.round(rows.reduce((a, x) => a + (x.weight * x.pct) / 100, 0) * 10) / 10;
  const shown = Number(/^\*\*([\d.]+)%\*\*/m.exec(md.split("\n").find((l) => l.startsWith("**")) ?? "")?.[1]);
  const d = path.join(home, "rick-health");
  const base = JSON.parse(fs.readFileSync(path.join(d, "baseline.json"), "utf8")).total as number;
  const hist = JSON.parse(fs.readFileSync(path.join(d, "history.jsonl"), "utf8").trim().split("\n").pop()!).total as number;
  assert.ok(Math.abs(shown - expected) <= 0.15, `page ${shown} vs ${expected}`);
  assert.equal(base, shown);
  assert.equal(hist, shown);
  assert.notEqual(shown, 100, "a hard-coded 100 would not pass");
  fs.rmSync(home, { recursive: true, force: true });
});

test("smoke scripts: only a thrown ASSERTION is a catch; a syntax error, a missing import or any other crash is broken (failure-as-success, L-001)", () => {
  const M = "SMOKE=PASS";
  assert.equal(judgeRun({ status: 1, stdout: "", stderr: "AssertionError [ERR_ASSERTION]: gate must be refused" }, M).state, "fail");
  assert.equal(judgeRun({ status: 1, stdout: "partial\n" }, M).state, "broken", "no evidence of an assertion");
  assert.equal(judgeRun({ status: 1, stdout: "", stderr: "SyntaxError: Unexpected token" }, M).state, "broken");
  assert.equal(judgeRun({ status: 1, stdout: "", stderr: "Error: Cannot find module './x'" }, M).state, "broken");
  assert.equal(judgeRun({ status: 1, stdout: "", stderr: "TypeError: x is not a function" }, M).state, "broken");
  assert.match(judgeRun({ status: 1, stdout: "", stderr: "SyntaxError: Unexpected token" }, M).why, /does not prove the guard/);
});

test("the break-test area from the production aggregation: caught, missed and broken results give the exact fraction and details", () => {
  const ok: RunOut = { status: 0, stdout: "# pass 5\n# fail 0\n" };
  const bad: RunOut = { status: 1, stdout: "# pass 3\n# fail 2\n" };
  const broken: RunOut = { status: null, signal: "SIGTERM", stdout: "" };
  const muts = [
    { guard: "caught-one", file: "a.ts", find: "ON", replace: "OFF", run: ["t", "a"] },
    { guard: "missed-one", file: "b.ts", find: "ON", replace: "OFF", run: ["t", "b"] },
    { guard: "broken-one", file: "c.ts", find: "ON", replace: "OFF", run: ["t", "c"] },
    { guard: "moved-one", file: "d.ts", find: "ON", replace: "OFF", run: ["t", "d"] },
  ];
  const files: Record<string, string> = { "a.ts": "ON", "b.ts": "ON", "c.ts": "ON", "d.ts": "nothing" };
  const io: MutationIo = {
    read: (f) => files[f]!,
    write: (f, t) => { files[f] = t; },
    run: (cmd) => { const f = `${cmd[1]}.ts`; const on = files[f]!.includes("ON"); if (cmd[1] === "a") return on ? ok : bad; if (cmd[1] === "b") return ok; if (cmd[1] === "c") return on ? ok : broken; return ok; },
  };
  const r = collectBreaks(muts, io);
  assert.deepEqual([r.caught, r.total, r.score], [1, 4, 0.25]);
  assert.equal(r.details[0], "CAUGHT  caught-one");
  assert.match(r.details[1]!, /^MISSED +missed-one: switching it off left every test passing/);
  assert.match(r.details[2]!, /^MISSED +broken-one: the run with the guard off is broken, not a catch/);
  assert.match(r.details[3]!, /^MISSED +moved-one: the line to switch off was not found/);
  assert.deepEqual(collectBreaks([], io), { caught: 0, total: 0, score: 0, details: [] }, "no guards: 0, never perfect");
  assert.deepEqual(files, { "a.ts": "ON", "b.ts": "ON", "c.ts": "ON", "d.ts": "nothing" }, "every file is put back");
});

test("an unparseable or timestamp-free doctor log is unknown (null), never zero errors", () => {
  const pat = /Skipped a step/;
  assert.equal(countErrors("garbage with no dates\nanother line", new Date("2026-10-18T12:00:00Z"), pat), null);
  assert.equal(countErrors("   \n", new Date("2026-10-18T12:00:00Z"), pat), null);
  assert.notEqual(countErrors("2026-10-18T10:00:00.000Z All fine", new Date("2026-10-18T12:00:00Z"), pat), null);
});

test("the listener check: credit only for a completed query that reported at least one address, all loopback; a timeout with partial output earns nothing", () => {
  assert.equal(listenerCheck({ status: 0, stdout: "127.0.0.1\r\n::1\r\n" }).ok, true);
  assert.equal(listenerCheck({ status: 0, stdout: "127.0.0.1\n0.0.0.0\n" }).ok, false, "one public listener");
  assert.equal(listenerCheck({ status: 0, stdout: "" }).ok, false, "nothing reported");
  assert.equal(listenerCheck({ status: null, signal: "SIGTERM", stdout: "127.0.0.1\n" }).ok, false, "timed out after partial loopback output");
  assert.match(listenerCheck({ status: null, signal: "SIGTERM", stdout: "127.0.0.1\n" }).why, /killed/);
  assert.equal(listenerCheck({ status: null, stdout: "127.0.0.1", error: "spawnSync powershell.exe ETIMEDOUT" }).ok, false);
  assert.equal(listenerCheck({ status: 1, stdout: "127.0.0.1\n" }).ok, false, "non-zero exit");
});

test("lock: a file created a moment ago whose JSON is not written yet is HELD (two owners cannot both take it); an old empty one is stale", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lock-race-"));
  try {
    const lock = path.join(dir, "RUN.lock");
    fs.writeFileSync(lock, "");
    assert.equal(acquireLock(lock, new Date(), 222), false, "just created, empty: held");
    assert.ok(fs.existsSync(lock));
    const old = new Date(Date.now() - 3 * 3_600_000);
    fs.utimesSync(lock, old, old);
    assert.equal(acquireLock(lock, new Date(), 333), true, "an empty lock three hours old is stale");
    assert.equal(JSON.parse(fs.readFileSync(lock, "utf8")).pid, 333);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the listener query is retried: a first run that times out and a second that completes earns the credit; two timeouts earn nothing; a completed bad answer is not retried", () => {
  const seq = (...runs: Array<Parameters<typeof listenerCheck>[0]>) => { let i = 0; const calls = { n: 0 }; return { run: () => { calls.n++; return runs[Math.min(i++, runs.length - 1)]!; }, calls }; };
  const timeout = { status: null, signal: "SIGTERM", stdout: "" } as const;
  const good = { status: 0, stdout: "127.0.0.1\n" } as const;
  const exposed = { status: 0, stdout: "0.0.0.0\n" } as const;
  let s = seq(timeout, good);
  assert.deepEqual([listenerCheckWithRetry(s.run).ok, listenerCheckWithRetry(seq(timeout, good).run).attempts], [true, 2]);
  s = seq(timeout, timeout);
  const two = listenerCheckWithRetry(s.run);
  assert.equal(two.ok, false);
  assert.equal(s.calls.n, 2);
  assert.match(two.why, /killed/);
  s = seq(exposed, good);
  assert.equal(listenerCheckWithRetry(s.run).ok, false, "a completed answer with a public listener is the answer");
  assert.equal(s.calls.n, 1, "and is not retried");
  s = seq(good);
  assert.equal(listenerCheckWithRetry(s.run).attempts, 1);
});

test("a test run or a mixed run can never write the real page or the real baseline: it is refused and the files stay as they were", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "health-real-"));
  const realPage = path.join(home, "REAL CORE HEALTH.md");
  const realHermes = path.join(home, "real-hermes");
  fs.mkdirSync(path.join(realHermes, "rick-health"), { recursive: true });
  fs.mkdirSync(path.join(realHermes, "rick-loop-doctor"), { recursive: true });
  fs.writeFileSync(realPage, "THE REAL PAGE\n");
  fs.writeFileSync(path.join(realHermes, "rick-health", "baseline.json"), '{"total":49.8}\n');
  const script = path.resolve(__dirname, "../../../scripts/rick-core-health.mts");
  const base = { ...process.env, RICK_CORE_HEALTH_REAL_PAGE: realPage, RICK_CORE_HEALTH_REAL_HERMES: realHermes } as NodeJS.ProcessEnv;
  delete base.RICK_CORE_HEALTH_PAGE;
  delete base.HERMES_HOME;
  const run = (env: Record<string, string | undefined>, args: string[] = ["--write", "--baseline", "--no-mutations", "--no-drills"]) => spawnSync(process.execPath, [...process.execArgv, script, ...args], { encoding: "utf8", env: { ...base, ...env } as NodeJS.ProcessEnv });
  const unchanged = () => fs.readFileSync(realPage, "utf8") === "THE REAL PAGE\n" && fs.readFileSync(path.join(realHermes, "rick-health", "baseline.json"), "utf8") === '{"total":49.8}\n';
  try {
    // 1. a test run (the wrapper sets RICK_TEST_RUN) that points at the real defaults
    let r = run({ RICK_TEST_RUN: "1" });
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.match(r.stdout, /CORE_HEALTH=REFUSED_REAL_FILES/);
    assert.ok(unchanged(), "test run: the real files are untouched");
    // 2. the real page with some other Hermes folder
    r = run({ HERMES_HOME: path.join(home, "other-hermes") });
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.ok(unchanged(), "mixed run: the real files are untouched");
    // 3. a test run with its own page and its own Hermes folder is allowed (that is how the other tests work)
    fs.mkdirSync(path.join(home, "mine", "rick-health"), { recursive: true });
    fs.mkdirSync(path.join(home, "mine", "rick-loop-doctor"), { recursive: true });
    r = run({ RICK_TEST_RUN: "1", HERMES_HOME: path.join(home, "mine"), RICK_CORE_HEALTH_PAGE: path.join(home, "mine-page.md") });
    assert.notEqual(r.status, 3, r.stdout + r.stderr);
    assert.ok(unchanged());
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
