import assert from "node:assert/strict";
import test from "node:test";
import { buildResults, crashLines, parseJunit, parseRequestLog, renderLines, requestChecks } from "./results";

const JUNIT = `<?xml version="1.0"?><testsuites><testsuite name="Test Suite" tests="2" failures="1">
<testcase id="01-sign-in" name="01 sign in" classname="01-sign-in" time="12.5" status="SUCCESS"/>
<testcase id="04-stop" name="04 stop opens confirm only" classname="04-stop" time="3.0" status="ERROR"><failure message="Assertion is false: &quot;Stop everything now?&quot; is visible">at step 7</failure></testcase>
</testsuite></testsuites>`;

const PHONE = { serial: "emulator-5554", android: "14", accel: "WHPX is installed and usable", bootedByLab: true, bootSeconds: 64 };
const APK = { file: "app.apk", versionName: "4", sha256: "abc" };
const GOOD_LOG = [
  { method: "POST", path: "/api/app/v1/login", body: { password: "(hidden)" } },
  { method: "GET", path: "/api/app/v1/home" },
  { method: "POST", path: "/api/app/v1/budget/reading", body: { service: "cursor", values: { cursor_models_pct: "42" } } },
].map((x) => JSON.stringify(x)).join("\n");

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
});

test("requestChecks: Pause and STOP must send nothing, the reading exactly once", () => {
  const good = requestChecks(parseRequestLog(GOOD_LOG));
  assert.ok(good.every((c) => c.ok), JSON.stringify(good));
  const bad = requestChecks(parseRequestLog(`${GOOD_LOG}\n${JSON.stringify({ method: "POST", path: "/api/app/v1/kill-switch", body: { stopped: true } })}\nnot json`));
  assert.deepEqual(bad.filter((c) => !c.ok).map((c) => c.name), ["STOP sent nothing"]);
  const none = requestChecks([]);
  assert.deepEqual(none.filter((c) => !c.ok).map((c) => c.name), ["signed in", "Budget reading saved once"]);
});

test("buildResults: ok only when every flow passed, no crash and every request check holds; pictures go to their flow", () => {
  const base = { ranAt: "2026-10-22T14:00:00.000Z", runDir: "/r", apk: APK, phone: PHONE, screenshots: ["01-sign-in-screen.png", "04-stop-sheet.png", "stray.png"], crashLog: "", requestLog: GOOD_LOG };
  const failed = buildResults({ ...base, junitXml: JUNIT });
  assert.equal(failed.ok, false);
  assert.equal(failed.summary, "1 of 2 flows passed, 0 crash(es), 0 request check(s) failed");
  assert.deepEqual(failed.flows[0]!.screenshots, ["01-sign-in-screen.png"]);
  assert.deepEqual(failed.flows[1]!.screenshots, ["04-stop-sheet.png"]);
  const passing = buildResults({ ...base, junitXml: JUNIT.replace(/<failure[\s\S]*?<\/failure>/, "") });
  assert.equal(passing.ok, true);
  assert.equal(renderLines(passing)[0], "APP_TEST_LAB=PASS 2 of 2 flows passed, 0 crash(es), 0 request check(s) failed");
  const broken = buildResults({ ...base, junitXml: "", error: "the virtual phone did not boot" });
  assert.equal(broken.ok, false);
  assert.match(broken.summary, /did not finish: the virtual phone did not boot/);
  assert.equal(buildResults({ ...base, junitXml: "" }).ok, false, "no flows is not a pass");
});
