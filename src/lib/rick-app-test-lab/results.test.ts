import assert from "node:assert/strict";
import test from "node:test";
import { buildResults, crashLines, parseJunit, parseRequestLog, renderLines, requestChecks, unexpectedErrors } from "./results";

const JUNIT = `<?xml version="1.0"?><testsuites><testsuite name="Test Suite" tests="2" failures="1">
<testcase id="01-sign-in" name="01 sign in" classname="01-sign-in" time="12.5" status="SUCCESS"/>
<testcase id="04-stop" name="04 stop opens confirm only" classname="04-stop" time="3.0" status="ERROR"><failure message="Assertion is false: &quot;Stop everything now?&quot; is visible">at step 7</failure></testcase>
</testsuite></testsuites>`;

const PHONE = { serial: "emulator-5554", android: "14", accel: "WHPX is installed and usable", bootedByLab: true, bootSeconds: 64, shutDown: "yes" as const };
const APK = { file: "app.apk", versionName: "4", sha256: "abc", sizeBytes: 5_000_000 };
const TWO = ["01 sign in", "04 stop opens confirm only"];
const GOOD_LOG = [
  { method: "POST", path: "/api/app/v1/login", body: { password: "(hidden)" }, status: 401 },
  { method: "POST", path: "/api/app/v1/login", body: { password: "(hidden)" }, status: 200 },
  { method: "GET", path: "/api/app/v1/home", status: 200 },
  { method: "POST", path: "/api/app/v1/budget/reading", body: { service: "cursor", values: { cursor_models_pct: "42", other_models_pct: "100" } }, status: 200 },
  { method: "GET", path: "/lab/mode", lab: true, status: 200 },
  { method: "GET", path: "/api/app/v1/home", status: 0, dropped: true },
].map((x) => JSON.stringify(x)).join("\n");
const ERRORS = "--------- beginning of main\n10-22 10:08:41.724 E/FrameTracker(11715): force finish cuj, time out: J<IME_INSETS_ANIMATION::0@1@com.michaelhall.rick>\n10-22 10:09:00.000 E/libprocessgroup(1): Failed to kill process cgroup uid 10190 pid 11715 in 220ms (com.michaelhall.rick)\n";

test("parseJunit: one row per flow, the failure message kept and unescaped", () => {
  const rows = parseJunit(JUNIT);
  assert.deepEqual(rows.map((r) => [r.name, r.passed, r.seconds]), [["01 sign in", true, 12.5], ["04 stop opens confirm only", false, 3]]);
  assert.equal(rows[1]!.failure, 'Assertion is false: "Stop everything now?" is visible');
  assert.deepEqual(parseJunit(""), []);
});

test("crashLines: only crashes of the Rick app count", () => {
  const log = ["--------- beginning of crash", "E AndroidRuntime: FATAL EXCEPTION: main", "E AndroidRuntime: Process: com.michaelhall.rick, PID: 12", "", "E AndroidRuntime: FATAL EXCEPTION: main", "E AndroidRuntime: Process: com.other.app, PID: 9", "I ActivityManager: Process com.michaelhall.rick (pid 12) has died"].join("\n");
  const hits = crashLines(log);
  assert.equal(hits.length, 2, hits.join("|"));
  assert.ok(hits.every((h) => !h.includes("com.other.app")));
  assert.deepEqual(crashLines("I ok: nothing happened"), []);
  assert.deepEqual(crashLines("10-22 10:10:00.000 E/ActivityManager(1): ANR in com.michaelhall.rick (com.michaelhall.rick/.MainActivity)"), ["10-22 10:10:00.000 E/ActivityManager(1): ANR in com.michaelhall.rick (com.michaelhall.rick/.MainActivity)"], "an ANR in the system log counts");
});

test("unexpectedErrors: error lines naming the app count unless they are on the harmless list", () => {
  assert.deepEqual(unexpectedErrors(ERRORS), []);
  const bad = `${ERRORS}10-22 10:11:00.000 E/AndroidRuntime(11715): java.lang.IllegalStateException in com.michaelhall.rick\n10-22 10:11:01.000 E/OtherApp(5): com.other.app failed\n`;
  assert.deepEqual(unexpectedErrors(bad).length, 1);
  assert.match(unexpectedErrors(bad)[0]!, /IllegalStateException/);
});

test("requestChecks: Pause and STOP must send nothing, the reading exactly once", () => {
  const good = requestChecks(parseRequestLog(GOOD_LOG));
  assert.ok(good.every((c) => c.ok), JSON.stringify(good));
  const bad = requestChecks(parseRequestLog(`${GOOD_LOG}\n${JSON.stringify({ method: "POST", path: "/api/app/v1/kill-switch", body: { stopped: true }, status: 200 })}\nnot json`));
  assert.deepEqual(bad.filter((c) => !c.ok).map((c) => c.name), ["STOP sent nothing"]);
  const paused = requestChecks(parseRequestLog(`${GOOD_LOG}\n${JSON.stringify({ method: "POST", path: "/api/app/v1/pause", body: { paused: true }, status: 200 })}`));
  assert.deepEqual(paused.filter((c) => !c.ok).map((c) => c.name), ["Pause sent nothing"], "a pause request reaching the PC fails the Pause rule");
  const twice = requestChecks(parseRequestLog(`${GOOD_LOG}\n${JSON.stringify({ method: "POST", path: "/api/app/v1/budget/reading", body: { service: "cursor", values: { cursor_models_pct: "42" } }, status: 200 })}`));
  assert.deepEqual(twice.filter((c) => !c.ok).map((c) => c.name), ["Budget reading saved once"], "a second reading fails the reading rule");
  const wrongValue = requestChecks(parseRequestLog(GOOD_LOG.replace('"cursor_models_pct":"42"', '"cursor_models_pct":"142"')));
  assert.deepEqual(wrongValue.filter((c) => !c.ok).map((c) => c.name), ["Budget reading saved once"]);
  const twoRefused = requestChecks(parseRequestLog(`${GOOD_LOG}\n${JSON.stringify({ method: "POST", path: "/api/app/v1/login", body: { password: "(hidden)" }, status: 401 })}`));
  assert.deepEqual(twoRefused.filter((c) => !c.ok).map((c) => c.name), ["wrong password refused"], "two refusals is not the one the flow causes");
  const none = requestChecks([]);
  assert.deepEqual(none.filter((c) => !c.ok).map((c) => c.name), ["signed in", "wrong password refused", "Budget reading saved once", "PC-down phase was real"]);
});

test("buildResults: ok only when every flow passed, no crash and every request check holds; pictures go to their flow", () => {
  const base = { ranAt: "2026-10-22T14:00:00.000Z", runDir: "/r", apk: APK, phone: PHONE, expectedFlows: TWO, screenshots: ["01-sign-in-screen.png", "04-stop-sheet.png", "stray.png"], crashLog: "", errorLog: ERRORS, requestLog: GOOD_LOG };
  const failed = buildResults({ ...base, junitXml: JUNIT });
  assert.equal(failed.ok, false);
  assert.equal(failed.summary, "1 of 2 flows passed, 0 crash(es), 0 unexpected error line(s), 0 request check(s) failed");
  assert.deepEqual(failed.flows[0]!.screenshots, ["01-sign-in-screen.png"]);
  assert.deepEqual(failed.flows[1]!.screenshots, ["04-stop-sheet.png"]);
  const passing = buildResults({ ...base, junitXml: JUNIT.replace(/<failure[\s\S]*?<\/failure>/, "") });
  assert.equal(passing.ok, true);
  assert.equal(renderLines(passing)[0], "APP_TEST_LAB=PASS 2 of 2 flows passed, 0 crash(es), 0 unexpected error line(s), 0 request check(s) failed");
  const errored = buildResults({ ...base, junitXml: JUNIT.replace(/<failure[\s\S]*?<\/failure>/, ""), errorLog: `${ERRORS}10-22 E/AndroidRuntime(1): boom in com.michaelhall.rick\n` });
  assert.equal(errored.ok, false, "an unexpected error line fails the run");
  const stillUp = buildResults({ ...base, junitXml: JUNIT.replace(/<failure[\s\S]*?<\/failure>/, ""), phone: { ...PHONE, shutDown: "no" as const } });
  assert.equal(stillUp.ok, false, "every flow passed but the phone was left running: FAIL");
  assert.match(stillUp.summary, /the virtual phone is STILL RUNNING$/);
  assert.match(renderLines(stillUp)[1]!, /FAIL: still running at the end$/);
  const broken = buildResults({ ...base, junitXml: "", error: "the virtual phone did not boot" });
  assert.equal(broken.ok, false);
  assert.match(broken.summary, /did not finish: the virtual phone did not boot/);
  assert.equal(buildResults({ ...base, junitXml: "" }).ok, false, "no flows is not a pass");
  const missing = buildResults({ ...base, junitXml: JUNIT.replace(/<failure[\s\S]*?<\/failure>/, ""), expectedFlows: [...TWO, "08 pc down"] });
  assert.equal(missing.ok, false, "a flow that never reported fails the run");
  assert.deepEqual(missing.missingFlows, ["08 pc down"]);
  assert.match(missing.summary, /2 of 3 flows passed \(1 never reported: 08 pc down\)/);
  assert.equal(passing.coldStartSeconds, 12.5);
  assert.match(renderLines(passing)[2]!, /^apk 4 4\.8 MB; cleared install to Home in 12\.5 s$/);
});
