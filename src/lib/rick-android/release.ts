/**
 * The release path for apps Rick builds (Michael, 2026-12-19). A debug APK is for trying an app; a release APK is signed with a
 * key that stays the same for every update, carries a version number that goes up, and comes with the list of things the Play
 * Store asks for. Publishing to Play stays Michael's step: nothing here uploads anything.
 *
 * Keys: one keystore per app, made the first time a release is asked for (never overwritten), kept with its password in
 * <Hermes folder>/rick-release-keys/ and never in the project, the chat or the model's box. The release is built unsigned in the
 * box (no key inside it) and signed here on the host with the SDK's own zipalign and apksigner.
 */
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { androidBoxOptions, digestGradleOutput, type AndroidToolchain } from "./android";
import { runInSandbox } from "../rick-local-worker/agent";

/** The app's id, from app/build.gradle.kts (`applicationId = "..."`), or null. */
export function appIdOf(repoPath: string): string | null {
  try {
    return /applicationId\s*=\s*"([A-Za-z][\w.]*)"/.exec(fs.readFileSync(path.join(repoPath, "app", "build.gradle.kts"), "utf8"))?.[1] ?? null;
  } catch {
    return null;
  }
}

/** The id every app built from the starter starts with: fine for trying, impossible to publish (all apps would share it). */
export const STARTER_APP_ID = "com.rickapp.app";

/** Pure: the id a release uses. An app that already has its own id keeps it; one still on the starter's id gets com.rickapp.<job name> (letters and digits only, never starting with a digit). */
export function releaseAppId(appId: string, jobName: string): string {
  if (appId !== STARTER_APP_ID) return appId;
  let slug = jobName.toLowerCase().replace(/^android[-_]?/, "").replace(/[^a-z0-9]+/g, "");
  if (!slug) slug = "app";
  if (/^\d/.test(slug)) slug = `app${slug}`;
  return `com.rickapp.${slug.slice(0, 30)}`;
}

/** Pure: sets applicationId in app/build.gradle.kts. Null when there is no such line. */
export function patchAppId(gradle: string, id: string): string | null {
  return /applicationId\s*=\s*"[^"]*"/.test(gradle) ? gradle.replace(/applicationId\s*=\s*"[^"]*"/, `applicationId = "${id}"`) : null;
}

/** Google Play's minimum target API level for a new app (the Inspector checked 2026-12-20: 35). Shown in the checklist; verify it, Play raises it every year. */
export const PLAY_MIN_TARGET_SDK = 35;

/** Pure: the app's display name from the manifest's android:label (resolving @string/name against strings.xml), else strings.xml app_name, else null. */
export function appNameOf(manifest: string, strings: string): string | null {
  const str = (n: string) => new RegExp(`<string\\s+name="${n}"[^>]*>([^<]*)</string>`).exec(strings)?.[1]?.trim() || null;
  const label = /<application\b[^>]*?android:label="([^"]*)"/.exec(manifest)?.[1];
  if (label) {
    const ref = /^@string\/(\w+)$/.exec(label);
    return ref ? str(ref[1]!) : label.trim() || null;
  }
  return str("app_name");
}

export const ANDROID_RELEASE_CMD = "gradle --offline :app:assembleRelease :app:bundleRelease -x lintVitalRelease -x lintVitalAnalyzeRelease -x lintVitalReportRelease";

/** Words that ask for a store-ready app. Pure. */
export function wantsRelease(text: string): boolean {
  return /\b(release (build|version|apk|app)|signed (app|apk|build|version)|sign (it|the app)|(google )?play ?store|publish(ing)? (it|the app)|upload (it |the app )?to (the )?(google )?play|ready (to|for) (publish|release|the (play )?store))\b/i.test(text);
}

export type ReleaseKey = { keystore: string; passFile: string; created: boolean };
export type ReleaseState = { lastVersionCode: number };
export const keysDir = (hermesHome: string): string => path.join(hermesHome, "rick-release-keys");

/** Pure: the next version. Code goes up by one every release; the name shows it (1.0.<code>). */
export function nextVersion(prev: ReleaseState | null): { versionCode: number; versionName: string } {
  const versionCode = Math.max(0, Math.floor(prev?.lastVersionCode ?? 0)) + 1;
  return { versionCode, versionName: `1.0.${versionCode}` };
}

/** Pure: sets versionCode and versionName in app/build.gradle.kts. Null when the file has neither line. */
export function patchVersion(gradle: string, v: { versionCode: number; versionName: string }): string | null {
  if (!/versionCode\s*=\s*\d+/.test(gradle) || !/versionName\s*=\s*"[^"]*"/.test(gradle)) return null;
  return gradle.replace(/versionCode\s*=\s*\d+/, `versionCode = ${v.versionCode}`).replace(/versionName\s*=\s*"[^"]*"/, `versionName = "${v.versionName}"`);
}

const safeId = (pkg: string): string => pkg.replace(/[^A-Za-z0-9._-]/g, "_");

/** Makes the app's keystore if it has none. Never overwrites one. The password is random and goes only into its own file. */
export function ensureReleaseKey(hermesHome: string, pkg: string, tool: AndroidToolchain, appName: string): ReleaseKey | { error: string } {
  const dir = keysDir(hermesHome);
  const keystore = path.join(dir, `${safeId(pkg)}.jks`);
  const passFile = path.join(dir, `${safeId(pkg)}.pass`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (fs.existsSync(keystore) && fs.existsSync(passFile)) return { keystore, passFile, created: false };
  if (fs.existsSync(keystore) !== fs.existsSync(passFile)) return { error: "a keystore or its password file is missing; refusing to make a new key over the old one" };
  fs.writeFileSync(passFile, crypto.randomBytes(24).toString("base64url"), { mode: 0o600, flag: "wx" });
  const r = spawnSync(path.join(tool.javaHome, "bin", "keytool"), ["-genkeypair", "-keystore", keystore, "-alias", "rick", "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000", "-storepass:file", passFile, "-keypass:file", passFile, "-dname", `CN=${appName.replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 40) || "Rick app"}, O=Rick`], { encoding: "utf8", timeout: 60_000 });
  if (r.status !== 0 || !fs.existsSync(keystore)) {
    fs.rmSync(passFile, { force: true });
    return { error: `could not create the signing key (${(r.stderr || r.stdout || "").slice(0, 120).trim()})` };
  }
  return { keystore, passFile, created: true };
}

/** Pure: the permissions a manifest asks for. */
export function manifestPermissions(manifest: string): string[] {
  return [...manifest.matchAll(/<uses-permission[^>]*android:name="([^"]+)"/g)].map((m) => m[1]!.replace(/^android\.permission\./, ""));
}

const PERMISSION_NOTES: Record<string, string> = {
  INTERNET: "the app uses the network: say what data it sends (Data safety form)",
  POST_NOTIFICATIONS: "notifications: explain them in the store listing; Android 13+ asks the user at run time",
  RECEIVE_BOOT_COMPLETED: "restores reminders after a restart: fine, no extra form",
  SCHEDULE_EXACT_ALARM: "exact alarms are restricted on Play: only for alarm or calendar apps, else use inexact alarms",
  CAMERA: "camera: needs a privacy policy and a clear reason",
  ACCESS_FINE_LOCATION: "location: needs a privacy policy and the location declaration",
  READ_CONTACTS: "contacts: sensitive, needs a privacy policy and a declaration",
};

/** Pure: the Play Store checklist for this app, as Markdown. Nothing in it is done for you. */
export function renderChecklist(o: { appName: string; pkg: string; versionName: string; versionCode: number; minSdk: string; targetSdk: string; permissions: string[]; hasAab: boolean; certSha256: string; keystore: string; keyCreated: boolean }): string {
  const perms = o.permissions.length ? o.permissions.map((p) => `- \`${p}\`${PERMISSION_NOTES[p] ? `: ${PERMISSION_NOTES[p]}` : ""}`).join("\n") : "- none";
  const needsPolicy = o.permissions.some((p) => /INTERNET|CAMERA|LOCATION|CONTACTS|STORAGE|MICROPHONE/.test(p));
  return `# Release checklist: ${o.appName}

Version ${o.versionName} (code ${o.versionCode}), package \`${o.pkg}\`, minimum Android API ${o.minSdk}, target API ${o.targetSdk}.
**The package name \`${o.pkg}\` is the app's permanent identity on Play: it must be unique across all of Play and can never be changed after the first upload.** Rick made it from the job's name; change it before the first upload if you want a different one (ask Rick, the signing key does not depend on it after that).
Signed with the key whose SHA-256 is \`${o.certSha256 || "see apksigner verify --print-certs"}\`.

Rick built and signed this file. **Nothing was uploaded.** Publishing is your step.

## The signing key
- Kept at \`${o.keystore}\` (password in the file next to it). ${o.keyCreated ? "It was created for this app just now." : "It is the same key as the earlier releases."}
- **Back it up somewhere safe.** If it is lost you cannot update the app under the same listing.
- In Play Console, turn on Play App Signing; this key then becomes your *upload key*.

## Before you can publish
- [ ] Play Console developer account (one-time fee) with identity verification.
- [ ] A new personal account may have to run a closed test with a minimum number of testers for a minimum number of days before production access: check the current rule in Play Console.
- [ ] Target API level: ${Number(o.targetSdk) >= PLAY_MIN_TARGET_SDK ? `OK, this app targets ${o.targetSdk} (Play's minimum for new apps was ${PLAY_MIN_TARGET_SDK} when this was written; check the current number).` : `**NOT MET.** This app targets ${o.targetSdk}; Play required ${PLAY_MIN_TARGET_SDK} or higher for new apps when this was written (check the current number). Ask Rick to raise it before you upload.`}
- [ ] App content: privacy policy URL${needsPolicy ? " (**needed**: the permissions below involve user data)" : " (needed if the app handles any user data; check)"}, Data safety form, content rating questionnaire, ads declaration, target audience.
- [ ] Store listing: app name, short description (80 characters), full description, app icon 512x512, feature graphic 1024x500, at least 2 phone screenshots.
- [ ] Upload ${o.hasAab ? "the signed `.aab` (Android App Bundle: new apps on Play must use this format; the `.apk` is for installing on a phone)" : "an `.aab` (new apps on Play must use the Android App Bundle format; Rick could not make one this time, so ask again)"}.

## Permissions this app asks for
${perms}
`;
}

/** Pure: a release is made only for a request that asks for one, on an app that built and passed its own checks. */
export function releaseWanted(o: { result: { ok: boolean; testsPassed?: boolean | null; android?: { ok: boolean } }; personsText: string }): boolean {
  return o.result.ok && o.result.android?.ok === true && o.result.testsPassed !== false && wantsRelease(o.personsText);
}

export type ReleaseResult = { ok: boolean; apkPath: string | null; /** The signed Android App Bundle, the format new apps must use on Play; null when it could not be made */ aabPath?: string | null; checklistPath: string | null; versionName: string; versionCode: number; detail: string; keyCreated: boolean };

export type ReleaseDeps = { hermesHome: string; tool: AndroidToolchain; /** Runs the unsigned release build in the box, returns the unsigned APK path in the copy, or an error. */ buildUnsigned?: (proj: string) => Promise<{ apk: string | null; aab?: string | null; tail: string }> };

async function boxBuild(proj: string, tool: AndroidToolchain): Promise<{ apk: string | null; aab: string | null; tail: string }> {
  const r = await runInSandbox({ ...androidBoxOptions(proj, tool, 12 * 60_000, ANDROID_RELEASE_CMD) });
  const dir = path.join(proj, "app", "build", "outputs", "apk", "release");
  const apk = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".apk")).map((f) => path.join(dir, f))[0] ?? null : null;
  const aabFile = path.join(proj, "app", "build", "outputs", "bundle", "release", "app-release.aab");
  return { apk: r.exitCode === 0 ? apk : null, aab: r.exitCode === 0 && fs.existsSync(aabFile) ? aabFile : null, tail: r.timedOut ? "the release build timed out" : digestGradleOutput(r.out) };
}

const sdkTool = (tool: AndroidToolchain, name: string): string | null => {
  try {
    const bt = path.join(tool.sdk, "build-tools");
    const v = fs.readdirSync(bt).sort().pop();
    const f = v ? path.join(bt, v, name) : "";
    return f && fs.existsSync(f) ? f : null;
  } catch {
    return null;
  }
};

/**
 * Pure: is this the output of `jarsigner -verify -verbose -certs` for a bundle that is really signed (not merely "no error": jarsigner
 * exits 0 for an unsigned jar too)? It must say "jar verified.", must not say "jar is unsigned", and must list the key's signature files.
 */
export function verifyOutputSaysSigned(out: string): boolean {
  return /jar verified\./.test(out) && !/jar is unsigned/i.test(out) && /META-INF\/RICK\.SF/.test(out) && /META-INF\/RICK\.RSA/.test(out);
}

/** Pure: the signer's SHA-256 from `keytool -printcert -jarfile` output, as lower-case hex without colons, or "". */
export function signerSha256(printcert: string): string {
  return (/SHA256:\s*([0-9A-Fa-f:]+)/.exec(printcert)?.[1] ?? "").replace(/:/g, "").toLowerCase();
}

/** The bundle is signed, and by the same certificate that signs the APK. */
function bundleSignedBy(aab: string, javaHome: string, apkCertSha256: string): boolean {
  const v = spawnSync(path.join(javaHome, "bin", "jarsigner"), ["-verify", "-verbose", "-certs", aab], { encoding: "utf8", timeout: 120_000 });
  if (v.status !== 0 || !verifyOutputSaysSigned(v.stdout)) return false;
  const c = spawnSync(path.join(javaHome, "bin", "keytool"), ["-printcert", "-jarfile", aab], { encoding: "utf8", timeout: 60_000 });
  const sha = signerSha256(c.stdout);
  return sha !== "" && apkCertSha256 !== "" && sha === apkCertSha256.toLowerCase();
}

/** Pure: the name shown to people. The starter's own label is the generic "App": then the job's name (Android prefix dropped) is used. */
export function displayAppName(label: string | null, jobName: string): string {
  const fromJob = jobName.replace(/^android[-_ ]?/i, "").replace(/[-_]+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase()) || "Rick app";
  return !label || /^app$/i.test(label.trim()) ? fromJob : label;
}

/** Builds, aligns and signs the release. Never throws; every failure comes back as detail. */
export async function buildRelease(repoPath: string, deps: ReleaseDeps): Promise<ReleaseResult> {
  const fail = (detail: string, extra: Partial<ReleaseResult> = {}): ReleaseResult => ({ ok: false, apkPath: null, checklistPath: null, versionName: "", versionCode: 0, detail, keyCreated: false, ...extra });
  const starterId = appIdOf(repoPath);
  if (!starterId) return fail("the app's id could not be read from app/build.gradle.kts");
  // every app made from the starter has the same id: a release gets its own, so two apps never share a key, a counter or a Play listing
  const pkg = releaseAppId(starterId, path.basename(repoPath));
  const zipalign = sdkTool(deps.tool, "zipalign");
  const apksigner = sdkTool(deps.tool, "apksigner");
  if (!zipalign || !apksigner) return fail("zipalign or apksigner is not installed in the Android SDK build-tools");
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "rick-release-"));
  try {
    const gradleFile = path.join(repoPath, "app", "build.gradle.kts");
    const stateFile = path.join(keysDir(deps.hermesHome), `${safeId(pkg)}.json`);
    let prev: ReleaseState | null = null;
    try { prev = JSON.parse(fs.readFileSync(stateFile, "utf8")) as ReleaseState; } catch { /* first release */ }
    const v = nextVersion(prev);
    const versioned = patchVersion(fs.readFileSync(gradleFile, "utf8"), v);
    if (!versioned) return fail("app/build.gradle.kts has no versionCode and versionName line to set");
    const patched = patchAppId(versioned, pkg);
    if (!patched) return fail("app/build.gradle.kts has no applicationId line to set");
    const read = (...parts: string[]) => { try { return fs.readFileSync(path.join(repoPath, ...parts), "utf8"); } catch { return ""; } };
    const appName = displayAppName(appNameOf(read("app", "src", "main", "AndroidManifest.xml"), read("app", "src", "main", "res", "values", "strings.xml")), path.basename(repoPath));
    const key = ensureReleaseKey(deps.hermesHome, pkg, deps.tool, appName);
    if ("error" in key) return fail(key.error);

    const proj = path.join(work, "p");
    fs.cpSync(repoPath, proj, { recursive: true, filter: (s) => !/(^|\/)(\.git|build|\.gradle)(\/|$)/.test(s.slice(repoPath.length)) });
    fs.rmSync(path.join(proj, "local.properties"), { force: true });
    fs.writeFileSync(path.join(proj, "app", "build.gradle.kts"), patched);
    const built = await (deps.buildUnsigned ?? ((p) => boxBuild(p, deps.tool)))(proj);
    if (!built.apk) return fail(`the release build failed: ${built.tail.slice(-400)}`, { keyCreated: key.created });

    const aligned = path.join(work, "aligned.apk");
    const signed = path.join(work, "signed.apk");
    const env = { ...process.env, JAVA_HOME: deps.tool.javaHome, PATH: `${deps.tool.javaHome}/bin:${process.env.PATH ?? ""}` };
    const z = spawnSync(zipalign, ["-p", "-f", "4", built.apk, aligned], { encoding: "utf8", timeout: 120_000, env });
    if (z.status !== 0) return fail(`zipalign failed: ${(z.stderr || z.stdout).slice(0, 200)}`, { keyCreated: key.created });
    const s = spawnSync(apksigner, ["sign", "--ks", key.keystore, "--ks-key-alias", "rick", "--ks-pass", `file:${key.passFile}`, "--out", signed, aligned], { encoding: "utf8", timeout: 180_000, env });
    if (s.status !== 0) return fail(`signing failed: ${(s.stderr || s.stdout).replace(/pass[^\n]*/gi, "").slice(0, 200)}`, { keyCreated: key.created });
    const check = spawnSync(apksigner, ["verify", "--print-certs", signed], { encoding: "utf8", timeout: 120_000, env });
    if (check.status !== 0) return fail("the signed file did not verify", { keyCreated: key.created });
    const certSha256 = /SHA-256 digest: ([0-9a-f]+)/i.exec(check.stdout)?.[1] ?? "";

    const out = path.join(os.tmpdir(), `rick-release-${safeId(path.basename(repoPath))}-v${v.versionCode}.apk`);
    fs.copyFileSync(signed, out);
    // The Android App Bundle is what Play wants for a new app; it is signed with the same key (jarsigner, as Play expects for bundles).
    let aabOut: string | null = null;
    if (built.aab) {
      const signedAab = path.join(work, "signed.aab");
      const j = spawnSync(path.join(deps.tool.javaHome, "bin", "jarsigner"), ["-keystore", key.keystore, "-storepass:file", key.passFile, "-signedjar", signedAab, built.aab, "rick"], { encoding: "utf8", timeout: 180_000 });
      const ok = j.status === 0 && bundleSignedBy(signedAab, deps.tool.javaHome, certSha256);
      if (ok) {
        aabOut = path.join(os.tmpdir(), `rick-release-${safeId(path.basename(repoPath))}-v${v.versionCode}.aab`);
        fs.copyFileSync(signedAab, aabOut);
      }
    }
    const gradle = patched;
    const manifest = read("app", "src", "main", "AndroidManifest.xml");
    const checklist = renderChecklist({ appName, pkg, versionName: v.versionName, versionCode: v.versionCode, minSdk: /minSdk\s*=\s*(\d+)/.exec(gradle)?.[1] ?? "?", targetSdk: /targetSdk\s*=\s*(\d+)/.exec(gradle)?.[1] ?? "?", permissions: manifestPermissions(manifest), hasAab: aabOut !== null, certSha256, keystore: key.keystore, keyCreated: key.created });
    const checklistPath = path.join(os.tmpdir(), `rick-release-${safeId(path.basename(repoPath))}-v${v.versionCode}-checklist.md`);
    fs.writeFileSync(checklistPath, checklist);
    fs.writeFileSync(stateFile, JSON.stringify({ lastVersionCode: v.versionCode }));
    return { ok: true, apkPath: out, aabPath: aabOut, checklistPath, versionName: v.versionName, versionCode: v.versionCode, detail: `signed release ${v.versionName} (code ${v.versionCode})`, keyCreated: key.created };
  } catch (e) {
    return fail(e instanceof Error ? e.message.slice(0, 200) : String(e));
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

export function releaseNote(r: ReleaseResult | null | undefined): string {
  if (!r) return "";
  if (!r.ok) return ` Release: not made (${r.detail}).`;
  const files = r.aabPath ? "the APK, the App Bundle for Play and a Play Store checklist are attached" : "the APK and a Play Store checklist are attached (no App Bundle this time, so it cannot go to Play yet: ask again)";
  return ` Release: ${r.detail}, signed${r.keyCreated ? " with a new key made for this app (back it up)" : ""}; ${files}. Nothing was uploaded.`;
}
