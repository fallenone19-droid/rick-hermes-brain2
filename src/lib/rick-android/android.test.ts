import assert from "node:assert";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildTaskText, repairCap } from "../rick-job-builder/builder";
import { detectProjectKind, runPipeline, type Ask } from "../rick-job-builder/pipeline";
import { runInSandbox } from "../rick-local-worker/agent";
import { combineRequestAndAnswers } from "../rick-job-builder/clarify";
import { lintAvailable } from "./lint";
import { bwrapAvailable } from "../rick-local-worker/sandbox";
import { ANDROID_RECIPES, partsNote, pickRecipes, PARTS_DIR } from "./recipes";
import { addOptionalLibraries, seedRecipes, ANDROID_SHOT_CMD, androidBoxOptions, androidBuildAvailable, buildAndroidProject, describeApk, digestGradleOutput, findAndroidToolchain, seedAndroidTemplate, STANDING_ANDROID_DIRECTIVE, wantsAndroid } from "./android";
import { ANDROID_OPTIONAL_LIBRARIES, ANDROID_TEMPLATE, ANDROID_TEMPLATE_LIBRARIES } from "./template";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "andr-test-"));
const gitRepo = () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, "README.md"), "# x\n");
  execFileSync("git", ["init", "-q"], { cwd: d });
  execFileSync("git", ["add", "-A"], { cwd: d });
  execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=t", "commit", "-qm", "x"], { cwd: d });
  return d;
};

test("wantsAndroid is narrow: Android apps and APKs yes, web pages and iPhone no", () => {
  assert.ok(wantsAndroid("Build me an Android app for tracking habits"));
  assert.ok(wantsAndroid("make an apk that shows a timer"));
  assert.ok(wantsAndroid("a Kotlin app with Jetpack Compose"));
  assert.ok(!wantsAndroid("Build a calculator web page"));
  assert.ok(!wantsAndroid("an iPhone app for notes"));
  assert.ok(!wantsAndroid("a page that looks good on a phone"));
  assert.ok(wantsAndroid("an app for both iPhone and android"));
});

test("the starter template has the build files, the launcher activity and a sample test, and only offline-available libraries", () => {
  for (const f of ["settings.gradle.kts", "build.gradle.kts", "gradle.properties", "app/build.gradle.kts", "app/src/main/AndroidManifest.xml", "app/src/main/kotlin/com/rickapp/app/MainActivity.kt", "app/src/test/kotlin/com/rickapp/app/GreetingTest.kt"]) assert.ok(f in ANDROID_TEMPLATE, f);
  assert.match(ANDROID_TEMPLATE["app/build.gradle.kts"]!, /compose-bom:2024\.09\.02/);
  assert.match(ANDROID_TEMPLATE["settings.gradle.kts"]!, /FAIL_ON_PROJECT_REPOS/);
});

test("seedAndroidTemplate writes the starter and commits it (the first turn is a change to a working app)", () => {
  const d = gitRepo();
  try {
    seedAndroidTemplate(d);
    assert.ok(fs.existsSync(path.join(d, "app", "build.gradle.kts")));
    assert.strictEqual(execFileSync("git", ["log", "--format=%s", "-1"], { cwd: d, encoding: "utf8" }).trim(), "Android starter app");
    assert.strictEqual(execFileSync("git", ["status", "--porcelain"], { cwd: d, encoding: "utf8" }).trim(), "");
    assert.strictEqual(detectProjectKind(d), "android");
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("the starter includes foundation and the core icons (a model's first compile failure was KeyboardOptions) and the rules name them", () => {
  assert.match(ANDROID_TEMPLATE["app/build.gradle.kts"]!, /compose\.foundation:foundation/);
  assert.match(ANDROID_TEMPLATE["app/build.gradle.kts"]!, /material-icons-core/);
  assert.match(STANDING_ANDROID_DIRECTIVE, /androidx\.compose\.foundation\.text\.KeyboardOptions \(NOT ui\.text\.input\)/);
  assert.equal(repairCap("android"), 4);
  assert.equal(repairCap("web"), 2);
  assert.equal(repairCap(undefined), 2);
});

test("the android task text uses the android rules and none of the web-app rules", () => {
  const t = buildTaskText("build a tip app", false, "android");
  assert.match(t, /ANDROID app/);
  assert.match(t, /Also available, but ONLY by adding exactly the lines/);
  assert.doesNotMatch(t, /index\.html|acceptance\.json|node --test/);
  assert.ok(t.includes(STANDING_ANDROID_DIRECTIVE));
});

test("digestGradleOutput keeps compiler errors and failing tests and drops the noise", () => {
  const out = ["> Task :app:preBuild UP-TO-DATE", "> Task :app:compileDebugKotlin FAILED", "e: file:///tmp/x/p/app/src/main/kotlin/com/rickapp/app/Logic.kt:3:5 Unresolved reference: foo", "> Task :app:other", "FAILURE: Build failed with an exception.", "* What went wrong:", "Execution failed for task ':app:compileDebugKotlin'.", "> Compilation error. See log for more details"].join("\n");
  const d = digestGradleOutput(out);
  assert.match(d, /e: app\/src\/main\/kotlin\/com\/rickapp\/app\/Logic\.kt:3:5 Unresolved reference: foo/);
  assert.match(d, /What went wrong/);
  assert.doesNotMatch(d, /preBuild/);
  assert.match(digestGradleOutput("Could not resolve com.x:y:1.0\nmore"), /Could not resolve/);
  assert.strictEqual(digestGradleOutput("plain output tail"), "plain output tail");
});

test("describeApk is honest: no APK when the build failed, a size note when it is too big to attach", () => {
  assert.match(describeApk({ ok: false }), /does not build yet/);
  assert.match(describeApk({ ok: true, apkBytes: 23_300_000 }), /23\.3 MB\) is attached/);
  assert.match(describeApk({ ok: true, apkBytes: 30_000_000 }), /too big to attach/);
  assert.strictEqual(describeApk(undefined), "");
  assert.match(describeApk({ ok: true, apkBytes: 10_000_000, screenshotPath: "/tmp/x.png" }), /main screen drawn without a phone/);
  assert.match(describeApk({ ok: true, apkBytes: 10_000_000, screenshotPath: null }), /could not draw a picture/);
});

test("buildAndroidProject reports a clear reason when the tools are missing, and never throws", async () => {
  const r = await buildAndroidProject(tmp(), { tool: null });
  assert.strictEqual(r.ran, false);
  assert.match(r.reason ?? "", /not found/);
  assert.strictEqual(findAndroidToolchain({ RICK_ANDROID_BUILD_DIR: "/nonexistent" } as unknown as NodeJS.ProcessEnv, "/nonexistent"), null);
});

test("the planner's Android note lists exactly the libraries the starter and the build rules list", async () => {
  const seen: string[] = [];
  const { planBuild } = await import("../rick-job-builder/pipeline");
  await planBuild("Android app", (async (sys: string) => { seen.push(sys); return "{}"; }) as never, { android: true });
  for (const lib of ANDROID_TEMPLATE_LIBRARIES) assert.ok(seen[0]!.includes(lib), lib);
  assert.match(seen[0]!, /foundation/);
  for (const l of ANDROID_OPTIONAL_LIBRARIES) assert.ok(seen[0]!.includes(l.name), l.name);
});

test("the build rules give the exact dependency line of every optional library, and the starter ships the ksp plugin and compressed dex", () => {
  for (const l of ANDROID_OPTIONAL_LIBRARIES) for (const line of l.lines) assert.ok(STANDING_ANDROID_DIRECTIVE.includes(line), line);
  assert.match(ANDROID_TEMPLATE["build.gradle.kts"]!, /com\.google\.devtools\.ksp.*1\.9\.25-1\.0\.20/);
  assert.match(ANDROID_TEMPLATE["app/build.gradle.kts"]!, /useLegacyPackaging = true/);
});

test("the pipeline seeds the starter, plans as android and builds as android for an Android request; an iPhone request is left alone", async () => {
  const d = gitRepo();
  const d2 = gitRepo();
  try {
    const kinds: Array<string | undefined> = [];
    const system: string[] = [];
    const ask: Ask = async (sys) => { system.push(sys); return sys.includes("planner") ? JSON.stringify({ kind: "web", summary: "s", requirements: ["r"], steps: [{ title: "t", instruction: "do it" }] }) : '{"defects":[]}'; };
    const build = async (o: { kind?: string }) => { kinds.push(o.kind); return { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [], addedLines: 0, tail: "", commitSha: null, testCmd: "gradle", testsPassed: true, testTail: null, repairTurns: 0 }; };
    const r = await runPipeline({ repoPath: d, jobsRepoRoot: path.dirname(d), instruction: "Build an Android app for habits" }, { ask, build: build as never, checkAcceptance: () => ({ status: "none", reason: "x" }), androidAvailable: () => true });
    assert.ok(fs.existsSync(path.join(d, "app", "build.gradle.kts")));
    assert.deepStrictEqual(kinds, ["android"]);
    assert.strictEqual(r.pipeline.kind, "android");
    assert.match(system[0]!, /ANDROID app/);
    // a planner that says "web" is overruled by an explicit Android request; and without the tools nothing is seeded
    kinds.length = 0;
    await runPipeline({ repoPath: d2, jobsRepoRoot: path.dirname(d2), instruction: "Build an Android app for habits" }, { ask, build: build as never, checkAcceptance: () => ({ status: "none", reason: "x" }), androidAvailable: () => false });
    assert.ok(!fs.existsSync(path.join(d2, "app", "build.gradle.kts")));
    assert.notStrictEqual(kinds[0], "android");
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
    fs.rmSync(d2, { recursive: true, force: true });
  }
});

test("a follow-up on an existing Android project stays android and is not re-planned", async () => {
  const d = gitRepo();
  try {
    seedAndroidTemplate(d);
    const kinds: Array<string | undefined> = [];
    const systems: string[] = [];
    const ask: Ask = async (sys) => { systems.push(sys.includes("planner") ? "plan" : "review"); return '{"defects":[]}'; };
    const build = async (o: { kind?: string }) => { kinds.push(o.kind); return { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [], addedLines: 0, tail: "", commitSha: null, testCmd: "gradle", testsPassed: true, testTail: null, repairTurns: 0 }; };
    await runPipeline({ repoPath: d, jobsRepoRoot: path.dirname(d), instruction: "add a dark mode switch" }, { ask, build: build as never, checkAcceptance: () => ({ status: "none", reason: "x" }), androidAvailable: () => true });
    assert.deepStrictEqual(kinds, ["android"]);
    assert.ok(!systems.includes("plan"));
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("REAL build: the starter compiles offline in the box, its test passes, and a debug APK comes out (skipped when the tools are not here)", async (ctx) => {
  if (!androidBuildAvailable()) return ctx.skip("Android build tools or bubblewrap not available");
  const d = gitRepo();
  try {
    seedAndroidTemplate(d);
    const ok = await buildAndroidProject(d);
    assert.strictEqual(ok.ok, true, ok.tail);
    assert.strictEqual(ok.testsPassed, true);
    assert.ok(ok.apkPath && fs.existsSync(ok.apkPath) && ok.apkBytes > 1_000_000);
    fs.rmSync(ok.apkPath!, { force: true });
    // the app's main screen was drawn on the JVM: a real PNG (not blank-sized junk)
    assert.ok(ok.screenshotPath && fs.existsSync(ok.screenshotPath), "a picture of AppPreview() comes back");
    const png = fs.readFileSync(ok.screenshotPath!);
    assert.strictEqual(png.subarray(1, 4).toString("latin1"), "PNG");
    assert.ok(png.length > 1000);
    fs.rmSync(ok.screenshotPath!, { force: true });
    // the build never touches the job's own repo
    assert.strictEqual(execFileSync("git", ["status", "--porcelain"], { cwd: d, encoding: "utf8" }).trim(), "");
    // a compile error comes back as a readable error, not an APK
    fs.writeFileSync(path.join(d, "app/src/main/kotlin/com/rickapp/app/Broken.kt"), "package com.rickapp.app\nfun broken(): Int = unknownThing()\n");
    const bad = await buildAndroidProject(d);
    assert.strictEqual(bad.ok, false);
    assert.strictEqual(bad.apkPath, null);
    assert.match(bad.tail, /Unresolved reference/);
    assert.match(bad.tail, /Broken\.kt/);
    // a failing unit test is reported as failing tests
    fs.rmSync(path.join(d, "app/src/main/kotlin/com/rickapp/app/Broken.kt"));
    fs.writeFileSync(path.join(d, "app/src/test/kotlin/com/rickapp/app/GreetingTest.kt"), "package com.rickapp.app\nimport org.junit.Assert.assertEquals\nimport org.junit.Test\nclass GreetingTest { @Test fun t() { assertEquals(\"Bye\", greeting()) } }\n");
    const failing = await buildAndroidProject(d);
    assert.strictEqual(failing.ok, false);
    assert.strictEqual(failing.testsPassed, false);
    // a build file that reaches for a library that is not in the cache fails offline with a clear reason
    fs.writeFileSync(path.join(d, "app/src/test/kotlin/com/rickapp/app/GreetingTest.kt"), ANDROID_TEMPLATE["app/src/test/kotlin/com/rickapp/app/GreetingTest.kt"]!);
    fs.appendFileSync(path.join(d, "app/build.gradle.kts"), '\ndependencies { implementation("com.squareup.retrofit2:retrofit:2.11.0") }\n');
    const nolib = await buildAndroidProject(d);
    assert.strictEqual(nolib.ok, false);
    assert.match(nolib.tail, /Could not resolve|No cached version|Could not find/);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("REAL build: a screen that cannot be drawn on the JVM costs only the picture, never the build (skipped when the tools are not here)", async (ctx) => {
  if (!androidBuildAvailable()) return ctx.skip("Android build tools or bubblewrap not available");
  const d = gitRepo();
  try {
    seedAndroidTemplate(d);
    fs.writeFileSync(path.join(d, "app/src/main/kotlin/com/rickapp/app/AppScreen.kt"), `package com.rickapp.app
import androidx.compose.runtime.Composable
@Composable
fun AppScreen() { }
@Composable
fun AppPreview() { throw IllegalStateException("needs a real device") }
fun greeting(): String = "Hello"
`);
    const r = await buildAndroidProject(d);
    assert.strictEqual(r.ok, true, r.tail);
    assert.strictEqual(r.testsPassed, true);
    assert.strictEqual(r.screenshotPath, null);
    if (r.apkPath) fs.rmSync(r.apkPath, { force: true });
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("REAL build: a real screen that needs a database/ViewModel is still pictured, because AppPreview() draws it from sample data (skipped when the tools are not here)", async (ctx) => {
  if (!androidBuildAvailable()) return ctx.skip("Android build tools or bubblewrap not available");
  const d = gitRepo();
  try {
    seedAndroidTemplate(d);
    fs.writeFileSync(path.join(d, "app/src/main/kotlin/com/rickapp/app/AppScreen.kt"), `package com.rickapp.app
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalContext

data class Habit(val name: String, val streak: Int)

/** The real screen: needs a real Context (stands in for a database). Cannot be drawn on the JVM. */
@Composable
fun AppScreen() {
    val app = LocalContext.current.applicationContext as android.app.Application
    HabitListContent(listOf(Habit(app.packageName, 1)))
}

@Composable
fun AppPreview() {
    HabitListContent(listOf(Habit("Drink water", 12), Habit("Read 20 pages", 5), Habit("Walk 30 minutes", 0)))
}

@Composable
fun HabitListContent(habits: List<Habit>) {
    AppScaffold(title = "Habits", onAdd = {}) { pad ->
        Column(Modifier.padding(pad).padding(16.dp)) {
            SectionTitle("Today")
            habits.forEach { h -> AppCard { Text(h.name + " - " + h.streak + " day streak") } }
            if (habits.isEmpty()) EmptyState(Icons.Filled.Check, "No habits", "Add one")
        }
    }
}
fun greeting(): String = "Hello"
`);
    const r = await buildAndroidProject(d);
    assert.strictEqual(r.ok, true, r.tail);
    assert.ok(r.screenshotPath && fs.existsSync(r.screenshotPath), "the sample-data preview is drawn even though the real screen is not drawable");
    assert.ok(fs.readFileSync(r.screenshotPath!).length > 5000);
    fs.copyFileSync(r.screenshotPath!, path.join(os.tmpdir(), "rick-design-check-preview.png"));
    fs.rmSync(r.screenshotPath!, { force: true });
    if (r.apkPath) fs.rmSync(r.apkPath, { force: true });
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("the starter's picture test is excluded from the normal run and the rules name AppScreen()", () => {
  assert.match(ANDROID_TEMPLATE["app/build.gradle.kts"]!, /hasProperty\("shots"\)/);
  assert.match(ANDROID_TEMPLATE["app/build.gradle.kts"]!, /id\("app\.cash\.paparazzi"\)/);
  assert.match(ANDROID_TEMPLATE["build.gradle.kts"]!, /app\.cash\.paparazzi.*1\.3\.4/);
  assert.match(STANDING_ANDROID_DIRECTIVE, /`AppPreview\(\)` is a parameterless composable/);
  assert.match(STANDING_ANDROID_DIRECTIVE, /AppTheme\.kt/);
  assert.match(STANDING_ANDROID_DIRECTIVE, /EmptyState/);
  assert.match(STANDING_ANDROID_DIRECTIVE, /stateless function/);
  assert.match(ANDROID_SHOT_CMD, /-Pshots/);
});

test("REAL build: every optional library resolves offline and compiles, including Room through ksp, and the APK stays small (skipped when the tools are not here)", async (ctx) => {
  if (!androidBuildAvailable()) return ctx.skip("Android build tools or bubblewrap not available");
  const d = gitRepo();
  try {
    seedAndroidTemplate(d);
    // exactly what the build rules tell the model to do: add each library's plugin and lines
    addOptionalLibraries(d);
    const kt = path.join(d, "app/src/main/kotlin/com/rickapp/app");
    fs.writeFileSync(path.join(kt, "Libs.kt"), `package com.rickapp.app
import android.content.Context
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import coil.compose.AsyncImage
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

@Entity data class Item(@PrimaryKey(autoGenerate = true) val id: Long = 0, val title: String)
@Dao interface ItemDao { @Query("SELECT * FROM Item") suspend fun all(): List<Item>; @Insert suspend fun add(i: Item) }
@Database(entities = [Item::class], version = 1, exportSchema = false) abstract class AppDb : RoomDatabase() { abstract fun items(): ItemDao }

val Context.store by preferencesDataStore("settings")
val COUNT = intPreferencesKey("count")

class CounterModel : ViewModel() { val n: StateFlow<Int> = MutableStateFlow(0) }

@Composable fun Everything() {
    val nav = rememberNavController()
    val m: CounterModel = viewModel()
    val n by m.n.collectAsStateWithLifecycle()
    NavHost(nav, startDestination = "a") {
        composable("a") { Column { Text("n=$n"); AsyncImage(model = "https://example.com/x.png", contentDescription = null) } }
    }
}
`);
    fs.writeFileSync(path.join(d, "app/src/test/kotlin/com/rickapp/app/CoroutineTest.kt"), `package com.rickapp.app
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test
class CoroutineTest { @Test fun t() = runTest { assertEquals(2, 1 + 1) } }
`);
    const r = await buildAndroidProject(d);
    assert.strictEqual(r.ok, true, r.tail);
    assert.strictEqual(r.testsPassed, true);
    assert.ok(r.apkBytes < 25_000_000, `the APK must fit a chat attachment, got ${r.apkBytes}`);
    if (r.apkPath) fs.rmSync(r.apkPath, { force: true });
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("the build box hides files outside what it was given (with a positive control; skipped when the tools are not here)", async (ctx) => {
  if (!androidBuildAvailable()) return ctx.skip("Android build tools or bubblewrap not available");
  const d = gitRepo();
  const secretDir = fs.mkdtempSync(path.join(os.tmpdir(), "andr-secret-"));
  try {
    seedAndroidTemplate(d);
    const secret = path.join(secretDir, "secret.txt");
    fs.writeFileSync(secret, "TOPSECRET");
    const gate = (p: string) => `\ngradle.taskGraph.whenReady { if (File("${p}").exists()) throw GradleException("VISIBLE_TO_BUILD_SCRIPT") }\n`;
    // control: a file that IS inside the box makes the script throw, so the check can fail
    fs.appendFileSync(path.join(d, "app/build.gradle.kts"), gate("/usr/bin/env"));
    const seen = await buildAndroidProject(d);
    assert.strictEqual(seen.ok, false);
    assert.match(seen.tail, /VISIBLE_TO_BUILD_SCRIPT/);
    // the real check: the same script about a file that exists on the host but was never handed to the box must NOT throw
    fs.writeFileSync(path.join(d, "app/build.gradle.kts"), ANDROID_TEMPLATE["app/build.gradle.kts"]! + gate(secret));
    const hidden = await buildAndroidProject(d);
    assert.strictEqual(hidden.ok, true, hidden.tail);
    if (hidden.apkPath) fs.rmSync(hidden.apkPath, { force: true });
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
    fs.rmSync(secretDir, { recursive: true, force: true });
  }
});

test("the Gradle box has no network: it is built with unshareNet, and that box cannot reach a listener on this machine while the same probe outside the box can (skipped when bubblewrap is not here)", async (ctx) => {
  const tool = findAndroidToolchain();
  if (!tool || !androidBuildAvailable()) return ctx.skip("Android build tools or bubblewrap not available");
  const opts = androidBoxOptions(tmp(), tool);
  assert.strictEqual(opts.unshareNet, true);
  const net = await import("node:net");
  let hits = 0;
  const server = net.createServer((c) => { hits++; c.end(); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as import("node:net").AddressInfo).port;
  try {
    const probe = ["/bin/bash", "-c", `exec 3<>/dev/tcp/127.0.0.1/${port} && echo CONNECTED || echo BLOCKED`];
    const walled = await runInSandbox({ ...opts, argv: probe, timeoutMs: 20_000 });
    assert.match(walled.out, /BLOCKED/);
    assert.strictEqual(hits, 0);
    // control: the same probe run directly on this machine (no box) does reach the listener, so the probe can tell the difference
    const direct = spawnSync("/bin/bash", ["-c", `exec 3<>/dev/tcp/127.0.0.1/${port} && echo CONNECTED || echo BLOCKED`], { encoding: "utf8", timeout: 20_000 });
    assert.match(direct.stdout, /CONNECTED/);
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(hits >= 1);
    // and a build script that dials out from inside the real build box never reaches it either
    const d = gitRepo();
    try {
      seedAndroidTemplate(d);
      hits = 0;
      fs.appendFileSync(path.join(d, "app/build.gradle.kts"), `\ngradle.taskGraph.whenReady { try { java.net.Socket("127.0.0.1", ${port}).close() } catch (e: Exception) { } }\n`);
      const r = await buildAndroidProject(d);
      if (r.apkPath) fs.rmSync(r.apkPath, { force: true });
      assert.strictEqual(hits, 0);
    } finally {
      fs.rmSync(d, { recursive: true, force: true });
    }
  } finally {
    server.close();
  }
});

test("pickRecipes picks parts from the request and answers, partsNote lists what is there, and seeding writes files and manifest entries", () => {
  assert.deepStrictEqual(pickRecipes("build me a calculator").map((r) => r.name), []);
  const names = pickRecipes("habit tracker with daily reminders, a bar chart of the week, a calendar of streaks, bottom tabs and swipe to delete").map((r) => r.name);
  for (const n of ["tabs", "charts", "calendar", "reminders", "swipe"]) assert.ok(names.includes(n), n);
  const note = partsNote(pickRecipes("daily reminders and a chart"));
  assert.match(note, /READY-MADE PARTS/);
  assert.match(note, /Reminders\.scheduleDaily/);
  assert.match(note, /BarChart\(/);
  assert.strictEqual(partsNote([]), "");
  const d = gitRepo();
  try {
    seedAndroidTemplate(d, { recipes: pickRecipes("reminders and charts") });
    assert.ok(fs.existsSync(path.join(d, PARTS_DIR, "Reminders.kt")));
    assert.ok(fs.existsSync(path.join(d, PARTS_DIR, "Charts.kt")));
    assert.ok(!fs.existsSync(path.join(d, PARTS_DIR, "BottomTabs.kt")), "only the chosen parts");
    const mf = fs.readFileSync(path.join(d, "app/src/main/AndroidManifest.xml"), "utf8");
    assert.match(mf, /POST_NOTIFICATIONS/);
    assert.match(mf, /<receiver android:name="com\.rickapp\.app\.parts\.ReminderReceiver"/);
    assert.ok(mf.indexOf("<receiver") < mf.indexOf("</application>"));
    assert.ok(mf.indexOf("POST_NOTIFICATIONS") < mf.indexOf("<application"));
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("REAL build: every ready-made part compiles offline together with the starter and the app is a real APK (skipped when the tools are not here)", async (ctx) => {
  if (!androidBuildAvailable()) return ctx.skip("Android build tools or bubblewrap not available");
  const d = gitRepo();
  try {
    seedAndroidTemplate(d, { recipes: ANDROID_RECIPES });
    // a screen that really uses the parts, so the preview picture shows them
    fs.writeFileSync(path.join(d, "app/src/main/kotlin/com/rickapp/app/AppScreen.kt"), `package com.rickapp.app
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Home
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.rickapp.app.parts.*

@Composable
fun AppScreen() { AppPreview() }

@Composable
fun AppPreview() {
    AppScaffold(
        title = "Habits",
        onAdd = {},
        bottomBar = { AppBottomTabs(listOf(TabItem("Today", Icons.Filled.Home), TabItem("History", Icons.Filled.DateRange)), 0) {} },
    ) { pad ->
        Column(Modifier.padding(pad).padding(16.dp).verticalScroll(rememberScrollState()), verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp)) {
            SectionTitle("This week")
            AppCard { BarChart(listOf(3f, 5f, 2f, 6f, 4f, 7f, 5f), listOf("M", "T", "W", "T", "F", "S", "S")) }
            AppCard { ProgressRing(0.7f, "70%") }
            AppCard { MonthGrid(2026, 12, setOf(1, 2, 3, 5, 8, 9, 10, 11, 15)) }
            SearchField("", {})
            SettingSwitchRow("Daily reminder", "Every day at 8:00", true) {}
            LineChart(listOf(1f, 3f, 2f, 5f, 4f))
        }
    }
}
fun greeting(): String = "Hello"
`);
    const r = await buildAndroidProject(d);
    assert.strictEqual(r.ok, true, r.tail);
    assert.strictEqual(r.testsPassed, true);
    assert.ok(r.screenshotPath && fs.existsSync(r.screenshotPath), "the parts draw on the JVM");
    fs.copyFileSync(r.screenshotPath!, path.join(os.tmpdir(), "rick-parts-preview.png"));
    fs.rmSync(r.screenshotPath!, { force: true });
    if (r.apkPath) fs.rmSync(r.apkPath, { force: true });
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("the pipeline puts into a new Android project the parts the PERSON asked for, not the ones Rick's questions mention, and not the ones they turned down", async () => {
  const questions = ["I would include habits, daily reminders, a weekly bar chart and bottom tabs. Anything to add or remove?", "Bottom tabs, or one main list with an add button?"];
  const run = async (answer: string) => {
    const d = gitRepo();
    try {
      const seen: string[] = [];
      const ask: Ask = async (sys) => (sys.includes("planner") ? JSON.stringify({ kind: "android", summary: "s", requirements: ["r"], steps: [{ title: "t", instruction: "do it" }] }) : '{"defects":[]}');
      const build = async (o: { instruction: string }) => { seen.push(o.instruction); return { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [], addedLines: 0, tail: "", commitSha: null, testCmd: "gradle", testsPassed: true, testTail: null, repairTurns: 0 }; };
      const instruction = combineRequestAndAnswers("Build an Android habit tracker", questions, answer);
      await runPipeline({ repoPath: d, jobsRepoRoot: path.dirname(d), instruction }, { ask, build: build as never, checkAcceptance: () => ({ status: "none", reason: "x" }), androidAvailable: () => true });
      const files = fs.existsSync(path.join(d, PARTS_DIR)) ? fs.readdirSync(path.join(d, PARTS_DIR)).sort() : [];
      return { files, note: seen[0]!, manifest: fs.readFileSync(path.join(d, "app/src/main/AndroidManifest.xml"), "utf8") };
    } finally {
      fs.rmSync(d, { recursive: true, force: true });
    }
  };
  const declined = await run("1 one main list with an add button, no chart, no reminders, keep it simple");
  assert.deepStrictEqual(declined.files, [], "nothing the person did not ask for");
  assert.ok(!/READY-MADE PARTS/.test(declined.note));
  assert.ok(!/POST_NOTIFICATIONS/.test(declined.manifest));
  const wanted = await run("yes to reminders every morning and a bar chart of the week, bottom tabs please");
  assert.deepStrictEqual(wanted.files, ["BottomTabs.kt", "Charts.kt", "Reminders.kt"]);
  assert.match(wanted.note, /READY-MADE PARTS/);
  assert.match(wanted.note, /AppBottomTabs\(/);
  assert.match(wanted.manifest, /ReminderReceiver/);
  assert.match(wanted.manifest, /BOOT_COMPLETED/);
});

test("pickRecipes leaves out a part the person turned down and keeps one they asked for in the same sentence", () => {
  const names = (t: string) => pickRecipes(t).map((r) => r.name);
  assert.deepStrictEqual(names("no reminders, but I want a chart"), ["charts"]);
  assert.deepStrictEqual(names("remove the calendar and skip tabs"), []);
  assert.deepStrictEqual(names("without any search. dark mode setting and share button"), ["share", "settings"]);
  assert.deepStrictEqual(names("reminders please"), ["reminders"]);
});

test("REAL lint: a clean app has no lint errors, and an app that calls a newer Android than it targets gets its error with file and line", { timeout: 600_000 }, async (t) => {
  const tool = findAndroidToolchain();
  if (!tool || !lintAvailable(tool) || !bwrapAvailable()) return t.skip("no Android toolchain, Lint libraries or sandbox on this machine");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "lint-real-"));
  try {
    seedAndroidTemplate(d, { commit: false });
    const clean = await buildAndroidProject(d, { screenshot: false });
    assert.ok(clean.ok);
    assert.strictEqual(clean.lint?.status, "clean");
    const f = path.join(d, "app/src/main/kotlin/com/rickapp/app/MainActivity.kt");
    fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("override fun onCreate(savedInstanceState: Bundle?) {\n", 'override fun onCreate(savedInstanceState: Bundle?) {\n        packageManager.getPackageInfo("x", android.content.pm.PackageManager.PackageInfoFlags.of(0))\n'));
    const bad = await buildAndroidProject(d, { screenshot: false });
    assert.ok(bad.ok, "it still compiles");
    assert.strictEqual(bad.lint?.status, "errors");
    assert.ok(bad.lint!.errors.some((e) => e.id === "NewApi" && e.file === "app/src/main/kotlin/com/rickapp/app/MainActivity.kt" && e.line > 0));
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});
