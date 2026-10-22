/**
 * The whole lab run (runLab) with stand-ins for the outside world: a stand-in APK, the REAL stand-in PC on a free port, and the
 * dry-run Windows half that talks to it like the flows do. Checks RESULTS.json, the exit codes, the pictures and what the stand-in
 * PC logged. A removed buildResults call, a wrong exit code or a lost picture fails here.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { dryRunWindows, exitCodeFor, runLab, type LabDeps, type LabOptions } from "./runner";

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
  const flows = path.join(root, "flows"); fs.mkdirSync(flows); fs.writeFileSync(path.join(flows, "01-sign-in.yaml"), "appId: x\n---\n- launchApp\n");
  const down = path.join(root, "flows-pc-down"); fs.mkdirSync(down); fs.writeFileSync(path.join(down, "08-pc-down.yaml"), "appId: x\n---\n- launchApp\n");
  const opts: LabOptions = { repoRoot: root, labDir: path.join(root, "lab"), flowsDir: flows, flowsPcDownDir: down, apkVersionName: "4" };
  return { root, apk, opts };
}

async function withLab(failing: string[], windowsError?: string) {
  const w = world();
  let port = 0;
  let child: ChildProcess | null = null;
  const deps: LabDeps = {
    buildApk: (runDir) => { fs.writeFileSync(path.join(runDir, "gradle-build.log"), "BUILD SUCCESSFUL in 1s (dry run)\n"); return w.apk; },
    startFakePc: async (logFile) => { const s = await startFakePc(logFile); port = s.port; child = s.child; return () => s.child.kill(); },
    runWindows: async (runDir) => {
      if (windowsError) { fs.writeFileSync(path.join(runDir, "windows-run.json"), JSON.stringify({ error: windowsError })); return { state: { error: windowsError }, exit: 3, tail: "" }; }
      return dryRunWindows(port, undefined, undefined, failing)(runDir);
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
    assert.equal(r.results.flows.length, 8);
    assert.ok(r.results.flows.every((f) => f.screenshots.length === 1), JSON.stringify(r.results.flows.map((f) => f.screenshots)));
    assert.ok(r.results.requestChecks.every((c) => c.ok), JSON.stringify(r.results.requestChecks));
    assert.deepEqual(r.results.errors, [], "the FrameTracker line is on the harmless list");
    const latest = JSON.parse(fs.readFileSync(path.join(r.lab, "RESULTS.json"), "utf8"));
    assert.equal(latest.ranAt, "2026-10-22T15:00:00.000Z");
    assert.equal(latest.summary, r.results.summary);
    assert.ok(fs.existsSync(path.join(r.runDir, "RESULTS.json")));
    assert.ok(fs.existsSync(path.join(r.runDir, "pictures", "08-pc-down.png")));
    assert.equal(r.results.apk.sha256.length, 64);
    assert.match(r.lines[0]!, /^APP_TEST_LAB=PASS 8 of 8 flows passed/);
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

test("runLab: when the Windows half cannot finish the run is exit 2 and says why", async () => {
  const r = await withLab([], "the virtual phone did not boot within 300 s");
  try {
    assert.equal(exitCodeFor(r.results), 2);
    assert.match(r.results.summary, /did not finish: the virtual phone did not boot/);
    assert.equal(r.results.ok, false);
  } finally { fs.rmSync(r.root, { recursive: true, force: true }); }
});
