/**
 * Rick App Test Lab runner (option B: the virtual phone runs on Windows, Rick drives it from WSL).
 *
 *   npx tsx scripts/rick-app-test-lab.mts [--skip-build] [--apk <file>] [--flows <dir>] [--out <dir>]
 *
 * 1. Builds the debug APK (gradle, offline) unless --skip-build.  2. Makes a run folder under the Hermes folder (Windows can see it),
 * with the APK and the flows.  3. Starts the stand-in PC (android/rick/testlab/fake-pc.mjs) on port 8799.  4. Calls
 * scripts/rick-app-test-lab.ps1 on Windows: boot or reuse the phone, adb reverse, install, Maestro, crash log.  5. Writes
 * RESULTS.json (the run folder and the latest copy at <hermes>/rick-app-test-lab/RESULTS.json) and prints APP_TEST_LAB=PASS|FAIL.
 * Exit code 1 on FAIL, 2 when the run itself could not finish. Nothing here stops Rick or spends anything.
 */
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildResults, renderLines, type PhoneInfo } from "../src/lib/rick-app-test-lab/results";
import { hermesHomeOf } from "../src/lib/rick-test-mode/test-mode";

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(`--${n}`);
const val = (n: string, d = "") => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1]! : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const appDir = path.join(root, "android", "rick");
const flowsDir = path.resolve(val("flows", path.join(appDir, "testlab", "flows")));
const labDir = val("out", path.join(hermesHomeOf(process.env), "rick-app-test-lab"));
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const runDir = path.join(labDir, "runs", stamp);
const PORT = Number(process.env.RICK_FAKE_PC_PORT || 8799);
const JDK = process.env.RICK_ANDROID_JDK || "/home/omni/rick-android-build/jdk-17.0.20.1+1";
const GRADLE = process.env.RICK_ANDROID_GRADLE || "/home/omni/rick-android-build/gradle-dist/gradle-8.7/bin/gradle";
const SDK = process.env.ANDROID_HOME || "/home/omni/rick-android-build/cmdline";
const log = (s: string) => console.log(`[lab ${new Date().toISOString().slice(11, 19)}] ${s}`);

function buildApk(): string {
  const out = path.join(appDir, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
  if (flag("skip-build")) return val("apk", out);
  log("building the debug APK (gradle --offline assembleDebug)");
  const r = spawnSync(GRADLE, ["--offline", "-q", "assembleDebug"], { cwd: appDir, encoding: "utf8", env: { ...process.env, JAVA_HOME: JDK, ANDROID_HOME: SDK, ANDROID_SDK_ROOT: SDK }, timeout: 900_000 });
  if (r.status !== 0) throw new Error(`gradle failed: ${(r.stderr || r.stdout || "").trim().split("\n").slice(-6).join(" | ")}`);
  return out;
}

const winPath = (p: string) => execFileSync("wslpath", ["-w", p], { encoding: "utf8" }).trim();
const versionName = () => (/versionName\s*=\s*"([^"]+)"/.exec(fs.readFileSync(path.join(appDir, "app", "build.gradle.kts"), "utf8"))?.[1] ?? "?");

async function startFakePc(logFile: string): Promise<() => void> {
  const child = spawn(process.execPath, [path.join(appDir, "testlab", "fake-pc.mjs")], { env: { ...process.env, RICK_FAKE_PC_PORT: String(PORT), RICK_FAKE_PC_LOG: logFile }, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("the stand-in PC did not start in 15 s")), 15_000);
    child.stdout.on("data", (d) => { if (String(d).includes("FAKE_PC_READY")) { clearTimeout(t); resolve(); } });
    child.stderr.on("data", (d) => { log(`fake-pc: ${String(d).trim()}`); });
    child.on("exit", (c) => { clearTimeout(t); reject(new Error(`the stand-in PC exited with ${c} (is port ${PORT} free?)`)); });
  });
  return () => { try { child.kill(); } catch { /* already gone */ } };
}

function runWindows(): { state: Record<string, unknown>; exit: number; tail: string } {
  const ps1 = winPath(path.join(root, "scripts", "rick-app-test-lab.ps1"));
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, "-RunDir", winPath(runDir), "-Port", String(PORT)], { encoding: "utf8", timeout: 1_800_000 });
  const tail = `${r.stdout || ""}${r.stderr || ""}`.replace(/\0/g, "").trim().split("\n").slice(-8).join(" | ");
  let state: Record<string, unknown> = {};
  try { state = JSON.parse(fs.readFileSync(path.join(runDir, "windows-run.json"), "utf8").replace(/^﻿/, "")); } catch { /* the script did not get that far */ }
  return { state, exit: r.status ?? -1, tail };
}

/** Maestro writes each flow's pictures under maestro-debug/<flow>/takeScreenshot (and a picture of a failed step under screenshots/). */
function collectPictures(): string[] {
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

async function main(): Promise<number> {
  fs.mkdirSync(runDir, { recursive: true });
  const ranAt = new Date().toISOString();
  let error = "";
  let phone: PhoneInfo = { serial: "", android: "", accel: "", bootedByLab: false, bootSeconds: 0 };
  let apk = { file: "", versionName: versionName(), sha256: "" };
  try {
    const apkFile = buildApk();
    if (!fs.existsSync(apkFile)) throw new Error(`no APK at ${apkFile}`);
    fs.copyFileSync(apkFile, path.join(runDir, "app.apk"));
    apk = { file: path.relative(root, apkFile), versionName: versionName(), sha256: createHash("sha256").update(fs.readFileSync(apkFile)).digest("hex") };
    fs.cpSync(flowsDir, path.join(runDir, "flows"), { recursive: true });
    log(`run folder ${runDir}`);
    const stop = await startFakePc(path.join(runDir, "pc-requests.jsonl"));
    try {
      log("Windows: phone, install, Maestro flows (a cold boot takes about a minute)");
      const w = runWindows();
      const s = w.state;
      phone = { serial: String(s.serial ?? ""), android: String(s.android ?? ""), accel: String(s.accel ?? ""), bootedByLab: s.bootedByLab === true, bootSeconds: Number(s.bootSeconds ?? 0) };
      // The Windows script writes finishedAt last; a run that got there is complete even if the PowerShell host died afterwards.
      if (w.exit !== 0 && !s.finishedAt) error = String(s.error || `the Windows script exited with ${w.exit}: ${w.tail}`);
    } finally {
      stop();
    }
  } catch (e) {
    error = String((e as Error).message || e);
  }
  const screenshots = collectPictures();
  const results = buildResults({ ranAt, runDir, apk, phone, junitXml: readIf(path.join(runDir, "report.xml")), screenshots, crashLog: readIf(path.join(runDir, "logcat-crash.txt")), requestLog: readIf(path.join(runDir, "pc-requests.jsonl")), error });
  const text = JSON.stringify(results, null, 1);
  fs.writeFileSync(path.join(runDir, "RESULTS.json"), text);
  fs.writeFileSync(path.join(labDir, "RESULTS.json"), text);
  for (const line of renderLines(results)) console.log(line);
  console.log(`results ${path.join(labDir, "RESULTS.json")}`);
  return results.error ? 2 : results.ok ? 0 : 1;
}

main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(2); });
