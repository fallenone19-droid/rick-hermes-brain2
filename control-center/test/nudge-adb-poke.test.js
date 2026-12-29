import { test } from "node:test";
import assert from "node:assert/strict";
import { createRepeatWatch } from "../lib/chat-tool-rounds.js";

// Weak spot #1: an adb tap used to reset the nudge counter, so the repeated screencap/dump after it never got nudged.
test("repeated adb screencap gets nudged (not reset by the tap before it)", () => {
  const w = createRepeatWatch();
  const tap = { name: "run_shell", args: { command: "adb shell input tap 540 1555" } };
  const shot = { name: "run_shell", args: { command: "adb exec-out screencap -p /sdcard/s.png" } };
  // run tap, then the same screencap over and over. before() returns a nudge string from the 3rd identical run on.
  w.before(tap.name, tap.args);
  assert.equal(w.before(shot.name, shot.args), null, "1st screencap runs");
  w.before(tap.name, tap.args); // tap again — must NOT reset the screencap count anymore
  assert.equal(w.before(shot.name, shot.args), null, "2nd screencap runs");
  w.before(tap.name, tap.args);
  const third = w.before(shot.name, shot.args); // 3rd identical screencap → nudged
  assert.ok(typeof third === "string" && /already run this exact step/.test(third), "3rd identical screencap is nudged");
});

test("adb install still counts as a change (resets the nudge)", () => {
  const w = createRepeatWatch();
  const install = { name: "run_shell", args: { command: "adb install -r app.apk" } };
  // a real change returns null every time and clears counts — never nudged
  for (let i = 0; i < 5; i += 1) assert.equal(w.before(install.name, install.args), null, "install never nudged");
});
