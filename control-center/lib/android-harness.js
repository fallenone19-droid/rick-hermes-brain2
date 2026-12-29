/**
 * The Android half of the test and run harness (Michael, 2026-12-22, item 2):
 *
 *   build_android  Builds a project's debug APK with the offline toolchain on this PC (JDK 17, Gradle 8, the Android SDK and
 *                  the offline Gradle cache under ~/rick-android-build and ~/android-sdk). Works on a COPY of the project, so
 *                  nothing the build writes lands in the project. Returns the APK (saved as a chat file when the chat can
 *                  take it, 25 MB cap) and a digest of the compiler errors when it fails.
 *   run_android    Puts an APK on the virtual phone (the Android emulator on the Windows side of this PC, AVD rick-phone),
 *                  starts the app, waits, takes a SCREENSHOT and reads the app's error log: it says whether the app crashed.
 *                  The screenshot is saved as a chat file, so Michael sees it and look_at_page-style review can happen.
 *                  The Windows half is lib/android-phone.ps1 (boot, install, launch, screencap, logcat), run through
 *                  powershell.exe; files are exchanged through the Windows temp folder, which both sides can read.
 *
 * Both say plainly when they cannot run (no toolchain, no phone, boot failure) instead of guessing.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { designCheck } from "./design-compare.js";
import { visionAsk } from "./page-eyes.js";

export const ANDROID_BUILD_TIMEOUT_MS = 15 * 60_000;
export const PHONE_TIMEOUT_MS = 6 * 60_000;
export const APK_CHAT_CAP = 25 * 1024 * 1024;
const SKIP_DIRS = new Set(["node_modules", ".git", "build", ".gradle", ".idea", ".rick-out"]);

const run = (cmd, args, opts = {}) =>
  new Promise((resolve) => {
    const t0 = Date.now();
    execFile(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, killSignal: "SIGKILL", ...opts }, (err, stdout, stderr) =>
      resolve({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, timedOut: !!(err && err.killed), out: `${stdout || ""}${stderr ? `\n${stderr}` : ""}`, ms: Date.now() - t0 }),
    );
  });
const exists = (p) => { try { fs.statSync(p); return true; } catch { return false; } };

/** Where the JDK, Gradle, the SDK and the offline cache are. Null when any is missing (same places Rick's builder uses). */
export function findAndroidToolchain(env = process.env, home = os.homedir()) {
  const root = env.RICK_ANDROID_BUILD_DIR || path.join(home, "rick-android-build");
  const first = (dir, re) => { try { const n = fs.readdirSync(dir).filter((x) => re.test(x)).sort().pop(); return n ? path.join(dir, n) : null; } catch { return null; } };
  const javaHome = env.RICK_JAVA_HOME || first(root, /^jdk-17/);
  const gradleHome = env.RICK_GRADLE_HOME || first(path.join(root, "gradle-dist"), /^gradle-8/);
  const sdk = env.RICK_ANDROID_SDK || path.join(home, "android-sdk");
  const gradleCache = env.RICK_GRADLE_CACHE || path.join(home, ".gradle");
  const ok = javaHome && exists(path.join(javaHome, "bin", "java")) && gradleHome && exists(path.join(gradleHome, "bin", "gradle")) && exists(path.join(sdk, "platforms")) && exists(gradleCache);
  return ok ? { javaHome, gradleHome, sdk, gradleCache } : null;
}

/** The DEBUG app's id from app/build.gradle(.kts): applicationId plus the debug applicationIdSuffix when there is one. Null if unknown. */
export function appIdOf(folder) {
  for (const f of ["app/build.gradle.kts", "app/build.gradle"]) {
    let g = "";
    try { g = fs.readFileSync(path.join(folder, f), "utf8"); } catch { continue; }
    const m = /applicationId\s*[=\s]\s*["']([A-Za-z][\w.]*)["']/.exec(g);
    if (!m) continue;
    const debug = /\bdebug\s*\{([\s\S]*?)\n\s*\}/.exec(g);
    const suffix = debug ? /applicationIdSuffix\s*[=\s]\s*["']([\w.]+)["']/.exec(debug[1]) : null;
    return `${m[1]}${suffix ? suffix[1] : ""}`;
  }
  return null;
}

export function isAndroidProject(folder) {
  return (exists(path.join(folder, "settings.gradle.kts")) || exists(path.join(folder, "settings.gradle"))) && exists(path.join(folder, "app"));
}

function copyTree(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name) || e.isSymbolicLink()) continue;
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isDirectory()) copyTree(s, d); else if (e.isFile()) fs.copyFileSync(s, d);
  }
}

/** The lines of Gradle output worth reading: Kotlin/Java errors, "What went wrong", failing tests. */
export function digestGradleOutput(out, max = 2200) {
  const lines = String(out || "").split("\n");
  const keep = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^e: |error: |^\* What went wrong|FAILED$|^> |Unresolved reference|Could not resolve|Execution failed|No cached version|offline mode|BUILD FAILED/.test(l)) {
      keep.push(l.trim().slice(0, 240));
      if (/^\* What went wrong/.test(l)) for (let k = 1; k <= 3 && i + k < lines.length; k++) keep.push(lines[i + k].trim().slice(0, 240));
    }
  }
  const text = [...new Set(keep)].join("\n");
  return (text || lines.slice(-25).join("\n")).slice(0, max);
}

/**
 * Builds the debug APK on a copy of `folder`. Never throws.
 * Returns { status: "built"|"failed"|"could_not_run", apkPath, apkBytes, seconds, digest, reason }.
 */
export async function buildAndroid({ folder, task = ":app:assembleDebug" } = {}, env = process.env) {
  const t0 = Date.now();
  const dir = path.resolve(String(folder || ""));
  if (!exists(dir)) return { status: "could_not_run", reason: `no such folder: ${dir}` };
  if (!isAndroidProject(dir)) return { status: "could_not_run", reason: `${dir} is not an Android project (needs settings.gradle(.kts) and an app/ module)` };
  const tool = findAndroidToolchain(env);
  if (!tool) return { status: "could_not_run", reason: "the offline Android build tools (JDK 17, Gradle 8, SDK, Gradle cache) were not found on this PC" };
  let work = "";
  try {
    work = fs.mkdtempSync(path.join(os.tmpdir(), "android-build-"));
    const proj = path.join(work, "p");
    copyTree(dir, proj);
    fs.rmSync(path.join(proj, "local.properties"), { force: true }); // the build must use THIS SDK, not one the project points at
    const r = await run(path.join(tool.gradleHome, "bin", "gradle"), ["--offline", task, "--no-daemon", "--console=plain"], {
      cwd: proj,
      timeout: ANDROID_BUILD_TIMEOUT_MS,
      env: {
        PATH: `${tool.javaHome}/bin:${tool.gradleHome}/bin:/usr/local/bin:/usr/bin:/bin`, HOME: os.homedir(), LANG: "C.UTF-8",
        JAVA_HOME: tool.javaHome, ANDROID_HOME: tool.sdk, ANDROID_SDK_ROOT: tool.sdk, GRADLE_USER_HOME: tool.gradleCache,
        GRADLE_OPTS: "-Dorg.gradle.daemon=false -Dfile.encoding=UTF-8", CI: "1", TERM: "dumb",
      },
    });
    const seconds = Math.round((Date.now() - t0) / 1000);
    if (r.timedOut) return { status: "failed", seconds, digest: "the build did not finish within 15 minutes", reason: "timed out" };
    const apk = path.join(proj, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
    if (r.code === 0 && exists(apk)) {
      const outDir = path.join(env.CONTROL_CENTER_DATA_DIR || "data", "apks");
      fs.mkdirSync(outDir, { recursive: true });
      const apkPath = path.join(outDir, `${path.basename(dir).replace(/[^A-Za-z0-9._-]/g, "_")}-debug.apk`);
      fs.copyFileSync(apk, apkPath);
      return { status: "built", apkPath, apkBytes: fs.statSync(apkPath).size, seconds, appId: appIdOf(dir), digest: "" };
    }
    return { status: "failed", seconds, digest: digestGradleOutput(r.out), exitCode: r.code };
  } catch (e) {
    return { status: "could_not_run", reason: e instanceof Error ? e.message : String(e) };
  } finally {
    if (work) fs.rmSync(work, { recursive: true, force: true });
  }
}

export function describeBuild(r, { apkToken = "" } = {}) {
  if (r.status === "could_not_run") return `ANDROID BUILD COULD NOT RUN: ${r.reason}`;
  if (r.status === "failed") return `ANDROID BUILD FAILED (${r.seconds}s). Compiler and Gradle messages:\n${r.digest}\nFix the code, then build again. (The build is offline: only libraries already in the cache can be used; a "Could not resolve"/"No cached version" line means a dependency is not available here.)`;
  const mb = (r.apkBytes / 1_000_000).toFixed(1);
  return `ANDROID BUILD OK (${r.seconds}s): debug APK ${mb} MB at ${r.apkPath}${r.appId ? `, app id ${r.appId}` : ""}.${apkToken ? ` Attached to the chat: ${apkToken}.` : ""} Now run_android to install it on the virtual phone and SEE it (screenshot + crash check) before you say it works.`;
}

/* ------------------------------------------------------------------ run_android */

let windowsTemp;
async function windowsTempDir() {
  if (windowsTemp !== undefined) return windowsTemp;
  const r = await run("cmd.exe", ["/c", "echo %TEMP%"], { cwd: "/mnt/c", timeout: 10_000 });
  const m = /^([A-Za-z]):\\(.*)$/.exec((r.out.trim().split(/\r?\n/)[0] || "").trim());
  const linux = m ? `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, "/")}` : null;
  const found = linux && exists(linux) ? { linux, win: r.out.trim().split(/\r?\n/)[0].trim() } : null;
  if (found) windowsTemp = found; // a failure is not remembered: one slow interop start must not disable the phone until a restart
  return found;
}
async function winPath(p) {
  const r = await run("wslpath", ["-w", p], { timeout: 10_000 });
  return r.out.trim() || p;
}
export function phoneAvailable() {
  return exists("/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe") || exists("/mnt/c/Windows/System32/cmd.exe");
}
const PS1 = path.join(path.dirname(fileURLToPath(import.meta.url)), "android-phone.ps1");

/**
 * Installs `apk` (or the project's last built APK) on the virtual phone, starts `appId`, takes a screenshot, reads the error
 * log. `stop: true` just stops the phone. Never throws.
 * Returns { status: "ok"|"crashed"|"could_not_run", png, screenshotPath, android, serial, bootedNow, bootSeconds, logTail, stillRunning, reason, seconds }.
 */
export async function runAndroid({ folder, apk, appId, stop = false } = {}, env = process.env) {
  const t0 = Date.now();
  if (!phoneAvailable()) return { status: "could_not_run", reason: "the virtual phone lives on the Windows side of this PC and Windows tools are not reachable from here" };
  const tmp = await windowsTempDir();
  if (!tmp) return { status: "could_not_run", reason: "could not find the Windows temp folder to exchange files with the phone" };
  let apkPath = apk ? path.resolve(String(apk)) : "";
  let id = appId || "";
  if (!stop && folder) {
    const dir = path.resolve(String(folder));
    if (!apkPath) {
      const guess = path.join(env.CONTROL_CENTER_DATA_DIR || "data", "apks", `${path.basename(dir).replace(/[^A-Za-z0-9._-]/g, "_")}-debug.apk`);
      if (exists(guess)) apkPath = guess;
    }
    if (!id) id = appIdOf(dir) || "";
  }
  if (!stop && !apkPath) return { status: "could_not_run", reason: "no APK: give apk, or build_android the folder first" };
  if (!stop && apkPath && !exists(apkPath)) return { status: "could_not_run", reason: `APK not found: ${apkPath}` };
  let work = "";
  try {
    work = fs.mkdtempSync(path.join(tmp.linux, "android-run-"));
    if (apkPath) fs.copyFileSync(apkPath, path.join(work, "app.apk"));
    const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", await winPath(PS1), "-WorkDir", await winPath(work)];
    if (stop) args.push("-StopPhone");
    else { args.push("-Apk", await winPath(path.join(work, "app.apk"))); if (id) args.push("-AppId", id); }
    if (env.ANDROID_AVD) args.push("-Avd", env.ANDROID_AVD);
    const r = await run("powershell.exe", args, { cwd: "/mnt/c", timeout: PHONE_TIMEOUT_MS });
    const seconds = Math.round((Date.now() - t0) / 1000);
    let state = null;
    try { state = JSON.parse(fs.readFileSync(path.join(work, "STATE.json"), "utf8").replace(/^\uFEFF/, "")); } catch { state = null; }
    if (r.timedOut) return { status: "could_not_run", reason: `the phone step did not finish within ${PHONE_TIMEOUT_MS / 60_000} minutes${state?.error ? ` (${state.error})` : ""}`, seconds };
    if (!state) return { status: "could_not_run", reason: `the phone script left no result (exit ${r.code}): ${r.out.trim().slice(-300)}`, seconds };
    if (stop) return state.ok ? { status: "ok", stopped: true, reason: state.error, seconds } : { status: "could_not_run", reason: state.error || "the phone could not be stopped", seconds };
    if (state.error && !state.screenshot) return { status: "could_not_run", reason: state.error, bootedNow: state.bootedNow, bootSeconds: state.bootSeconds, seconds };
    let png = null;
    try { png = fs.readFileSync(path.join(work, "shot.png")); } catch { png = null; }
    return {
      status: state.crashed ? "crashed" : "ok", png, android: state.android, serial: state.serial, bootedNow: state.bootedNow, bootSeconds: state.bootSeconds,
      installOk: state.installOk, launched: state.launched, stillRunning: state.stillRunning, logTail: String(state.logTail || "").slice(-2500), appId: id, note: state.error || "", seconds,
    };
  } catch (e) {
    return { status: "could_not_run", reason: e instanceof Error ? e.message : String(e) };
  } finally {
    if (work) try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* the Windows temp cleanup takes it */ }
  }
}

export function describeRun(r, { screenshotToken = "" } = {}) {
  if (r.status === "could_not_run") return `PHONE RUN COULD NOT HAPPEN: ${r.reason}${r.bootedNow ? ` (tried to boot the virtual phone for ${r.bootSeconds}s)` : ""}`;
  if (r.stopped) return `Virtual phone: ${r.reason}.`;
  const head = `PHONE RUN ${r.status === "crashed" ? "CRASHED" : "OK"}: ${r.appId || "the app"} on Android ${r.android} (${r.serial}${r.bootedNow ? `, phone booted in ${r.bootSeconds}s` : ""}; ${r.seconds}s).`;
  const lines = [head];
  lines.push(`installed: ${r.installOk ? "yes" : "no"}; started: ${r.launched ? "yes" : "no"}; still running after the wait: ${r.stillRunning ? "yes" : "NO"}.`);
  if (screenshotToken) lines.push(`Screenshot of the phone: ${screenshotToken} (Michael sees it in the chat).`);
  if (r.note) lines.push(`note: ${r.note}`);
  if (r.status === "crashed" || r.logTail) lines.push(`APP ERROR LOG (last lines):\n${r.logTail || "(none)"}`);
  if (r.status === "crashed") lines.push("The app crashed on start. Read the FATAL EXCEPTION lines, fix the code, build_android again, then run_android again.");
  else if (!r.stillRunning && r.launched) lines.push("The app started but was not running a few seconds later: it may have crashed silently or closed itself. Check the log and the screenshot.");
  return lines.join("\n");
}

export const BUILD_ANDROID_TOOL = {
  type: "function",
  function: {
    name: "build_android",
    description: "Build an Android project's debug APK with the offline toolchain on this PC (Gradle, JDK 17, Android SDK; only libraries already in the offline cache). Returns the APK (attached to the chat when under 25 MB) or the compiler errors. Use after every change to an Android app; then run_android to see it on the virtual phone.",
    parameters: { type: "object", properties: { folder: { type: "string", description: "The Android project folder (has settings.gradle.kts and app/)." } }, required: ["folder"] },
  },
};

export const RUN_ANDROID_TOOL = {
  type: "function",
  function: {
    name: "run_android",
    description: "Install an APK on the virtual phone (Android emulator on this PC), start the app, wait a few seconds, take a SCREENSHOT (saved to the chat) and read the app's error log: tells you whether it crashed and shows what the first screen looks like. Give folder (uses the APK from build_android and the app id from the project) or apk + appId. stop: true turns the phone off. Booting the phone the first time can take 1 to 3 minutes.",
    parameters: {
      type: "object",
      properties: {
        folder: { type: "string", description: "The Android project folder built with build_android." },
        apk: { type: "string", description: "Optional path of an APK to install instead." },
        appId: { type: "string", description: "Optional application id (read from the project when folder is given)." },
        stop: { type: "boolean", description: "true: stop the virtual phone and do nothing else." },
      },
    },
  },
};

/**
 * build_android handler: builds, attaches the APK as a chat file (apk type) when small enough. Returns text for the model.
 */
export async function buildAndDescribe(args, { tenantBindKey, saveChatFile } = {}) {
  const r = await buildAndroid(args);
  let token = "";
  if (r.status === "built" && typeof saveChatFile === "function" && tenantBindKey && r.apkBytes <= APK_CHAT_CAP) {
    try { const saved = saveChatFile({ tenantBindKey, name: path.basename(r.apkPath), buffer: fs.readFileSync(r.apkPath) }); token = `[[file:${saved.id || saved.file_id}|${saved.name}]]`; } catch { token = ""; }
  }
  return describeBuild(r, { apkToken: token });
}

/** run_android handler: runs, saves the phone screenshot as a chat file (token look-phone-N.png so the vision review picks it up). */
export async function runAndDescribe(args, { tenantBindKey, saveChatFile, counter, design } = {}) {
  const r = await runAndroid(args);
  let token = "";
  if (r.png && typeof saveChatFile === "function" && tenantBindKey) {
    try { const n = counter ? counter() : 0; const saved = saveChatFile({ tenantBindKey, name: `look-android${n ? `-${n}` : ""}.png`, buffer: r.png }); token = `[[file:${saved.id || saved.file_id}|${saved.name}]]`; } catch { token = ""; }
  }
  const text = describeRun(r, { screenshotToken: token });
  // the design check (2026-12-28): the phone screenshot graded against the mobile reference app; `design` = { vision, userText }
  const designText = r.png && design?.vision?.model ? await designCheck(r.png, design.vision, { userText: design.userText || "", android: true, device: "phone", target: String(args?.folder || args?.apk || ""), ask: visionAsk }) : "";
  return designText ? `${text}\n${designText}` : text;
}
