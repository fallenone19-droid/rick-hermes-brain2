/**
 * Android builds (Michael, 2026-12-18). The model (Aider, in its no-network box) cannot see a JDK, the Android SDK or Gradle, so it used to
 * write Kotlin blind. Now the HOST compiles: after every turn the project is copied, built with Gradle in a second box (no network, /home
 * hidden, the real Gradle cache visible only through a throw-away overlay so a build script can never change it), and the compiler errors
 * or failing unit tests go back to the model as a repair turn, exactly like `node --test` failures do for a web app. A successful build
 * leaves a debug APK for the chat to hand over.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runInSandbox } from "../rick-local-worker/agent";
import { ANDROID_LINT_CMD, LINT_XML, lintAvailable, lintResultFrom, type LintResult } from "./lint";
import { bwrapAvailable } from "../rick-local-worker/sandbox";
import { PARTS_DIR, type Recipe } from "./recipes";
import { ANDROID_OPTIONAL_LIBRARIES, ANDROID_TEMPLATE, ANDROID_TEMPLATE_LIBRARIES, ANDROID_TEMPLATE_PACKAGE } from "./template";

export const ANDROID_BUILD_TIMEOUT_MS = 12 * 60_000;
export const ANDROID_BUILD_CMD = "gradle --offline :app:testDebugUnitTest :app:assembleDebug";
/** The picture step: only the screenshot test, switched on with -Pshots (the normal run excludes it). */
export const ANDROID_SHOT_CMD = 'gradle --offline :app:testDebugUnitTest --tests "*ScreenshotTest" -Pshots';
const BOX_GRADLE_HOME = "/tmp/rick-gradle-home";

export type AndroidToolchain = { javaHome: string; gradleHome: string; sdk: string; gradleCache: string };

/** Where the JDK, Gradle, the Android SDK and the offline cache are on this machine. Null if any is missing. */
export function findAndroidToolchain(env: NodeJS.ProcessEnv = process.env, home = os.homedir()): AndroidToolchain | null {
  const root = env.RICK_ANDROID_BUILD_DIR || path.join(home, "rick-android-build");
  const first = (dir: string, re: RegExp): string | null => {
    try {
      const n = fs.readdirSync(dir).filter((x) => re.test(x)).sort().pop();
      return n ? path.join(dir, n) : null;
    } catch {
      return null;
    }
  };
  const javaHome = env.RICK_JAVA_HOME || first(root, /^jdk-17/);
  const gradleHome = env.RICK_GRADLE_HOME || (() => { const d = first(path.join(root, "gradle-dist"), /^gradle-8/); return d; })();
  const sdk = env.RICK_ANDROID_SDK || path.join(home, "android-sdk");
  const gradleCache = env.RICK_GRADLE_CACHE || path.join(home, ".gradle");
  const ok = javaHome && fs.existsSync(path.join(javaHome, "bin", "java")) && gradleHome && fs.existsSync(path.join(gradleHome, "bin", "gradle")) && fs.existsSync(path.join(sdk, "platforms")) && fs.existsSync(path.join(gradleCache, "caches", "modules-2"));
  return ok ? { javaHome: javaHome!, gradleHome: gradleHome!, sdk, gradleCache } : null;
}

export function androidBuildAvailable(): boolean {
  return bwrapAvailable() && findAndroidToolchain() !== null;
}

/** True when the request is clearly for an Android app. Deliberately narrow: "android" or an APK, not a web page that mentions phones. */
export function wantsAndroid(request: string): boolean {
  const t = request.toLowerCase();
  if (/\b(ios|iphone|ipad)\b/.test(t) && !/\bandroid\b/.test(t)) return false;
  return /\bandroid\b/.test(t) || /\.apk\b|\bapk\b/.test(t) || /\bkotlin\b.*\b(app|application)\b|\bjetpack compose\b/.test(t);
}

const git = (cwd: string, args: string[]) => execFileSync("git", ["-c", "user.email=rick@localhost", "-c", "user.name=Rick Control Center", ...args], { cwd, stdio: "ignore" });

/** Puts the starter project into a new job repo and commits it, so the model's first turn is a change to a working app. */
export function seedAndroidTemplate(repoPath: string, o: { commit?: boolean; recipes?: Recipe[] } = {}): void {
  for (const [rel, text] of Object.entries(ANDROID_TEMPLATE)) {
    const abs = path.join(repoPath, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text, "utf8");
  }
  fs.writeFileSync(path.join(repoPath, ".gitignore"), "build/\n.gradle/\nlocal.properties\n*.apk\n.rick-out/\n", "utf8");
  if (o.recipes?.length) seedRecipes(repoPath, o.recipes);
  if (o.commit === false) return;
  git(repoPath, ["add", "-A"]);
  git(repoPath, ["commit", "-q", "-m", "Android starter app"]);
}

/** Writes the chosen ready-made parts into the project and adds their permissions and receivers to the manifest. */
export function seedRecipes(repoPath: string, recipes: Recipe[]): void {
  const dir = path.join(repoPath, PARTS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const perms: string[] = [];
  const children: string[] = [];
  for (const r of recipes) {
    for (const [name, text] of Object.entries(r.files)) fs.writeFileSync(path.join(dir, name), text, "utf8");
    perms.push(...(r.manifest?.permissions ?? []));
    children.push(...(r.manifest?.application ?? []));
  }
  if (!perms.length && !children.length) return;
  const mf = path.join(repoPath, "app/src/main/AndroidManifest.xml");
  let x = fs.readFileSync(mf, "utf8");
  if (perms.length) x = x.replace(/(\s*<uses-permission android:name="android.permission.INTERNET" \/>)/, `$1\n    ${perms.join("\n    ")}`);
  if (children.length) x = x.replace(/(\s*<\/application>)/, `\n        ${children.join("\n        ")}$1`);
  fs.writeFileSync(mf, x, "utf8");
}

/** Adds optional libraries to a project's app/build.gradle.kts the way the build rules tell the model to (plugin line, dependency lines). Used by tests and the one-time cache download. */
export function addOptionalLibraries(repoPath: string, names: string[] | "all" = "all"): void {
  const gradle = path.join(repoPath, "app/build.gradle.kts");
  let g = fs.readFileSync(gradle, "utf8");
  for (const l of ANDROID_OPTIONAL_LIBRARIES) {
    if (names !== "all" && !names.includes(l.name)) continue;
    if (l.plugin) g = g.replace(/^plugins \{\n([\s\S]*?)\n\}/, (_m, body: string) => `plugins {\n${body}\n    ${l.plugin}\n}`);
    g = g.replace('    testImplementation("junit:junit:4.13.2")', `    ${l.lines.join("\n    ")}\n    testImplementation("junit:junit:4.13.2")`);
  }
  fs.writeFileSync(gradle, g);
}

/** The standing rules for an Android build turn (replaces the web-app rules). */
export const STANDING_ANDROID_DIRECTIVE =
  "\n\nThis is an ANDROID app written in Kotlin with Jetpack Compose, built on the starter project already in this repository " +
  `(package ${ANDROID_TEMPLATE_PACKAGE}, minSdk 31). Rules:\n` +
  "- Two entry points in AppScreen.kt. `AppScreen()` is the real main screen (MainActivity shows it; it may use the database, ViewModels, navigation). `AppPreview()` is a parameterless composable that draws the SAME main screen with made-up SAMPLE data (3 to 6 realistic items, not an empty list) and nothing that needs Android: no Context, no database, no ViewModel, no AlarmManager. A picture of AppPreview() is drawn on the JVM and shown to the person who asked, so it must render on its own. " +
  "To make that possible write every screen as a plain stateless function of what it shows (`fun HabitListContent(habits: List<Habit>, onToggle: (Habit) -> Unit, onAdd: () -> Unit)`): AppScreen() collects the real state and calls it, AppPreview() calls it with sample data. Never delete or edit ScreenshotTest.kt.\n" +
  "- DESIGN. The starter has a design kit in AppTheme.kt: `AppTheme { }` (light and dark colors, rounded shapes, type scale), `AppScaffold(title, onBack, onAdd) { padding -> }`, `AppCard { }`, `SectionTitle(\"...\")`, `EmptyState(icon, title, hint)`. Build EVERY screen from them: a top bar with a clear title, content inside `Modifier.padding(padding).padding(16.dp)` with 12 to 16 dp between items, each item in an AppCard, headings with MaterialTheme.typography (titleMedium, bodyMedium), colors only from MaterialTheme.colorScheme (never hard-coded black/white text), a floating add button (onAdd) when the screen adds things, and an EmptyState when a list is empty. " +
  "Make the app feel finished: a real name in the top bar (also set android:label in AndroidManifest.xml), icons (Icons.Filled.* core icons) next to actions, big tap targets (at least 48 dp), clear buttons (Button for the main action, OutlinedButton or TextButton for the rest), form fields with labels and sensible keyboard types, and a short sentence of feedback for what just happened. You may change the colors at the top of AppTheme.kt so the app has its own identity (keep contrast readable), and the two colors in res/drawable/ic_launcher_background.xml and ic_launcher_foreground.xml for the app icon.\n" +
  "- Follow the person's answers on look and layout exactly. A style or color they named: change the colors at the top of AppTheme.kt to match (a dark style: use `AppTheme(dark = true)` in MainActivity.kt; a playful style: brighter, warmer colors). A layout they named (bottom tabs, one main list with an add button, a dashboard first): build exactly that. Every feature they asked for must exist and work. When the task lists READY-MADE PARTS, use them rather than writing your own.\n" +
  "- Add your screens and logic as .kt files under app/src/main/kotlin/com/rickapp/app/. Keep MainActivity.kt as the launcher activity and change what it shows.\n" +
  `- The build has NO network and a fixed offline library cache. Already in app/build.gradle.kts: ${ANDROID_TEMPLATE_LIBRARIES.join(", ")}. ` +
  "Also available, but ONLY by adding exactly the lines below to app/build.gradle.kts (copy them character for character; any other library or version cannot be downloaded and the build fails):\n" +
  ANDROID_OPTIONAL_LIBRARIES.map((l) => `    * ${l.name} (${l.use}): ${l.plugin ? `add ${l.plugin} to the plugins { } block of app/build.gradle.kts and ` : ""}add to dependencies { }: ${l.lines.join(" ; ")}`).join("\n") +
  "\n  Do not add any other dependency or plugin and do not edit settings.gradle.kts, the root build.gradle.kts or gradle.properties. No icons-extended (use the core icons or draw shapes in Compose), no Hilt/Dagger, no Retrofit, no Firebase. " +
  "Without those libraries use plain Compose state (remember/mutableStateOf) and a simple `when` on a screen name for navigation, and SharedPreferences or a file for data.\n" +
  "- Exact imports that are easy to get wrong: androidx.compose.foundation.text.KeyboardOptions (NOT ui.text.input), androidx.compose.ui.text.input.KeyboardType, androidx.compose.foundation.lazy.LazyColumn, androidx.compose.foundation.layout.* (Column, Row, Box, Spacer, padding, fillMaxWidth), " +
  "androidx.compose.runtime.* (remember, mutableStateOf, getValue, setValue), androidx.compose.ui.Modifier, androidx.compose.ui.unit.dp, androidx.compose.material.icons.Icons and androidx.compose.material.icons.filled.* (core icons only).\n" +
  "- You cannot run the build yourself. After you finish, the project is compiled and its unit tests are run, and every compiler error or failing test is sent back to you to fix, so write careful, simple, compiling Kotlin and use only APIs you are sure exist.\n" +
  "- Put the app's real logic (calculations, rules, parsing, data handling) in plain Kotlin functions and classes with no Android types, in their own files, and write JUnit4 tests for it in app/src/test/kotlin/com/rickapp/app/ (org.junit.Test, org.junit.Assert; no Robolectric, no mockito, no kotlin.test). Replace the sample GreetingTest.\n" +
  "- Do not add other drawable or mipmap resources, XML layouts or themes; draw everything in Compose (the starter already has the app icon files). You may change the app label in AndroidManifest.xml.\n" +
  "- Replace the README.md with what the app does and how to install the APK (copy it to the phone and open it, allow installs from this source).";

export type AndroidBuildResult = {
  ran: boolean;
  /** The whole build (compile + unit tests + APK) succeeded. */
  ok: boolean;
  /** true/false when unit tests were part of it; null when the build never got that far or there were none. */
  testsPassed: boolean | null;
  apkPath: string | null;
  apkBytes: number;
  /** A PNG of the app's main screen (AppPreview(), drawn on the JVM), or null if it could not be drawn. Never makes the build fail. */
  screenshotPath?: string | null;
  /** Android Lint on the built project (errors only fail a build); absent when the build itself failed. */
  lint?: LintResult | null;
  /** The part of the output the model needs: compiler errors and failing tests. */
  tail: string;
  seconds: number;
  reason?: string;
};

/** Pulls the useful lines (Kotlin errors, failing tests, Gradle's own "what went wrong") out of Gradle's very long output. Exported for tests. */
export function digestGradleOutput(out: string, max = 1800): string {
  const lines = out.split("\n").map((l) => l.replace(/\r$/, ""));
  const keep: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (/^e: /.test(l) || /error:/.test(l) || /FAILED$/.test(l.trim()) || /^\s*(Caused by|java\.lang\.|org\.junit|AssertionError|expected:)/.test(l) || /No cached version|Could not resolve|Could not find/.test(l)) keep.push(l.replace(/^e: file:\/\/\/.*?\/app\/src\//, "e: app/src/").replace(/^e: \//, "e: "));
    else if (/^\* What went wrong:/.test(l)) keep.push(l, lines[i + 1] ?? "", lines[i + 2] ?? "");
  }
  const text = [...new Set(keep.filter((x) => x.trim()))].join("\n");
  return (text || out.slice(-max)).slice(0, max);
}

function copyTree(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if ([".git", "build", ".gradle", ".rick-out", "node_modules"].includes(e.name) || e.isSymbolicLink()) continue;
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isDirectory()) copyTree(s, d);
    else if (e.isFile() && fs.statSync(s).size < 2_000_000) fs.copyFileSync(s, d);
  }
}

/** The stable temp path a job's APK is written to (one per job, overwritten by every build, removed by whoever hands it over). */
export function shotOutPath(repoPath: string): string {
  return path.join(os.tmpdir(), `rick-shot-${path.basename(repoPath).replace(/[^A-Za-z0-9._-]/g, "_")}.png`);
}
const SHOT_TIMEOUT_MS = 4 * 60_000;

/** Draws the app's main screen (ScreenshotTest, Paparazzi on the JVM, no emulator) in its own box and returns the PNG, or null. Never throws. */
async function takeScreenshot(proj: string, repoPath: string, tool: AndroidToolchain): Promise<string | null> {
  try {
    if (!fs.existsSync(path.join(proj, "app", "src", "test", "kotlin", "com", "rickapp", "app", "ScreenshotTest.kt"))) return null; // an older project without the starter's picture test
    const r = await runInSandbox({ ...androidBoxOptions(proj, tool, SHOT_TIMEOUT_MS, ANDROID_SHOT_CMD) });
    if (r.timedOut || r.exitCode !== 0) return null;
    const dir = path.join(proj, "app", "build", "reports", "paparazzi", "debug", "images");
    if (!fs.existsSync(dir)) return null;
    const pngs = fs.readdirSync(dir).filter((f) => f.endsWith(".png")).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    if (!pngs.length) return null;
    const out = shotOutPath(repoPath);
    fs.copyFileSync(path.join(dir, pngs[0]!.f), out);
    return out;
  } catch {
    return null;
  }
}

export function apkOutPath(repoPath: string): string {
  return path.join(os.tmpdir(), `rick-apk-${path.basename(repoPath).replace(/[^A-Za-z0-9._-]/g, "_")}.apk`);
}

/** The exact box the Gradle build runs in. Exported so a test can look at the real options (no network, the cache only as an overlay). */
export function androidBoxOptions(proj: string, tool: AndroidToolchain, timeoutMs?: number, cmd: string = ANDROID_BUILD_CMD): Parameters<typeof runInSandbox>[0] {
  return {
    workdir: proj,
    workdirMode: "rw",
    roBinds: [tool.javaHome, tool.gradleHome, tool.sdk],
    // the real Gradle cache is the read-only lower layer; everything the build writes goes to a throw-away upper layer
    extraBwrapArgs: ["--overlay-src", tool.gradleCache, "--tmp-overlay", BOX_GRADLE_HOME],
    unshareNet: true,
    env: {
      PATH: `${tool.javaHome}/bin:${tool.gradleHome}/bin:/usr/local/bin:/usr/bin:/bin`,
      JAVA_HOME: tool.javaHome, ANDROID_HOME: tool.sdk, ANDROID_SDK_ROOT: tool.sdk, GRADLE_USER_HOME: BOX_GRADLE_HOME,
      HOME: "/tmp", LANG: "C.UTF-8", GRADLE_OPTS: "-Dorg.gradle.daemon=false -Dfile.encoding=UTF-8",
    },
    argv: ["/bin/sh", "-c", `${cmd} --no-daemon --console=plain 2>&1`],
    timeoutMs: timeoutMs ?? ANDROID_BUILD_TIMEOUT_MS,
  };
}

/**
 * Builds the project's debug APK and runs its unit tests, in a box. Works on a COPY: nothing the build writes (or any script in the
 * build files does) reaches the job's repo. Never throws.
 */
export async function buildAndroidProject(repoPath: string, o: { timeoutMs?: number; tool?: AndroidToolchain | null; screenshot?: boolean; lint?: boolean } = {}): Promise<AndroidBuildResult> {
  const t0 = Date.now();
  const fail = (reason: string): AndroidBuildResult => ({ ran: false, ok: false, testsPassed: null, apkPath: null, apkBytes: 0, tail: reason, seconds: Math.round((Date.now() - t0) / 1000), reason });
  try {
    const tool = o.tool === undefined ? findAndroidToolchain() : o.tool;
    if (!tool) return fail("the Android build tools (JDK, Gradle, SDK, offline cache) were not found on this machine");
    if (!bwrapAvailable()) return fail("the sandbox (bubblewrap) is not available");
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "rick-android-"));
    try {
      const proj = path.join(work, "p");
      copyTree(repoPath, proj);
      // the model must not point the build at some other SDK or a local Gradle install
      fs.rmSync(path.join(proj, "local.properties"), { force: true });
      const r = await runInSandbox({ ...androidBoxOptions(proj, tool, o.timeoutMs) });
      const seconds = Math.round((Date.now() - t0) / 1000);
      if (r.timedOut) return { ran: true, ok: false, testsPassed: null, apkPath: null, apkBytes: 0, tail: "the build timed out", seconds };
      const apk = path.join(proj, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
      const built = r.exitCode === 0 && fs.existsSync(apk);
      let apkPath: string | null = null;
      let apkBytes = 0;
      if (built) {
        apkPath = apkOutPath(repoPath);
        fs.copyFileSync(apk, apkPath);
        apkBytes = fs.statSync(apkPath).size;
      }
      const screenshotPath = built && o.screenshot !== false ? await takeScreenshot(proj, repoPath, tool) : null;
      const lint = built && o.lint !== false ? await runLint(proj, tool) : null;
      const resDir = path.join(proj, "app", "build", "test-results", "testDebugUnitTest");
      const hadTests = fs.existsSync(resDir) && fs.readdirSync(resDir).some((f) => f.endsWith(".xml"));
      const compiled = /> Task :app:compileDebugKotlin/.test(r.out) && !/(^|\n)e: /.test(r.out);
      return {
        ran: true, ok: built, apkPath, apkBytes, seconds, screenshotPath, lint,
        testsPassed: built ? (hadTests ? true : null) : (compiled || hadTests) && /FAILED|There were failing tests/.test(r.out) ? false : null,
        tail: built ? "" : digestGradleOutput(r.out),
      };
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
}

/** One plain sentence for the chat about the APK. */
/** Lint on the already-built copy. Never throws; anything that stops it is "not run", never "clean". */
async function runLint(proj: string, tool: AndroidToolchain): Promise<LintResult> {
  const t0 = Date.now();
  const secs = () => Math.round((Date.now() - t0) / 1000);
  if (!lintAvailable(tool)) return lintResultFrom(null, 0, "Android Lint's libraries are not in the offline build cache");
  try {
    fs.rmSync(path.join(proj, LINT_XML), { force: true });
    const r = await runInSandbox({ ...androidBoxOptions(proj, tool, 6 * 60_000, ANDROID_LINT_CMD) });
    if (r.timedOut) return lintResultFrom(null, secs(), "Lint timed out");
    const xmlFile = path.join(proj, LINT_XML);
    return lintResultFrom(fs.existsSync(xmlFile) ? fs.readFileSync(xmlFile, "utf8").split(`${proj}/`).join("") : null, secs(), `Lint did not finish: ${digestGradleOutput(r.out).slice(0, 200)}`);
  } catch (e) {
    return lintResultFrom(null, secs(), e instanceof Error ? e.message.slice(0, 200) : String(e));
  }
}

export function describeApk(b: { apkBytes?: number; ok?: boolean; screenshotPath?: string | null } | undefined): string {
  if (!b) return "";
  if (!b.ok) return " The app does not build yet, so there is no APK.";
  const mb = ((b.apkBytes ?? 0) / 1_000_000).toFixed(1);
  const pic = b.screenshotPath ? " The picture is the main screen drawn without a phone, so it shows the layout, not how it behaves." : " I could not draw a picture of its main screen.";
  if ((b.apkBytes ?? 0) > 25 * 1024 * 1024) return ` The app compiles and its unit tests pass, but the debug APK (${mb} MB) is too big to attach here.${pic}`;
  return ` The app compiles, its unit tests pass, and a debug APK (${mb} MB) is attached: copy it to your phone and open it.${pic}`;
}
