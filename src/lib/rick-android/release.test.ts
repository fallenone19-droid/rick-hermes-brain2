import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { bwrapAvailable } from "../rick-local-worker/sandbox";
import { findAndroidToolchain, seedAndroidTemplate } from "./android";
import { spawnSync } from "node:child_process";
import { appIdOf, appNameOf, displayAppName, signerSha256, verifyOutputSaysSigned, buildRelease, patchAppId, releaseAppId, STARTER_APP_ID, PLAY_MIN_TARGET_SDK, keysDir, manifestPermissions, nextVersion, patchVersion, releaseNote, releaseWanted, renderChecklist, wantsRelease } from "./release";

test("only the person's words that ask for a store-ready app start a release", () => {
  for (const t of ["make a release build", "I want a signed apk", "get it ready for the play store", "publish the app", "release version please", "upload it to google play"]) assert.equal(wantsRelease(t), true, t);
  for (const t of ["build me a habit tracker", "a release notes page", "release the confetti when a habit is done", "the press release generator"]) assert.equal(wantsRelease(t), false, t);
});

test("versions go up by one and the gradle file is patched in place", () => {
  assert.deepEqual(nextVersion(null), { versionCode: 1, versionName: "1.0.1" });
  assert.deepEqual(nextVersion({ lastVersionCode: 6 }), { versionCode: 7, versionName: "1.0.7" });
  const g = 'defaultConfig {\n  versionCode = 1\n  versionName = "1"\n}';
  assert.equal(patchVersion(g, { versionCode: 3, versionName: "1.0.3" }), 'defaultConfig {\n  versionCode = 3\n  versionName = "1.0.3"\n}');
  assert.equal(patchVersion("android {}", { versionCode: 3, versionName: "x" }), null);
});

test("permissions come from the manifest and the checklist names them, the key and what is still Michael's", () => {
  const perms = manifestPermissions('<manifest><uses-permission android:name="android.permission.INTERNET" /><uses-permission android:name="android.permission.POST_NOTIFICATIONS"/></manifest>');
  assert.deepEqual(perms, ["INTERNET", "POST_NOTIFICATIONS"]);
  const md = renderChecklist({ appName: "Habits", pkg: "com.x", versionName: "1.0.2", versionCode: 2, minSdk: "31", targetSdk: "34", permissions: perms, hasAab: true, certSha256: "ab12", keystore: "/k/x.jks", keyCreated: true });
  assert.match(md, /Nothing was uploaded/);
  assert.match(md, /Back it up/);
  assert.match(md, /privacy policy URL \(\*\*needed\*\*/);
  assert.match(md, /`INTERNET`: the app uses the network/);
  assert.match(md, /ab12/);
  assert.match(releaseNote({ ok: false, apkPath: null, checklistPath: null, versionName: "", versionCode: 0, detail: "x", keyCreated: false }), /not made/);
});

test("with a stand-in builder: the key is made once and reused, versions count up, the APK is signed and verified, nothing in the project changes", async (t) => {
  const tool = findAndroidToolchain();
  if (!tool) return t.skip("no Android toolchain on this machine");
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "rel-"));
  fs.mkdirSync(path.join(repo, "app", "src", "main", "res", "values"), { recursive: true });
  const gradle = 'android { defaultConfig { applicationId = "com.test.app"\n versionCode = 1\n versionName = "1"\n minSdk = 31\n targetSdk = 34 } }';
  fs.writeFileSync(path.join(repo, "app", "build.gradle.kts"), gradle);
  fs.writeFileSync(path.join(repo, "app", "src", "main", "res", "values", "strings.xml"), '<resources><string name="app_name">Test App</string></resources>');
  assert.equal(appIdOf(repo), "com.test.app");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "relh-"));
  // a tiny real, unsigned APK made with the SDK's own aapt2 (a bare zip is not an APK to zipalign and apksigner)
  const bt = path.join(tool.sdk, "build-tools");
  const aapt2 = path.join(bt, fs.readdirSync(bt).sort().pop()!, "aapt2");
  const androidJar = path.join(tool.sdk, "platforms", fs.readdirSync(path.join(tool.sdk, "platforms")).sort().pop()!, "android.jar");
  const mkApk = async (proj: string) => {
    const f = path.join(proj, "unsigned.apk");
    const m = path.join(proj, "AndroidManifest.xml");
    fs.writeFileSync(m, '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.test.app"><uses-sdk android:minSdkVersion="31"/><application/></manifest>');
    const r = require("node:child_process").spawnSync(aapt2, ["link", "--manifest", m, "-I", androidJar, "-o", f], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.match(fs.readFileSync(path.join(proj, "app", "build.gradle.kts"), "utf8"), /versionCode = [12]\b/, "the copy gets the new version");
    // a bundle is a zip: make a real one with the JDK's own jar tool
    const aab = path.join(proj, "app-release.aab");
    fs.writeFileSync(path.join(proj, "BundleConfig.pb"), "x");
    assert.equal(spawnSync(path.join(tool.javaHome, "bin", "jar"), ["cf", aab, "-C", proj, "BundleConfig.pb"], { encoding: "utf8" }).status, 0);
    return { apk: f, aab, tail: "" };
  };
  const a = await buildRelease(repo, { hermesHome: home, tool, buildUnsigned: mkApk });
  assert.equal(a.ok, true, a.detail);
  assert.equal(a.versionCode, 1);
  assert.equal(a.keyCreated, true);
  assert.ok(fs.existsSync(a.apkPath!) && fs.existsSync(a.checklistPath!));
  // the file that comes out is really signed (an unsigned APK would fail this), with the same certificate every release
  const signerEnv = { ...process.env, JAVA_HOME: tool.javaHome, PATH: `${tool.javaHome}/bin:${process.env.PATH}` };
  const certOf = (apk: string) => { const v = spawnSync(path.join(bt, fs.readdirSync(bt).sort().pop()!, "apksigner"), ["verify", "--print-certs", apk], { encoding: "utf8", env: signerEnv }); assert.equal(v.status, 0, v.stderr); return /SHA-256 digest: ([0-9a-f]+)/.exec(v.stdout)![1]; };
  const certA = certOf(a.apkPath!);
  assert.ok(a.aabPath && fs.existsSync(a.aabPath), "an App Bundle comes with it");
  const jv = spawnSync(path.join(tool.javaHome, "bin", "jarsigner"), ["-verify", "-verbose", "-certs", a.aabPath!], { encoding: "utf8" });
  assert.ok(verifyOutputSaysSigned(jv.stdout), "the bundle is really signed (not just exit 0)");
  assert.equal(signerSha256(spawnSync(path.join(tool.javaHome, "bin", "keytool"), ["-printcert", "-jarfile", a.aabPath!], { encoding: "utf8" }).stdout), certA, "the bundle is signed by the same certificate as the APK");
  const keyBytes = fs.readFileSync(path.join(keysDir(home), "com.test.app.jks"));
  const b = await buildRelease(repo, { hermesHome: home, tool, buildUnsigned: mkApk });
  assert.equal(b.versionCode, 2);
  assert.equal(b.keyCreated, false);
  assert.equal(certOf(b.apkPath!), certA, "the same key signs every release");
  assert.deepEqual(fs.readFileSync(path.join(keysDir(home), "com.test.app.jks")), keyBytes, "the key is never replaced");
  assert.equal(fs.readFileSync(path.join(repo, "app", "build.gradle.kts"), "utf8"), gradle, "the job's own project is not changed");
  assert.ok(!fs.readFileSync(a.checklistPath!, "utf8").includes(fs.readFileSync(path.join(keysDir(home), "com.test.app.pass"), "utf8")), "the password is never in the checklist");
  for (const f of [a.apkPath, a.aabPath, a.checklistPath, b.apkPath, b.aabPath, b.checklistPath]) fs.rmSync(f!, { force: true });
});

test("a missing keystore password file stops a release instead of making a second key", async (t) => {
  const tool = findAndroidToolchain();
  if (!tool) return t.skip("no Android toolchain on this machine");
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "rel2-"));
  fs.mkdirSync(path.join(repo, "app"), { recursive: true });
  fs.writeFileSync(path.join(repo, "app", "build.gradle.kts"), 'applicationId = "com.test.two"\nversionCode = 1\nversionName = "1"');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "relh2-"));
  fs.mkdirSync(keysDir(home), { recursive: true });
  fs.writeFileSync(path.join(keysDir(home), "com.test.two.jks"), "old");
  const r = await buildRelease(repo, { hermesHome: home, tool, buildUnsigned: async () => ({ apk: null, tail: "" }) });
  assert.equal(r.ok, false);
  assert.match(r.detail, /refusing to make a new key/);
});

test("a bundle that cannot be signed is left out and the note says so; a release is only made for a built, passing app that was asked for", async (t) => {
  const tool = findAndroidToolchain();
  if (!tool) return t.skip("no Android toolchain on this machine");
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "rel3-"));
  fs.mkdirSync(path.join(repo, "app"), { recursive: true });
  fs.writeFileSync(path.join(repo, "app", "build.gradle.kts"), 'applicationId = "com.test.three"\nversionCode = 1\nversionName = "1"');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "relh3-"));
  const bt = path.join(tool.sdk, "build-tools");
  const aapt2 = path.join(bt, fs.readdirSync(bt).sort().pop()!, "aapt2");
  const androidJar = path.join(tool.sdk, "platforms", fs.readdirSync(path.join(tool.sdk, "platforms")).sort().pop()!, "android.jar");
  const r = await buildRelease(repo, { hermesHome: home, tool, buildUnsigned: async (proj) => {
    const m = path.join(proj, "m.xml");
    fs.writeFileSync(m, '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.test.three"><uses-sdk android:minSdkVersion="31"/><application/></manifest>');
    const f = path.join(proj, "u.apk");
    assert.equal(spawnSync(aapt2, ["link", "--manifest", m, "-I", androidJar, "-o", f]).status, 0);
    const notAZip = path.join(proj, "bad.aab");
    fs.writeFileSync(notAZip, "not a zip");
    return { apk: f, aab: notAZip, tail: "" };
  } });
  assert.equal(r.ok, true, r.detail);
  assert.equal(r.aabPath, null);
  assert.doesNotMatch(releaseNote(r), /App Bundle for Play/);
  assert.match(releaseNote(r), /no App Bundle this time/);
  fs.rmSync(r.apkPath!, { force: true }); fs.rmSync(r.checklistPath!, { force: true });
  const built = { ok: true, testsPassed: true, android: { ok: true } };
  assert.equal(releaseWanted({ result: built, personsText: "make a release build" }), true);
  assert.equal(releaseWanted({ result: built, personsText: "make a habit tracker" }), false);
  assert.equal(releaseWanted({ result: { ...built, testsPassed: false }, personsText: "make a release build" }), false);
  assert.equal(releaseWanted({ result: { ...built, android: { ok: false } }, personsText: "make a release build" }), false);
  assert.equal(releaseWanted({ result: { ok: false }, personsText: "make a release build" }), false);
});

test("two apps from the starter never share an id: a release gets its own, patched in the copy, and the key and counter follow it", async (t) => {
  assert.equal(releaseAppId(STARTER_APP_ID, "android-habit-tracker"), "com.rickapp.habittracker");
  assert.equal(releaseAppId(STARTER_APP_ID, "Focus Timer!"), "com.rickapp.focustimer");
  assert.equal(releaseAppId(STARTER_APP_ID, "123"), "com.rickapp.app123");
  assert.equal(releaseAppId("com.mine.thing", "whatever"), "com.mine.thing");
  assert.equal(patchAppId('applicationId = "com.rickapp.app"\nminSdk = 31', "com.rickapp.x"), 'applicationId = "com.rickapp.x"\nminSdk = 31');
  assert.equal(patchAppId("android {}", "com.x"), null);
  const tool = findAndroidToolchain();
  if (!tool) return t.skip("no Android toolchain on this machine");
  const mk = (name: string) => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "two-")), name); fs.mkdirSync(d); seedAndroidTemplate(d, { commit: false }); return d; };
  const bt = path.join(tool.sdk, "build-tools");
  const aapt2 = path.join(bt, fs.readdirSync(bt).sort().pop()!, "aapt2");
  const androidJar = path.join(tool.sdk, "platforms", fs.readdirSync(path.join(tool.sdk, "platforms")).sort().pop()!, "android.jar");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "twoh-"));
  const seenIds: string[] = [];
  const builder = async (proj: string) => {
    seenIds.push(/applicationId\s*=\s*"([^"]+)"/.exec(fs.readFileSync(path.join(proj, "app", "build.gradle.kts"), "utf8"))![1]!);
    const m = path.join(proj, "m.xml");
    fs.writeFileSync(m, '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="x.y"><uses-sdk android:minSdkVersion="31"/><application/></manifest>');
    const f = path.join(proj, "u.apk");
    assert.equal(spawnSync(aapt2, ["link", "--manifest", m, "-I", androidJar, "-o", f]).status, 0);
    return { apk: f, tail: "" };
  };
  const a = await buildRelease(mk("android-habit-tracker"), { hermesHome: home, tool, buildUnsigned: builder });
  const b = await buildRelease(mk("android-focus-timer"), { hermesHome: home, tool, buildUnsigned: builder });
  assert.equal(a.ok && b.ok, true, `${a.detail} / ${b.detail}`);
  assert.deepEqual(seenIds, ["com.rickapp.habittracker", "com.rickapp.focustimer"]);
  assert.equal(a.versionCode, 1);
  assert.equal(b.versionCode, 1, "the second app starts at version 1, not 2");
  assert.equal(a.keyCreated && b.keyCreated, true, "each app has its own key");
  assert.deepEqual(fs.readdirSync(keysDir(home)).filter((f) => f.endsWith(".jks")).sort(), ["com.rickapp.focustimer.jks", "com.rickapp.habittracker.jks"]);
  const md = fs.readFileSync(a.checklistPath!, "utf8");
  assert.match(md, /permanent identity on Play/);
  assert.match(md, /com\.rickapp\.habittracker/);
  assert.match(md, /NOT MET/, "the starter targets 34 and Play wants 35");
  for (const f of [a.apkPath, a.checklistPath, b.apkPath, b.checklistPath]) fs.rmSync(f!, { force: true });
});

test("the app's name comes from the manifest label (the real starter sets android:label), then strings.xml", (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "name-"));
  seedAndroidTemplate(d, { commit: false });
  const manifest = fs.readFileSync(path.join(d, "app/src/main/AndroidManifest.xml"), "utf8");
  const name = appNameOf(manifest, "");
  assert.ok(name && name.length > 0, `the starter has a label: ${name}`);
  assert.equal(appNameOf('<application android:label="@string/app_name"/>', '<resources><string name="app_name">Focus Timer</string></resources>'), "Focus Timer");
  assert.equal(appNameOf('<application android:label="Plain Name"/>', ""), "Plain Name");
  assert.equal(appNameOf("<application/>", '<resources><string name="app_name">Fallback</string></resources>'), "Fallback");
  assert.equal(appNameOf("<application/>", ""), null);
  assert.equal(PLAY_MIN_TARGET_SDK >= 35, true);
});

test("an unsigned bundle does not pass for signed (jarsigner exits 0 for it), and the checks name the right things", async (t) => {
  assert.equal(verifyOutputSaysSigned("jar is unsigned.\n"), false);
  assert.equal(verifyOutputSaysSigned("jar verified.\n"), false, "verified but no signature files listed");
  assert.equal(verifyOutputSaysSigned("      m META-INF/RICK.SF\n      m META-INF/RICK.RSA\njar verified.\n"), true);
  assert.equal(signerSha256("Certificate fingerprints:\n\t SHA1: AA:BB\n\t SHA256: AB:CD:EF:01"), "abcdef01");
  assert.equal(signerSha256("no cert"), "");
  assert.equal(displayAppName("App", "android-focus-timer"), "Focus Timer");
  assert.equal(displayAppName(null, "android-habit_tracker"), "Habit Tracker");
  assert.equal(displayAppName("Habits", "android-x"), "Habits");
  const tool = findAndroidToolchain();
  if (!tool) return;
  // a jar that was never signed: jarsigner -verify exits 0, our check still says no
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "unsigned-"));
  fs.writeFileSync(path.join(d, "x.txt"), "x");
  const jar = path.join(d, "u.aab");
  assert.equal(spawnSync(path.join(tool.javaHome, "bin", "jar"), ["cf", jar, "-C", d, "x.txt"]).status, 0);
  const v = spawnSync(path.join(tool.javaHome, "bin", "jarsigner"), ["-verify", "-verbose", "-certs", jar], { encoding: "utf8" });
  assert.equal(v.status, 0, "jarsigner itself says fine");
  assert.equal(verifyOutputSaysSigned(v.stdout), false, "but it is not signed");
});

test("REAL: the release build runs in the box on the real starter and comes out as a signed APK and bundle with the app's own id", { timeout: 900_000 }, async (t) => {
  const tool = findAndroidToolchain();
  if (!tool || !bwrapAvailable()) return t.skip("no Android toolchain or sandbox on this machine");
  const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "realrel-")), "android-focus-timer");
  fs.mkdirSync(d);
  seedAndroidTemplate(d, { commit: false });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "realrelh-"));
  const r = await buildRelease(d, { hermesHome: home, tool });
  assert.equal(r.ok, true, r.detail);
  assert.ok(r.aabPath && fs.existsSync(r.aabPath), "the bundle was built and signed");
  const md = fs.readFileSync(r.checklistPath!, "utf8");
  assert.match(md, /com\.rickapp\.focustimer/);
  assert.match(md, /# Release checklist: Focus Timer/);
  const bt = path.join(tool.sdk, "build-tools");
  const v = spawnSync(path.join(bt, fs.readdirSync(bt).sort().pop()!, "apksigner"), ["verify", r.apkPath!], { encoding: "utf8", env: { ...process.env, JAVA_HOME: tool.javaHome, PATH: `${tool.javaHome}/bin:${process.env.PATH}` } });
  assert.equal(v.status, 0, v.stderr);
  for (const f of [r.apkPath, r.aabPath, r.checklistPath]) fs.rmSync(f!, { force: true });
});
