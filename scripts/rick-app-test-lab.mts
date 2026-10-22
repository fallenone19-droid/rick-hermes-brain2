/**
 * Rick App Test Lab runner (option B: the virtual phone runs on Windows, Rick drives it from WSL).
 *
 *   npx tsx scripts/rick-app-test-lab.mts [--skip-build] [--apk <file>] [--out <dir>] [--keep-phone]
 *   npx tsx scripts/rick-app-test-lab.mts --dry-run [--out <dir>]      (no phone: stand-in APK and stand-in Windows half)
 *
 * 1. Builds the debug APK from a clean state (gradle --offline clean assembleDebug; the log is saved in the run folder) unless --skip-build.  2. Makes a run folder
 * under the Hermes folder (Windows can see it) with the APK and the flows.  3. Starts the stand-in PC (android/rick/testlab/fake-pc.mjs)
 * on port 8799.  4. Calls scripts/rick-app-test-lab.ps1 on Windows: boot or reuse the phone, adb reverse, install, the flows with the
 * PC up, then with the PC dropping connections, crash and error logs.  5. Writes RESULTS.json (the run folder and the latest copy at
 * <hermes>/rick-app-test-lab/RESULTS.json) and prints APP_TEST_LAB=PASS|FAIL. Exit 1 on FAIL, 2 when the run itself could not finish.
 * Nothing here stops Rick or spends anything. The dry run exercises the same code with a stand-in Windows half that talks to the
 * real stand-in PC the way the flows do.
 */
import { spawn, spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dryRunWindows, exitCodeFor, runLab, type LabDeps, type WindowsRun } from "../src/lib/rick-app-test-lab/runner";
import { hermesHomeOf } from "../src/lib/rick-test-mode/test-mode";

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(`--${n}`);
const val = (n: string, d = "") => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1]! : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const appDir = path.join(root, "android", "rick");
const dry = flag("dry-run");
const labDir = val("out", dry ? fs.mkdtempSync(path.join(os.tmpdir(), "app-lab-dry-")) : path.join(hermesHomeOf(process.env), "rick-app-test-lab"));
const PORT = dry ? 0 : Number(process.env.RICK_FAKE_PC_PORT || 8799);
const JDK = process.env.RICK_ANDROID_JDK || "/home/omni/rick-android-build/jdk-17.0.20.1+1";
const GRADLE = process.env.RICK_ANDROID_GRADLE || "/home/omni/rick-android-build/gradle-dist/gradle-8.7/bin/gradle";
const SDK = process.env.ANDROID_HOME || "/home/omni/rick-android-build/cmdline";
const log = (s: string) => console.log(`[lab ${new Date().toISOString().slice(11, 19)}] ${s}`);
const versionName = () => (/versionName\s*=\s*"([^"]+)"/.exec(fs.readFileSync(path.join(appDir, "app", "build.gradle.kts"), "utf8"))?.[1] ?? "?");
const winPath = (p: string) => execFileSync("wslpath", ["-w", p], { encoding: "utf8" }).trim();

function buildApk(runDir: string): string {
  const out = path.join(appDir, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
  if (flag("skip-build")) return val("apk", out);
  log("building the debug APK from a clean state (gradle --offline clean assembleDebug)");
  const r = spawnSync(GRADLE, ["--offline", "clean", "assembleDebug"], { cwd: appDir, encoding: "utf8", env: { ...process.env, JAVA_HOME: JDK, ANDROID_HOME: SDK, ANDROID_SDK_ROOT: SDK }, timeout: 900_000 });
  fs.writeFileSync(path.join(runDir, "gradle-build.log"), `${r.stdout || ""}${r.stderr || ""}`);
  if (r.status !== 0) throw new Error(`gradle failed: ${(r.stderr || r.stdout || "").trim().split("\n").slice(-6).join(" | ")}`);
  return out;
}

let fakePcPort = PORT;
async function startFakePc(logFile: string): Promise<() => void> {
  const child = spawn(process.execPath, [path.join(appDir, "testlab", "fake-pc.mjs")], { env: { ...process.env, RICK_FAKE_PC_PORT: String(PORT), RICK_FAKE_PC_LOG: logFile }, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("the stand-in PC did not start in 15 s")), 15_000);
    child.stdout.on("data", (d) => { const m = /FAKE_PC_READY port=(\d+)/.exec(String(d)); if (m) { fakePcPort = Number(m[1]); clearTimeout(t); resolve(); } });
    child.stderr.on("data", (d) => { log(`fake-pc: ${String(d).trim()}`); });
    child.on("exit", (c) => { clearTimeout(t); reject(new Error(`the stand-in PC exited with ${c} (is port ${PORT} free?)`)); });
  });
  return () => { try { child.kill(); } catch { /* already gone */ } };
}

function runWindows(runDir: string): WindowsRun {
  const ps1 = winPath(path.join(root, "scripts", "rick-app-test-lab.ps1"));
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, "-RunDir", winPath(runDir), "-Port", String(fakePcPort), ...(flag("keep-phone") ? ["-KeepPhone"] : [])], { encoding: "utf8", timeout: 1_800_000 });
  const tail = `${r.stdout || ""}${r.stderr || ""}`.replace(/\0/g, "").trim().split("\n").slice(-8).join(" | ");
  let state: Record<string, unknown> = {};
  try { state = JSON.parse(fs.readFileSync(path.join(runDir, "windows-run.json"), "utf8").replace(/^﻿/, "")); } catch { /* the script did not get that far */ }
  return { state, exit: r.status ?? -1, tail };
}

async function main(): Promise<number> {
  const opts = { repoRoot: root, labDir, flowsDir: path.join(appDir, "testlab", "flows"), flowsPcDownDir: path.join(appDir, "testlab", "flows-pc-down"), apkVersionName: versionName() };
  const deps: LabDeps = dry
    ? {
        buildApk: (runDir) => { const f = path.join(runDir, "stand-in.apk"); fs.writeFileSync(f, "stand-in APK for the dry run"); fs.writeFileSync(path.join(runDir, "gradle-build.log"), "dry run: no build\n"); return f; },
        startFakePc,
        // The stand-in Windows half talks to the stand-in PC on whatever port it got (0 = a free one).
        runWindows: (runDir) => dryRunWindows(fakePcPort, [], { kept: flag("keep-phone") })(runDir),
        log,
      }
    : { buildApk, startFakePc, runWindows, log };
  const { results, runDir, lines } = await runLab(deps, opts);
  for (const line of lines) console.log(line);
  console.log(`results ${path.join(labDir, "RESULTS.json")}${dry ? ` (dry run, run folder ${runDir})` : ""}`);
  return exitCodeFor(results);
}

main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(2); });
