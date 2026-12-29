import { test } from "node:test";
import assert from "node:assert/strict";
import { createRepeatWatch, stripVolatile } from "../lib/chat-tool-rounds.js";

// A run_android result for a byte-identical SCREEN: only the screenshot token (fresh id + counter) and duration change.
const runOut = (n, secs) =>
  `PHONE RUN OK: com.x.app on Android 14 (emulator-5554; ${secs}s).\n` +
  `installed: yes; started: yes; still running after the wait: yes.\n` +
  `Screenshot of the phone: [[file:cf_${String(n).padStart(24, "0")}|look-android-${n}.png]] (Michael sees it in the chat).`;

test("the emulator tap-screenshot loop is now caught", () => {
  const w = createRepeatWatch();
  let caught = false;
  for (let n = 1; n <= 6 && !caught; n += 1) {
    caught = w.note([
      { name: "run_shell", args: { command: "adb shell input tap 540 1555" }, out: "ok" },
      { name: "run_android", args: { folder: "/p/app" }, out: runOut(n, 12 + (n % 2)) },
    ]);
  }
  assert.equal(caught, true, "4 identical screens in a row should stop the run");
});

test("real progress (changing UI dump) is NOT falsely caught", () => {
  const w = createRepeatWatch();
  let caught = false;
  for (let n = 1; n <= 6 && !caught; n += 1) {
    caught = w.note([
      { name: "run_android", args: { folder: "/p/app" }, out: runOut(n, 12) + `\nnote: screen now shows step ${n}` },
    ]);
  }
  assert.equal(caught, false, "steps whose substantive text changes must stay distinct");
});

test("stripVolatile blanks token + duration but keeps real text", () => {
  const a = stripVolatile(runOut(7, 12));
  const b = stripVolatile(runOut(8, 13));
  assert.equal(a, b, "two identical screens normalize equal");
  assert.ok(a.includes("still running after the wait: yes"), "substantive text preserved");
});
