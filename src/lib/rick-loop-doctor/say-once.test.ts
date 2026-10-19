import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { SAY_ONCE_REPEAT_MS, shouldSayOnce } from "./say-once";

test("the same alert is said once, again for a new head, and again after a day", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "say-once-"));
  try {
    const t0 = new Date("2026-10-19T19:00:00Z");
    assert.equal(shouldSayOnce(home, "loop-freeze:856:abc", t0), true);
    for (let m = 7; m <= 70; m += 7) assert.equal(shouldSayOnce(home, "loop-freeze:856:abc", new Date(t0.getTime() + m * 60_000)), false, `${m} minutes later it is not repeated`);
    assert.equal(shouldSayOnce(home, "loop-freeze:856:def", new Date(t0.getTime() + 10 * 60_000)), true, "a new head is new news");
    assert.equal(shouldSayOnce(home, "loop-freeze:857:abc", new Date(t0.getTime() + 10 * 60_000)), true, "another pull request is new news");
    assert.equal(shouldSayOnce(home, "loop-freeze:856:abc", new Date(t0.getTime() + SAY_ONCE_REPEAT_MS + 1)), true, "a day later it is said again");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a broken or unwritable state file never silences an alert", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "say-once-"));
  try {
    fs.mkdirSync(path.join(home, "rick-loop-doctor"));
    fs.writeFileSync(path.join(home, "rick-loop-doctor", "said-once.json"), "{not json");
    assert.equal(shouldSayOnce(home, "k"), true);
    const blocked = path.join(home, "file");
    fs.writeFileSync(blocked, "x");
    assert.equal(shouldSayOnce(path.join(blocked, "sub"), "k"), true, "cannot write: still says it");
    assert.equal(shouldSayOnce(path.join(blocked, "sub"), "k"), true);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
