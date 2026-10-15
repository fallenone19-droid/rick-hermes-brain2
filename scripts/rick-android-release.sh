#!/bin/bash
# Builds the SIGNED Rick phone app from the latest main and puts it where the app's "Install update" button finds it.
# Run by rick-android-release.ps1 (Windows), which supplies the signing password as a temporary file.
# Needs: RICK_ANDROID_KEYSTORE_PASS_FILE (path to a file holding the signing password). Never print that file.
set -euo pipefail

REPO="${RICK_ANDROID_REPO:-/home/omni/rick-dev}"
BUILD_ROOT="${RICK_ANDROID_BUILD_ROOT:-/home/omni/rick-android-build}"
SDK="${ANDROID_HOME:-/home/omni/android-sdk}"
REL_DIR="${RICK_APP_RELEASE_DIR:-/mnt/c/Users/falle/AppData/Local/hermes/rick-android-release}"
KEYSTORE="${RICK_ANDROID_KEYSTORE:-$REL_DIR/rick-release.jks}"
REF="${RICK_ANDROID_REF:-origin/main}"
SRC="${RICK_ANDROID_SRC:-/tmp/rick-android-src}"
: "${RICK_ANDROID_KEYSTORE_PASS_FILE:?RICK_ANDROID_KEYSTORE_PASS_FILE is not set}"
[ -f "$RICK_ANDROID_KEYSTORE_PASS_FILE" ] || { echo "ERROR: the signing password file is missing."; exit 2; }
[ -f "$KEYSTORE" ] || { echo "ERROR: signing key not found at $KEYSTORE"; exit 2; }
[ -d "$REL_DIR" ] || { echo "ERROR: release folder not found at $REL_DIR"; exit 2; }

export JAVA_HOME="$BUILD_ROOT/jdk-17.0.20.1+1"
export ANDROID_HOME="$SDK" ANDROID_SDK_ROOT="$SDK"
export PATH="$JAVA_HOME/bin:$BUILD_ROOT/gradle-dist/gradle-8.7/bin:$PATH"
export RICK_ANDROID_KEYSTORE="$KEYSTORE"

echo "1/5 Getting the latest code ($REF)"
case "$REF" in origin/*) git -C "$REPO" fetch origin "${REF#origin/}" --quiet ;; esac
git -C "$REPO" worktree remove --force "$SRC" >/dev/null 2>&1 || true
rm -rf "$SRC"
git -C "$REPO" worktree add --detach "$SRC" "$REF" >/dev/null
trap 'git -C "$REPO" worktree remove --force "$SRC" >/dev/null 2>&1 || true' EXIT
APP="$SRC/android/rick"
printf 'sdk.dir=%s\n' "$SDK" > "$APP/local.properties"
CODE="$(grep -E 'versionCode *=' "$APP/app/build.gradle.kts" | head -1 | grep -oE '[0-9]+')"
[ -n "$CODE" ] || { echo "ERROR: could not read versionCode"; exit 2; }
TARGET="$REL_DIR/Rick-$CODE.apk"
if [ -e "$TARGET" ]; then
  echo "ERROR: $TARGET already exists. The version number must go up for the phone to see an update."; exit 3
fi

echo "2/5 Running the app's tests and building build $CODE (about 3 minutes)"
cd "$APP"
gradle --no-daemon --console=plain :app:testDebugUnitTest :app:assembleRelease 2>&1 | tail -n 25
APK="$APP/app/build/outputs/apk/release/app-release.apk"
[ -f "$APK" ] || { echo "ERROR: the build did not produce an app file."; exit 4; }

echo "3/5 Checking the signature"
APKSIGNER="$SDK/build-tools/34.0.0/apksigner"
"$APKSIGNER" verify --print-certs "$APK" | grep -E "certificate SHA-256 digest|Verified" || { echo "ERROR: signature check failed"; exit 5; }
KEYTOOL="$JAVA_HOME/bin/keytool"
KEY_SHA="$("$KEYTOOL" -list -keystore "$KEYSTORE" -alias rick -storepass:file "$RICK_ANDROID_KEYSTORE_PASS_FILE" 2>/dev/null | grep -i "SHA-256" | head -1 | sed 's/^[^:]*: *//' | tr -d ': ' | tr 'A-F' 'a-f')"
APK_SHA="$("$APKSIGNER" verify --print-certs "$APK" | grep -i "certificate SHA-256 digest" | head -1 | sed 's/^[^:]*: *//' | tr -d ': ' | tr 'A-F' 'a-f')"
if [ -z "$KEY_SHA" ] || [ -z "$APK_SHA" ] || [ "$KEY_SHA" != "$APK_SHA" ]; then echo "ERROR: the app is not signed with Rick's release key."; exit 6; fi

echo "4/5 Putting it where the phone looks"
cp "$APK" "$TARGET.part" && mv "$TARGET.part" "$TARGET"

echo "5/5 Done."
echo "Build $CODE: $TARGET"
echo "SHA-256: $(sha256sum "$TARGET" | cut -d' ' -f1)"
