/**
 * The Android harness (lib/android-harness.js): toolchain detection, app id, project detection, Gradle output digest, the texts
 * for the model, and the handler wiring (APK attached as a chat file; phone screenshot named look-android-N.png so the vision
 * review sees it). A REAL build + phone run only when ANDROID_HARNESS_REAL=1 (about a minute, needs the toolchain).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BUILD_ANDROID_TOOL, RUN_ANDROID_TOOL, appIdOf, buildAndDescribe, buildAndroid, describeBuild, describeRun, digestGradleOutput, findAndroidToolchain, isAndroidProject, runAndDescribe } from "../lib/android-harness.js";

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

test("findAndroidToolchain: null when the folders are missing; found when the four pieces exist", () => {
  assert.equal(findAndroidToolchain({ RICK_ANDROID_BUILD_DIR: "/nope" }, "/nope"), null);
  const home = tmp("tc-");
  for (const d of ["rick-android-build/jdk-17.0.1/bin", "rick-android-build/gradle-dist/gradle-8.7/bin", "android-sdk/platforms", ".gradle"]) fs.mkdirSync(path.join(home, d), { recursive: true });
  fs.writeFileSync(path.join(home, "rick-android-build/jdk-17.0.1/bin/java"), "");
  fs.writeFileSync(path.join(home, "rick-android-build/gradle-dist/gradle-8.7/bin/gradle"), "");
  const t = findAndroidToolchain({}, home);
  assert.ok(t); assert.match(t.javaHome, /jdk-17\.0\.1$/); assert.match(t.gradleHome, /gradle-8\.7$/);
});

test("appIdOf, isAndroidProject, digestGradleOutput", () => {
  const p = tmp("proj-");
  assert.equal(isAndroidProject(p), false);
  fs.mkdirSync(path.join(p, "app"));
  fs.writeFileSync(path.join(p, "settings.gradle.kts"), "");
  fs.writeFileSync(path.join(p, "app", "build.gradle.kts"), 'android {\n  defaultConfig {\n    applicationId = "com.example.demo"\n  }\n}\n');
  assert.equal(isAndroidProject(p), true);
  assert.equal(appIdOf(p), "com.example.demo");
  fs.writeFileSync(path.join(p, "app", "build.gradle.kts"), 'android {\n  defaultConfig {\n    applicationId = "com.example.demo"\n  }\n  buildTypes {\n    debug {\n      applicationIdSuffix = ".debug"\n    }\n    release {\n      isMinifyEnabled = false\n    }\n  }\n}\n');
  assert.equal(appIdOf(p), "com.example.demo.debug", "the debug build installs under the suffixed id");
  const d = digestGradleOutput("> Task :app:compileDebugKotlin FAILED\ne: file:///x/Main.kt:12:5 Unresolved reference: Foo\nnoise\n* What went wrong:\nExecution failed for task ':app:compileDebugKotlin'.\n> Compilation error. See log for more details\nBUILD FAILED in 20s\n");
  assert.match(d, /Unresolved reference: Foo/); assert.match(d, /What went wrong/); assert.doesNotMatch(d, /noise/);
});

test("the texts: build failed shows the digest and the offline note; built says to run it; phone crash shows the log and the fix path", () => {
  assert.match(describeBuild({ status: "could_not_run", reason: "no toolchain" }), /COULD NOT RUN: no toolchain/);
  assert.match(describeBuild({ status: "failed", seconds: 9, digest: "e: bad" }), /BUILD FAILED \(9s\)[\s\S]*e: bad[\s\S]*offline/);
  assert.match(describeBuild({ status: "built", seconds: 50, apkBytes: 6_300_000, apkPath: "/x/a.apk", appId: "com.a" }, { apkToken: "[[file:cf_x|a.apk]]" }), /BUILD OK \(50s\): debug APK 6\.3 MB.*app id com\.a.*Attached.*run_android/);
  const crash = describeRun({ status: "crashed", appId: "com.a", android: "14", serial: "emulator-5554", installOk: true, launched: true, stillRunning: false, logTail: "FATAL EXCEPTION: main\njava.lang.NullPointerException", seconds: 30 }, { screenshotToken: "[[file:cf_y|look-android-1.png]]" });
  assert.match(crash, /PHONE RUN CRASHED: com\.a on Android 14/); assert.match(crash, /Screenshot of the phone: \[\[file:cf_y\|look-android-1\.png\]\]/); assert.match(crash, /NullPointerException/); assert.match(crash, /build_android again, then run_android again/);
  assert.match(describeRun({ status: "could_not_run", reason: "did not boot", bootedNow: true, bootSeconds: 240 }), /COULD NOT HAPPEN: did not boot \(tried to boot the virtual phone for 240s\)/);
  assert.equal(BUILD_ANDROID_TOOL.function.name, "build_android"); assert.equal(RUN_ANDROID_TOOL.function.name, "run_android");
});

test("handlers: a non-project folder is refused without touching the chat; run without an APK says to build first", async () => {
  const saved = [];
  const save = (o) => { saved.push(o); return { id: "cf_0", name: o.name }; };
  assert.match(await buildAndDescribe({ folder: tmp("np-") }, { tenantBindKey: "t", saveChatFile: save }), /not an Android project/);
  assert.match(await runAndDescribe({ folder: tmp("np2-") }, { tenantBindKey: "t", saveChatFile: save }), /no APK|not reachable|Windows temp/);
  assert.equal(saved.length, 0);
});

test("REAL: build the sample project and run it on the virtual phone", { skip: process.env.ANDROID_HARNESS_REAL !== "1" && "set ANDROID_HARNESS_REAL=1 (takes minutes)" }, async () => {
  const sample = process.env.ANDROID_SAMPLE;
  assert.ok(sample && isAndroidProject(sample), "ANDROID_SAMPLE must point at an Android project");
  const b = await buildAndroid({ folder: sample });
  assert.equal(b.status, "built", b.digest || b.reason);
  assert.ok(b.apkBytes > 100_000);
  const saved = [];
  const text = await runAndDescribe({ folder: sample }, { tenantBindKey: "t", saveChatFile: (o) => { saved.push(o); return { id: "cf_0123456789abcdef01234567", name: o.name }; } });
  console.log(text);
  assert.match(text, /PHONE RUN (OK|CRASHED)|COULD NOT HAPPEN/);
});
