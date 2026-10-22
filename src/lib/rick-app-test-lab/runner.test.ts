/**
 * The whole lab run (runLab) with stand-ins for the outside world: a stand-in APK, the REAL stand-in PC on a free port, and the
 * dry-run Windows half that talks to it like the flows do. Checks RESULTS.json, the exit codes, the pictures and what the stand-in
 * PC logged. A removed buildResults call, a wrong exit code or a lost picture fails here.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { dryRunWindows, exitCodeFor, flowNames, runLab, type LabDeps, type LabOptions } from "./runner";

const REPO = path.resolve(__dirname, "..", "..", "..");
const FAKE_PC = path.join(REPO, "android", "rick", "testlab", "fake-pc.mjs");

function startFakePc(logFile: string): Promise<{ port: number; child: ChildProcess }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [FAKE_PC], { env: { ...process.env, RICK_FAKE_PC_PORT: "0", RICK_FAKE_PC_LOG: logFile }, stdio: ["ignore", "pipe", "pipe"] });
    const t = setTimeout(() => reject(new Error("fake-pc did not start")), 15_000);
    child.stdout!.on("data", (d) => { const m = /FAKE_PC_READY port=(\d+)/.exec(String(d)); if (m) { clearTimeout(t); resolve({ port: Number(m[1]), child }); } });
    child.on("exit", (c) => { clearTimeout(t); reject(new Error(`fake-pc exited ${c}`)); });
  });
}

function world() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "app-lab-"));
  const apk = path.join(root, "app-debug.apk");
  fs.writeFileSync(apk, "not a real apk, the dry run never installs it");
  // The real flow files: the expected-flow list comes from them, as in a real run.
  const flows = path.join(REPO, "android", "rick", "testlab", "flows");
  const down = path.join(REPO, "android", "rick", "testlab", "flows-pc-down");
  const opts: LabOptions = { repoRoot: root, labDir: path.join(root, "lab"), flowsDir: flows, flowsPcDownDir: down, apkVersionName: "4" };
  return { root, apk, opts };
}

async function withLab(failing: string[], windowsError?: string, after?: (runDir: string) => void, phone: { shutDown?: boolean; kept?: boolean } = {}) {
  const w = world();
  let port = 0;
  let child: ChildProcess | null = null;
  const deps: LabDeps = {
    buildApk: (runDir) => { fs.writeFileSync(path.join(runDir, "gradle-build.log"), "BUILD SUCCESSFUL in 1s (dry run)\n"); return w.apk; },
    startFakePc: async (logFile) => { const s = await startFakePc(logFile); port = s.port; child = s.child; return () => s.child.kill(); },
    runWindows: async (runDir) => {
      if (windowsError === "host died") { fs.writeFileSync(path.join(runDir, "windows-run.json"), JSON.stringify({ serial: "emulator-5554" })); return { state: { serial: "emulator-5554" }, exit: -1, tail: "powershell host gone" }; }
      // What the shipped Windows half writes on a boot timeout, a failed install or a silent stand-in PC: the reason, finishedAt and the shutdown.
      if (windowsError) { const st = { error: windowsError, finishedAt: new Date().toISOString(), phoneShutDown: true, serial: "" }; fs.writeFileSync(path.join(runDir, "windows-run.json"), JSON.stringify(st)); return { state: st, exit: 3, tail: "" }; }
      const r = await dryRunWindows(port, failing, phone)(runDir);
      if (after) after(runDir);
      return r;
    },
    log: () => {},
    now: () => new Date("2026-10-22T15:00:00.000Z"),
  };
  const out = await runLab(deps, w.opts);
  if (child) (child as ChildProcess).kill();
  return { ...out, root: w.root, lab: w.opts.labDir };
}

test("runLab: a clean dry run is PASS, writes RESULTS.json twice, collects a picture per flow, exit 0", async () => {
  const r = await withLab([]);
  try {
    assert.equal(r.results.ok, true, r.lines.join("\n"));
    assert.equal(exitCodeFor(r.results), 0);
    assert.equal(r.results.flows.length, 9);
    assert.deepEqual(r.results.missingFlows, []);
    assert.equal(r.results.apk.sizeBytes, fs.statSync(path.join(r.runDir, "app.apk")).size);
    assert.ok(r.results.coldStartSeconds > 0);
    assert.ok(r.results.flows.every((f) => f.screenshots.length === 1), JSON.stringify(r.results.flows.map((f) => f.screenshots)));
    assert.ok(r.results.requestChecks.every((c) => c.ok), JSON.stringify(r.results.requestChecks));
    assert.deepEqual(r.results.errors, [], "the FrameTracker line is on the harmless list");
    const latest = JSON.parse(fs.readFileSync(path.join(r.lab, "RESULTS.json"), "utf8"));
    assert.equal(latest.ranAt, "2026-10-22T15:00:00.000Z");
    assert.equal(latest.summary, r.results.summary);
    assert.ok(fs.existsSync(path.join(r.runDir, "RESULTS.json")));
    assert.ok(fs.existsSync(path.join(r.runDir, "pictures", "08-pc-down.png")));
    assert.equal(r.results.apk.sha256.length, 64);
    assert.match(r.lines[0]!, /^APP_TEST_LAB=PASS 9 of 9 flows passed/);
  } finally { fs.rmSync(r.root, { recursive: true, force: true }); }
});

test("runLab: one failed flow is FAIL with exit 1 and names the flow", async () => {
  const r = await withLab(["04 stop opens confirm only"]);
  try {
    assert.equal(r.results.ok, false);
    assert.equal(exitCodeFor(r.results), 1);
    assert.ok(r.lines.some((l) => l.startsWith("FAIL 04 stop opens confirm only")), r.lines.join("\n"));
  } finally { fs.rmSync(r.root, { recursive: true, force: true }); }
});

test("runLab: a flow report that never arrived is FAIL and named, even though every reported flow passed", async () => {
  const r = await withLab([], undefined, (runDir) => fs.rmSync(path.join(runDir, "report-pc-down.xml")));
  try {
    assert.equal(r.results.ok, false);
    assert.equal(exitCodeFor(r.results), 1);
    assert.deepEqual(r.results.missingFlows, ["08 pc down"]);
    assert.match(r.lines[0]!, /8 of 9 flows passed \(1 never reported: 08 pc down\)/);
  } finally { fs.rmSync(r.root, { recursive: true, force: true }); }
});

test("runLab: the virtual phone's shutdown is part of the result: shut down passes, kept on request passes and says so, still running is a FAIL", async () => {
  const down = await withLab([]);
  try {
    assert.equal(down.results.phone.shutDown, "yes");
    assert.ok(down.lines[1]!.endsWith("; shut down at the end"), down.lines[1]);
  } finally { fs.rmSync(down.root, { recursive: true, force: true }); }
  const kept = await withLab([], undefined, undefined, { kept: true });
  try {
    assert.equal(kept.results.ok, true);
    assert.equal(kept.results.phone.shutDown, "kept");
    assert.match(kept.lines[1]!, /kept running \(asked\)$/);
  } finally { fs.rmSync(kept.root, { recursive: true, force: true }); }
  const stillUp = await withLab([], undefined, undefined, { shutDown: false });
  try {
    assert.equal(stillUp.results.ok, false, "a phone left running is a failed step");
    assert.equal(exitCodeFor(stillUp.results), 1);
    assert.match(stillUp.results.summary, /the virtual phone is STILL RUNNING/);
    assert.match(stillUp.lines[1]!, /FAIL: still running at the end$/);
  } finally { fs.rmSync(stillUp.root, { recursive: true, force: true }); }
  const broke = await withLab([], "install failed: INSTALL_FAILED_TEST_ONLY");
  try {
    assert.equal(exitCodeFor(broke.results), 2, "the Windows half's own reason still ends the run as did-not-finish");
    assert.match(broke.results.summary, /^The run did not finish: install failed: INSTALL_FAILED_TEST_ONLY/);
    assert.equal(broke.results.phone.shutDown, "yes", "and the phone was shut down on that exit too");
  } finally { fs.rmSync(broke.root, { recursive: true, force: true }); }
  const dead = await withLab([], "host died");
  try {
    assert.equal(exitCodeFor(dead.results), 2);
    assert.equal(dead.results.phone.shutDown, "unknown", "a host that died before the end says so");
  } finally { fs.rmSync(dead.root, { recursive: true, force: true }); }
});

test("flowNames: the name line of each flow file, in file order", () => {
  const names = flowNames(path.join(REPO, "android", "rick", "testlab", "flows"));
  assert.equal(names[0], "01 sign in");
  assert.equal(names.length, 8);
  assert.deepEqual(flowNames(path.join(REPO, "android", "rick", "testlab", "flows-pc-down")), ["08 pc down"]);
  assert.deepEqual(flowNames("/nowhere/at/all"), []);
});

test("the runner script itself passes --keep-phone through (dry run): the phone line says kept", () => {
  const r = spawnSync(process.execPath, [path.join(REPO, "node_modules", ".bin", "tsx"), path.join(REPO, "scripts", "rick-app-test-lab.mts"), "--dry-run", "--keep-phone"], { cwd: REPO, encoding: "utf8", timeout: 120_000 });
  assert.equal(r.status, 0, r.stderr.slice(-400));
  assert.match(r.stdout, /^phone .*; kept running \(asked\)$/m);
  const plain = spawnSync(process.execPath, [path.join(REPO, "node_modules", ".bin", "tsx"), path.join(REPO, "scripts", "rick-app-test-lab.mts"), "--dry-run"], { cwd: REPO, encoding: "utf8", timeout: 120_000 });
  assert.match(plain.stdout, /^phone .*; shut down at the end$/m);
});

test("runLab: when the Windows half cannot finish the run is exit 2 and says why", async () => {
  const r = await withLab([], "the virtual phone did not boot within 300 s");
  try {
    assert.equal(exitCodeFor(r.results), 2);
    assert.match(r.results.summary, /did not finish: the virtual phone did not boot/);
    assert.equal(r.results.ok, false);
  } finally { fs.rmSync(r.root, { recursive: true, force: true }); }
});
