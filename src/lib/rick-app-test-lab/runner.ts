/**
 * The Rick App Test Lab run, with its outside world injected: how the APK is built, how the stand-in PC starts, how the Windows
 * half is called. scripts/rick-app-test-lab.mts wires the real ones (gradle, fake-pc.mjs, powershell.exe); its --dry-run and the
 * tests wire stand-ins, so the whole run from APK to RESULTS.json is exercised without a phone.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildResults, renderLines, type LabResults, type PhoneInfo } from "./results";

export type WindowsRun = { state: Record<string, unknown>; exit: number; tail: string };
export type LabDeps = {
  /** Builds (or finds) the debug APK and returns its path; may write a build log into the run folder. */
  buildApk: (runDir: string) => string;
  /** Starts the stand-in PC writing to logFile; resolves to a stop function once it answers. */
  startFakePc: (logFile: string) => Promise<() => void>;
  /** Boots or reuses the phone, installs, runs both Maestro phases; writes report.xml, report-pc-down.xml, maestro-debug/, logs. */
  runWindows: (runDir: string) => WindowsRun | Promise<WindowsRun>;
  log: (line: string) => void;
  now?: () => Date;
};
export type LabOptions = { repoRoot: string; labDir: string; flowsDir: string; flowsPcDownDir: string; apkVersionName: string };

/** The flow names in a folder of Maestro files (the `name:` line of each), in file order: what a run is expected to report. */
export function flowNames(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(".yaml")).sort().map((f) => /^name:\s*(.+)$/m.exec(fs.readFileSync(path.join(dir, f), "utf8"))?.[1]?.trim() ?? f);
}

/** Maestro writes each flow's pictures under maestro-debug/<flow>/takeScreenshot (and a picture of a failed step under screenshots/). */
export function collectPictures(runDir: string): string[] {
  const debugDir = path.join(runDir, "maestro-debug");
  const out = path.join(runDir, "pictures");
  if (!fs.existsSync(debugDir)) return [];
  fs.mkdirSync(out, { recursive: true });
  const names: string[] = [];
  for (const flow of fs.readdirSync(debugDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const stem = flow.name.slice(0, 2);
    for (const [sub, tag] of [["takeScreenshot", ""], ["screenshots", `${stem}-failed-step-`]] as const) {
      const dir = path.join(debugDir, flow.name, sub);
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".png"))) {
        const name = `${tag}${f}`;
        fs.copyFileSync(path.join(dir, f), path.join(out, name));
        names.push(name);
      }
    }
  }
  return names.sort();
}

const readIf = (f: string) => { try { return fs.readFileSync(f, "utf8").replace(/^﻿/, ""); } catch { return ""; } };

/** Exit code the runner ends with: 0 PASS, 1 FAIL, 2 the run itself could not finish. */
export const exitCodeFor = (r: LabResults): number => (r.error ? 2 : r.ok ? 0 : 1);

export async function runLab(deps: LabDeps, opts: LabOptions): Promise<{ results: LabResults; runDir: string; lines: string[] }> {
  const now = deps.now ?? (() => new Date());
  const ranAt = now().toISOString();
  const runDir = path.join(opts.labDir, "runs", ranAt.replace(/[:.]/g, "-").slice(0, 19));
  fs.mkdirSync(runDir, { recursive: true });
  let error = "";
  let phone: PhoneInfo = { serial: "", android: "", accel: "", bootedByLab: false, bootSeconds: 0, shutDown: "unknown" };
  let apk = { file: "", versionName: opts.apkVersionName, sha256: "", sizeBytes: 0 };
  const expectedFlows = [...flowNames(opts.flowsDir), ...flowNames(opts.flowsPcDownDir)];
  try {
    const apkFile = deps.buildApk(runDir);
    if (!fs.existsSync(apkFile)) throw new Error(`no APK at ${apkFile}`);
    fs.copyFileSync(apkFile, path.join(runDir, "app.apk"));
    apk = { file: path.relative(opts.repoRoot, apkFile), versionName: opts.apkVersionName, sha256: createHash("sha256").update(fs.readFileSync(apkFile)).digest("hex"), sizeBytes: fs.statSync(apkFile).size };
    fs.cpSync(opts.flowsDir, path.join(runDir, "flows"), { recursive: true });
    if (fs.existsSync(opts.flowsPcDownDir)) fs.cpSync(opts.flowsPcDownDir, path.join(runDir, "flows-pc-down"), { recursive: true });
    deps.log(`run folder ${runDir}`);
    const stop = await deps.startFakePc(path.join(runDir, "pc-requests.jsonl"));
    try {
      deps.log("Windows: phone, install, Maestro flows in two phases (a cold boot takes about a minute)");
      const w = await deps.runWindows(runDir);
      const s = w.state;
      phone = { serial: String(s.serial ?? ""), android: String(s.android ?? ""), accel: String(s.accel ?? ""), bootedByLab: s.bootedByLab === true, bootSeconds: Number(s.bootSeconds ?? 0), shutDown: s.phoneKept === true ? "kept" : s.phoneShutDown === true ? "yes" : s.phoneShutDown === false ? "no" : "unknown" };
      // The Windows half's own reason (a boot timeout, a failed install, a stand-in PC that does not answer) always ends the run
      // as "did not finish". finishedAt without a reason only excuses a PowerShell host that died after the script was done.
      if (s.error) error = String(s.error);
      else if (w.exit !== 0 && !s.finishedAt) error = `the Windows script exited with ${w.exit}: ${w.tail}`;
    } finally {
      stop();
    }
  } catch (e) {
    error = String((e as Error).message || e);
  }
  const results = buildResults({
    ranAt,
    runDir,
    apk,
    phone,
    expectedFlows,
    junitXml: `${readIf(path.join(runDir, "report.xml"))}\n${readIf(path.join(runDir, "report-pc-down.xml"))}`,
    screenshots: collectPictures(runDir),
    crashLog: readIf(path.join(runDir, "logcat-crash.txt")),
    errorLog: readIf(path.join(runDir, "logcat-errors.txt")),
    requestLog: readIf(path.join(runDir, "pc-requests.jsonl")),
    error,
  });
  const text = JSON.stringify(results, null, 1);
  fs.writeFileSync(path.join(runDir, "RESULTS.json"), text);
  fs.writeFileSync(path.join(opts.labDir, "RESULTS.json"), text);
  return { results, runDir, lines: renderLines(results) };
}

/** A JUnit report like Maestro's, for the dry run and the tests. */
export function sampleJunit(flows: { name: string; passed: boolean }[]): string {
  const cases = flows.map((f, i) => `<testcase id="${f.name.slice(0, 2)}" name="${f.name}" classname="${f.name.slice(0, 2)}" time="${(10 + i).toFixed(1)}" status="${f.passed ? "SUCCESS" : "ERROR"}">${f.passed ? "" : `<failure message="Assertion is false: step ${i + 1}">at step ${i + 1}</failure>`}</testcase>`);
  return `<?xml version="1.0"?><testsuites><testsuite name="Test Suite" tests="${flows.length}">${cases.join("")}</testsuite></testsuites>`;
}

/**
 * What the phone would do, done with plain requests: the stand-in Windows half for the dry run. It talks to the real stand-in PC
 * the way the flows make the app talk to it (one refused sign-in, one accepted, the Budget reading, a dropped request while the PC
 * is down), writes Maestro-shaped reports and one picture per flow, and the phone facts of a reused phone.
 */
export function dryRunWindows(port: number, failing: string[] = [], phone: { shutDown?: boolean; kept?: boolean } = {}): (runDir: string) => Promise<WindowsRun> {
  return async (runDir) => {
    const flows = flowNames(path.join(runDir, "flows"));
    const pcDownFlows = flowNames(path.join(runDir, "flows-pc-down"));
    const base = `http://127.0.0.1:${port}`;
    const call = async (method: string, p: string, body?: unknown, token?: string) => {
      const r = await fetch(`${base}${p}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      return r.json() as Promise<Record<string, unknown>>;
    };
    await call("POST", "/api/app/v1/login", { password: "not-the-password" });
    const token = String((await call("POST", "/api/app/v1/login", { password: "test-lab" })).token);
    await call("GET", "/api/app/v1/home", undefined, token);
    await call("GET", "/api/app/v1/budget", undefined, token);
    await call("POST", "/api/app/v1/budget/reading", { service: "cursor", values: { cursor_models_pct: "42", other_models_pct: "100" } }, token);
    await fetch(`${base}/lab/mode?down=1`);
    try { await call("GET", "/api/app/v1/home", undefined, token); } catch { /* dropped on purpose: that is the PC-down state */ }
    await fetch(`${base}/lab/mode?down=0`);
    const picture = (flow: string, name: string) => {
      const dir = path.join(runDir, "maestro-debug", flow, "takeScreenshot");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from("89504e470d0a1a0a", "hex"));
    };
    for (const f of [...flows, ...pcDownFlows]) picture(f, `${f.slice(0, 2)}-${f.slice(3).replace(/\s+/g, "-")}`);
    fs.writeFileSync(path.join(runDir, "report.xml"), sampleJunit(flows.map((name) => ({ name, passed: !failing.includes(name) }))));
    fs.writeFileSync(path.join(runDir, "report-pc-down.xml"), sampleJunit(pcDownFlows.map((name) => ({ name, passed: !failing.includes(name) }))));
    fs.writeFileSync(path.join(runDir, "logcat-crash.txt"), "--------- beginning of crash\n");
    fs.writeFileSync(path.join(runDir, "logcat-errors.txt"), "--------- beginning of main\n10-22 10:08:41.724 E/FrameTracker(11715): force finish cuj, time out: J<IME_INSETS_ANIMATION::0@1@com.michaelhall.rick>\n");
    const state = { serial: "emulator-5554", android: "14", accel: "dry run: no phone", bootedByLab: false, bootSeconds: 0, maestroExit: failing.length ? 1 : 0, installOk: true, error: "", phoneShutDown: phone.kept ? false : phone.shutDown !== false, phoneKept: phone.kept === true, finishedAt: new Date().toISOString() };
    fs.writeFileSync(path.join(runDir, "windows-run.json"), JSON.stringify(state, null, 1));
    return { state, exit: 0, tail: "" };
  };
}
