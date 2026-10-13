import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { releaseDir, updateOffer } from "../control-center/lib/app-api.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const hermes = path.join(os.tmpdir(), `rick-update-hermes-${Date.now()}`);
assert.equal(releaseDir({ HERMES_HOME: hermes }), path.join(hermes, "rick-android-release"));

const dir = path.join(os.tmpdir(), `rick-update-apk-${Date.now()}`);
mkdirSync(dir, { recursive: true });
const apkBytes = "signed-rick-apk-smoke";
const apkPath = path.join(dir, "Rick-4.apk");
writeFileSync(apkPath, apkBytes);
const sha256 = createHash("sha256").update(apkBytes).digest("hex");
const offer = updateOffer(2, { RICK_APP_RELEASE_DIR: dir });
assert.equal(offer.updateAvailable, true);
assert.equal(offer.versionCode, 4);
assert.equal(offer.sha256, sha256);
assert.equal(offer.path, "/api/app/v1/releases/Rick-4.apk");
assert.equal(updateOffer(4, { RICK_APP_RELEASE_DIR: dir }).updateAvailable, false);

const homeKt = readFileSync(
  path.join(root, "android/rick/app/src/main/java/com/michaelhall/rick/RickApp.kt"),
  "utf8",
);
assert.match(homeKt, /api\.update\(BuildConfig\.VERSION_CODE\)/);
assert.match(homeKt, /Install update/);
assert.match(homeKt, /is ready\. Tap Install update/);

const mainKt = readFileSync(
  path.join(root, "android/rick/app/src/main/java/com/michaelhall/rick/MainActivity.kt"),
  "utf8",
);
assert.match(mainKt, /downloadUpdate/);
assert.match(mainKt, /SHA-256/);
assert.match(mainKt, /sameSigner/);

const manifest = readFileSync(path.join(root, "android/rick/app/src/main/AndroidManifest.xml"), "utf8");
assert.match(manifest, /REQUEST_INSTALL_PACKAGES/);

const apiKt = readFileSync(
  path.join(root, "android/rick/app/src/main/java/com/michaelhall/rick/RickApi.kt"),
  "utf8",
);
assert.match(apiKt, /\/api\/app\/v1\/update\?versionCode=/);

const appApi = readFileSync(path.join(root, "control-center/lib/app-api.js"), "utf8");
assert.match(appApi, /export function releaseDir/);
assert.match(appApi, /rick-android-release/);

console.log("RICK_APP_UPDATE_CHECK_SMOKE=PASS");
