/**
 * The test and run harness (lib/run-harness.js): runner detection, output parsing for each runner, a real run_tests on a
 * small node project (pass and fail), dev_server start/logs/list/stop on a static folder and on a node server that reads
 * PORT, and the texts the model gets.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { DEV_SERVER_TOOL, RUN_TESTS_TOOL, describeTests, detectServeCommand, detectTestCommand, devServer, parseTestOutput, processStart, runTests } from "../lib/run-harness.js";

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
process.env.CONTROL_CENTER_DATA_DIR = tmp("harness-data-");

test("detectTestCommand: package.json test script, node --test files, pytest, go, cargo, static page, nothing", () => {
  const d = tmp("det-");
  fs.writeFileSync(path.join(d, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
  assert.equal(detectTestCommand(d).kind, "npm-test");
  fs.writeFileSync(path.join(d, "package.json"), JSON.stringify({ name: "x" }));
  fs.writeFileSync(path.join(d, "a.test.js"), "");
  assert.equal(detectTestCommand(d).kind, "node-test");
  const py = tmp("det-py-"); fs.writeFileSync(path.join(py, "test_x.py"), "");
  assert.equal(detectTestCommand(py).kind, "pytest");
  const go = tmp("det-go-"); fs.writeFileSync(path.join(go, "go.mod"), "module x");
  assert.equal(detectTestCommand(go).kind, "go");
  const rs = tmp("det-rs-"); fs.writeFileSync(path.join(rs, "Cargo.toml"), "");
  assert.equal(detectTestCommand(rs).kind, "cargo");
  const st = tmp("det-st-"); fs.writeFileSync(path.join(st, "index.html"), "<p>hi</p>");
  assert.match(detectTestCommand(st).why, /look_at_page/);
  assert.equal(detectTestCommand(tmp("det-none-")).kind, "none");
});

test("parseTestOutput reads node, jest, vitest, mocha, pytest, go and cargo summaries and failing names", () => {
  const node = parseTestOutput("node-test", "not ok 1 - adds numbers\n  ---\n  error: 'Expected 5 but got 4'\n  ...\nok 2 - other\n# tests 2\n# pass 1\n# fail 1\n");
  assert.deepEqual([node.passed, node.failed], [1, 1]); assert.match(node.failures[0], /adds numbers — Expected 5/);
  const jest = parseTestOutput("jest", "  ✕ renders the title (12 ms)\nTests:       1 failed, 3 passed, 4 total\n");
  assert.deepEqual([jest.passed, jest.failed, jest.failures], [3, 1, ["renders the title"]]);
  const vit = parseTestOutput("vitest", " × sums > adds 2ms\n Test Files  1 failed (1)\n      Tests  1 failed | 2 passed (3)\n");
  assert.deepEqual([vit.passed, vit.failed], [2, 1]); assert.match(vit.failures[0], /sums > adds/);
  const mocha = parseTestOutput("mocha", "  3 passing (20ms)\n  1 failing\n\n  1) thing does x:\n     AssertionError\n");
  assert.deepEqual([mocha.passed, mocha.failed, mocha.failures], [3, 1, ["thing does x:"]]);
  const py = parseTestOutput("pytest", "FAILED tests/test_a.py::test_one - assert 1 == 2\n1 failed, 4 passed in 0.10s\n");
  assert.deepEqual([py.passed, py.failed], [4, 1]); assert.match(py.failures[0], /test_one — assert 1 == 2/);
  const go = parseTestOutput("go", "--- FAIL: TestAdd (0.00s)\n    a_test.go:9: want 5\nFAIL\nFAIL\tx\t0.002s\n");
  assert.deepEqual([go.failed, go.failures], [1, ["TestAdd"]]);
  const cargo = parseTestOutput("cargo", "---- tests::adds stdout ----\nthread panicked\ntest result: FAILED. 2 passed; 1 failed; 0 ignored\n");
  assert.deepEqual([cargo.passed, cargo.failed, cargo.failures], [2, 1, ["tests::adds"]]);
});

test("runTests on a small node project: a failing test is named with its message, then it passes after the fix; a folder without tests says so", async () => {
  const d = tmp("rt-");
  fs.writeFileSync(path.join(d, "package.json"), JSON.stringify({ name: "x", type: "module" }));
  fs.writeFileSync(path.join(d, "sum.js"), "export const sum = (a, b) => a - b;\n");
  fs.writeFileSync(path.join(d, "sum.test.js"), 'import { test } from "node:test"; import assert from "node:assert/strict"; import { sum } from "./sum.js";\ntest("adds numbers", () => assert.equal(sum(2, 3), 5));\ntest("zero", () => assert.equal(sum(0, 0), 0));\n');
  const bad = await runTests({ folder: d });
  assert.equal(bad.status, "failed");
  assert.deepEqual([bad.passed, bad.failed], [1, 1]);
  assert.match(bad.failures[0], /adds numbers/);
  const text = describeTests(bad);
  assert.match(text, /TESTS FAILED \(node --test/);
  assert.match(text, /FAILING:\n- adds numbers/);
  assert.match(text, /Do not say it is done while tests fail/);
  fs.writeFileSync(path.join(d, "sum.js"), "export const sum = (a, b) => a + b;\n");
  const good = await runTests({ folder: d });
  assert.equal(good.status, "passed");
  assert.deepEqual([good.passed, good.failed], [2, 0]);
  assert.match(describeTests(good), /TESTS PASSED .*2 passed, 0 failed/);
  const cmd = await runTests({ folder: d, command: "node --test sum.test.js" });
  assert.equal(cmd.status, "passed");
  const none = await runTests({ folder: tmp("rt-none-") });
  assert.equal(none.status, "no_tests");
  assert.match(describeTests(none), /NO TESTS TO RUN/);
  assert.match(describeTests(await runTests({ folder: "/nope/nothing" })), /COULD NOT RUN: no such folder/);
});

test("dev_server: serves a static folder, is listed, logs, is stopped; a node server gets PORT; a bad command is reported with its log", async () => {
  const st = tmp("ds-static-");
  fs.writeFileSync(path.join(st, "index.html"), "<h1>static ok</h1>");
  assert.equal(detectServeCommand(st, 1234).static, true);
  const started = await devServer({ action: "start", folder: st });
  assert.match(started, /DEV SERVER RUNNING: http:\/\/127\.0\.0\.1:\d+\//, started);
  const url = /http:\/\/127\.0\.0\.1:\d+\//.exec(started)[0];
  const body = await (await fetch(url)).text();
  assert.match(body, /static ok/);
  assert.match(await devServer({ action: "list" }), /Running dev servers:\n- srv-/);
  assert.match(await devServer({ action: "start", folder: st }), /already running/);
  const nd = tmp("ds-node-");
  fs.writeFileSync(path.join(nd, "package.json"), JSON.stringify({ name: "s", scripts: { start: "node server.js" } }));
  fs.writeFileSync(path.join(nd, "server.js"), 'const http = require("node:http"); http.createServer((q, s) => s.end("node on " + process.env.PORT)).listen(process.env.PORT, "127.0.0.1", () => console.log("listening", process.env.PORT));\n');
  const s2 = await devServer({ action: "start", folder: nd });
  assert.match(s2, /package\.json "start"/);
  const url2 = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(s2);
  assert.match(await (await fetch(url2[0])).text(), new RegExp(`node on ${url2[1]}`));
  assert.match(await devServer({ action: "logs", folder: nd }), /listening/);
  assert.match(await devServer({ action: "stop", folder: nd }), /Stopped srv-/);
  assert.match(await devServer({ action: "stop" }), /Stopped srv-/);
  assert.match(await devServer({ action: "list" }), /No dev servers/);
  const bad = await devServer({ action: "start", folder: st, command: "echo boom-no-server; exit 3" });
  assert.match(bad, /DID NOT START: the server exited with code 3/);
  assert.match(bad, /boom-no-server/);
  assert.match(await devServer({ action: "start", folder: tmp("ds-empty-") }), /do not know how to serve/);
});

test("tool definitions", () => {
  assert.equal(RUN_TESTS_TOOL.function.name, "run_tests");
  assert.deepEqual(DEV_SERVER_TOOL.function.parameters.properties.action.enum, ["start", "stop", "logs", "list"]);
});

test("review fixes: a tests/ folder alone is not pytest (cargo wins, a node project says none); gradle and plain go summaries parse", () => {
  const rs = tmp("fix-rs-"); fs.writeFileSync(path.join(rs, "Cargo.toml"), ""); fs.mkdirSync(path.join(rs, "tests"));
  assert.equal(detectTestCommand(rs).kind, "cargo");
  const nd = tmp("fix-nd-"); fs.writeFileSync(path.join(nd, "package.json"), JSON.stringify({ scripts: { test: "echo \"Error: no test specified\" && exit 1" } })); fs.mkdirSync(path.join(nd, "tests"));
  assert.equal(detectTestCommand(nd).kind, "none");
  const py = tmp("fix-py-"); fs.writeFileSync(path.join(py, "pytest.ini"), ""); fs.writeFileSync(path.join(py, "app.py"), "");
  assert.equal(detectTestCommand(py).kind, "pytest");
  const g = parseTestOutput("gradle", "> Task :app:testDebugUnitTest FAILED\ncom.x.SumTest > adds FAILED\n    org.junit.ComparisonFailure at SumTest.kt:9\n12 tests completed, 1 failed\nBUILD FAILED in 20s\n");
  assert.deepEqual([g.passed, g.failed, g.failures], [11, 1, ["com.x.SumTest > adds"]]);
  const go = parseTestOutput("go", "ok  \tgithub.com/x/y\t0.012s\n");
  assert.equal(go.failed, 0);
});

test("review fixes: a missing program does not crash the server; two servers started at once are both registered; a reused pid is not ours", async () => {
  const nd = tmp("fix-enoent-");
  fs.writeFileSync(path.join(nd, "package.json"), JSON.stringify({ name: "s", scripts: { start: "node server.js" } }));
  // in a child with no PATH, "npm" does not exist: spawn raises an 'error' event instead of throwing
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `import { devServer } from ${JSON.stringify(path.resolve("lib/run-harness.js"))}; console.log(await devServer({ action: "start", folder: ${JSON.stringify(nd)} }));`], { encoding: "utf8", env: { CONTROL_CENTER_DATA_DIR: tmp("fix-enoent-data-"), PATH: "/nonexistent", HOME: os.homedir() }, timeout: 30_000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /DID NOT START: the program could not start \(spawn npm ENOENT/);
  const a = tmp("fix-race-a-"); fs.writeFileSync(path.join(a, "index.html"), "a");
  const b = tmp("fix-race-b-"); fs.writeFileSync(path.join(b, "index.html"), "b");
  const [sa, sb] = await Promise.all([devServer({ action: "start", folder: a }), devServer({ action: "start", folder: b })]);
  assert.match(sa, /RUNNING/); assert.match(sb, /RUNNING/);
  const listed = await devServer({ action: "list" });
  assert.match(listed, new RegExp(a)); assert.match(listed, new RegExp(b));
  assert.match(await devServer({ action: "stop" }), /Stopped srv-\S+ \(http[^)]+\), srv-/);
  assert.match(await devServer({ action: "list" }), /No dev servers/);
  assert.ok(/^\d+$/.test(processStart(process.pid)));
  assert.equal(processStart(2 ** 22 - 1), "");
});

test("dev_server: a static folder is served on every interface and Michael gets a Tailscale link (2026-12-25)", async () => {
  const { detectServeCommand, tailscaleAddress, shareUrlFor } = await import("../lib/run-harness.js");
  const os = await import("node:os"); const fs = await import("node:fs"); const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "serve-"));
  fs.writeFileSync(path.join(dir, "index.html"), "<h1>hi</h1>");
  assert.deepEqual(detectServeCommand(dir, 4321).args.slice(-2), ["--bind", "0.0.0.0"]);
  assert.equal(tailscaleAddress({ CC_TAILSCALE_IP: "100.107.13.126" }), "100.107.13.126");
  assert.equal(await shareUrlFor(4321, { env: { CC_TAILSCALE_IP: "100.107.13.126" }, probe: async (p, h) => h === "100.107.13.126" && p === 4321 }), "http://100.107.13.126:4321/");
  assert.equal(await shareUrlFor(4321, { env: { CC_TAILSCALE_IP: "100.107.13.126" }, probe: async () => false }), "", "not answering there → no link");
});
