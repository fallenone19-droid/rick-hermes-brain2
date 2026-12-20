import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { androidTurnResult } from "../rick-job-builder/builder";
import { ANDROID_LINT_CMD, lintAvailable, lintFailureText, lintNote, lintResultFrom, parseLintXml } from "./lint";

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<issues format="6" by="lint 8.5.2">
    <issue id="MissingPermission" severity="Error" message="Missing permissions required by Reminders.schedule: &lt;uses-permission android:name=&quot;android.permission.SCHEDULE_EXACT_ALARM&quot;/&gt;" category="Correctness" priority="9" summary="Missing Permissions" errorLine1="  am.setExact(a, b, c)">
        <location file="/tmp/rick-android-x/p/app/src/main/kotlin/com/rickapp/app/parts/Reminders.kt" line="21" column="5"/>
    </issue>
    <issue id="UnusedResources" severity="Warning" message="The resource R.string.x appears to be unused" category="Performance">
        <location file="/tmp/p/app/src/main/res/values/strings.xml" line="3"/>
    </issue>
    <issue id="NewApi" severity="Fatal" message="Call requires API level 33" category="Correctness">
        <location file="/tmp/p/app/src/main/kotlin/A.kt" line="9" column="1"/>
    </issue>
</issues>`;

test("lint xml: issues with severity, message, project-relative file and line", () => {
  const i = parseLintXml(XML);
  assert.equal(i.length, 3);
  assert.deepEqual(i[0], { id: "MissingPermission", severity: "Error", message: 'Missing permissions required by Reminders.schedule: <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM"/>', file: "app/src/main/kotlin/com/rickapp/app/parts/Reminders.kt", line: 21 });
  assert.equal(i[2]!.severity, "Fatal");
});

test("only errors fail: errors and fatals count, warnings are counted, a missing report is not_run and never clean", () => {
  const r = lintResultFrom(XML, 12);
  assert.equal(r.status, "errors");
  assert.equal(r.errors.length, 2);
  assert.equal(r.warningCount, 1);
  assert.equal(lintResultFrom('<issues format="6"></issues>', 3).status, "clean");
  const n = lintResultFrom(null, 0, "Android Lint's libraries are not in the offline build cache");
  assert.equal(n.status, "not_run");
  assert.match(lintNote(n), /not run/);
  assert.match(lintNote(r), /FOUND 2 errors, 1 warning/);
  assert.match(lintNote(lintResultFrom('<issues format="6"/>', 1)), /no errors/);
  assert.equal(lintNote(null), "");
});

test("the model is told each error with its place", () => {
  const t = lintFailureText(lintResultFrom(XML, 1));
  assert.match(t, /Reminders\.kt:21: Missing permissions/);
  assert.match(t, /Do not turn lint off/);
});

test("a lint error fails the build turn (repair loop gets it); not_run and warnings do not", () => {
  const base = { ok: true as const, exitCode: 0, timedOut: false, filesChanged: [], addedLines: 1, tail: "", commitSha: "a", testCmd: null, testsPassed: null, testTail: null };
  const built = { ran: true, ok: true, testsPassed: true, apkPath: "/x.apk", apkBytes: 5, tail: "", seconds: 3 };
  const bad = androidTurnResult(base as never, { ...built, lint: lintResultFrom(XML, 1) } as never);
  assert.equal(bad.testsPassed, false);
  assert.match(bad.testTail ?? "", /MissingPermission/);
  assert.equal(androidTurnResult(base as never, { ...built, lint: lintResultFrom(null, 0, "x") } as never).testsPassed, true);
  assert.equal(androidTurnResult(base as never, { ...built, lint: lintResultFrom('<issues><issue id="a" severity="Warning" message="m"/></issues>', 1) } as never).testsPassed, true);
});

test("lint is available only when its jars are in the offline cache; the command runs offline", () => {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), "lc-"));
  const tool = { javaHome: "/j", gradleHome: "/g", sdk: "/s", gradleCache: cache };
  assert.equal(lintAvailable(tool), false);
  fs.mkdirSync(path.join(cache, "caches", "modules-2", "files-2.1", "com.android.tools.lint", "lint-gradle"), { recursive: true });
  assert.equal(lintAvailable(tool), true);
  assert.equal(ANDROID_LINT_CMD, "gradle --offline :app:lintDebug");
});

test("the real Lint 8.5 layout (one attribute per line, absolute paths, an error with escaped quotes) parses", () => {
  const real = `<?xml version="1.0" encoding="UTF-8"?>
<issues format="6" by="lint 8.5.2">

    <issue
        id="NewApi"
        severity="Error"
        message="Call requires API level 33 (current min is 31): \`android.content.pm.PackageManager#getPackageInfo\`"
        category="Correctness"
        priority="6"
        summary="Calling new methods on older versions"
        errorLine1="        packageManager.getPackageInfo(&quot;x&quot;, PackageManager.PackageInfoFlags.of(0))">
        <location
            file="/tmp/rick-android-abc/p/app/src/main/kotlin/com/rickapp/app/MainActivity.kt"
            line="21"
            column="9"/>
    </issue>

</issues>`;
  const i = parseLintXml(real.split("/tmp/rick-android-abc/p/").join(""));
  assert.equal(i.length, 1);
  assert.equal(i[0]!.severity, "Error");
  assert.equal(i[0]!.file, "app/src/main/kotlin/com/rickapp/app/MainActivity.kt");
  assert.equal(i[0]!.line, 21);
});
