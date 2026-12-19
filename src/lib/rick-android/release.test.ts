import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { findAndroidToolchain } from "./android";
import { appIdOf, buildRelease, keysDir, manifestPermissions, nextVersion, patchVersion, releaseNote, renderChecklist, wantsRelease } from "./release";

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
    return { apk: f, tail: "" };
  };
  const a = await buildRelease(repo, { hermesHome: home, tool, buildUnsigned: mkApk });
  assert.equal(a.ok, true, a.detail);
  assert.equal(a.versionCode, 1);
  assert.equal(a.keyCreated, true);
  assert.ok(fs.existsSync(a.apkPath!) && fs.existsSync(a.checklistPath!));
  const keyBytes = fs.readFileSync(path.join(keysDir(home), "com.test.app.jks"));
  const b = await buildRelease(repo, { hermesHome: home, tool, buildUnsigned: mkApk });
  assert.equal(b.versionCode, 2);
  assert.equal(b.keyCreated, false);
  assert.deepEqual(fs.readFileSync(path.join(keysDir(home), "com.test.app.jks")), keyBytes, "the key is never replaced");
  assert.equal(fs.readFileSync(path.join(repo, "app", "build.gradle.kts"), "utf8"), gradle, "the job's own project is not changed");
  assert.ok(!fs.readFileSync(a.checklistPath!, "utf8").includes(fs.readFileSync(path.join(keysDir(home), "com.test.app.pass"), "utf8")), "the password is never in the checklist");
  for (const f of [a.apkPath, a.checklistPath, b.apkPath, b.checklistPath]) fs.rmSync(f!, { force: true });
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
