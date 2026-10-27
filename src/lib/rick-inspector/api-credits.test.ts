import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { API_SETTINGS_FILE, KEY_SLOT_FILE, chooseInspectorAuth, DEFAULT_API_SETTINGS, inspectorAuthFromHome, monthSpend, parseKeySlot, recordSpend, scrubKeys } from "./api-credits";
import { inspectorEnv } from "./runner";

// Built from parts so the file holds nothing shaped like a real key.
const PREFIX = "sk-" + "ant-";
const KEY = `${PREFIX}api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789`;
const on = { ...DEFAULT_API_SETTINGS, enabled: true };
const now = new Date("2026-10-27T12:00:00Z");

test("slot: notes are ignored, one key-shaped line is the key, anything else is malformed", () => {
  assert.equal(parseKeySlot("# note sk-ant-xyz\n\n").state, "unset");
  assert.deepEqual(parseKeySlot(`# note\n${KEY}\n`), { state: "set", key: KEY });
  assert.equal(parseKeySlot("hello there").state, "malformed");
  assert.equal(parseKeySlot(`${KEY}\n${KEY}`).state, "malformed");
});

test("switched off, empty or malformed slot: the login", () => {
  assert.equal(chooseInspectorAuth({ settings: DEFAULT_API_SETTINGS, slotText: KEY, spend: [], now }).use, "login");
  assert.equal(chooseInspectorAuth({ settings: on, slotText: "# only notes", spend: [], now }).use, "login");
  assert.equal(chooseInspectorAuth({ settings: on, slotText: "garbage", spend: [], now }).use, "login");
});

test("on with a key: api; warn at 70%; login at 90%; a new month starts at zero", () => {
  const spend = (usd: number, at = "2026-10-20T00:00:00Z") => [{ at, costUsd: usd }];
  const a = chooseInspectorAuth({ settings: on, slotText: KEY, spend: spend(10), now });
  assert.ok(a.use === "api" && !a.warn && a.key === KEY);
  const w = chooseInspectorAuth({ settings: on, slotText: KEY, spend: spend(75), now });
  assert.ok(w.use === "api" && w.warn);
  const s = chooseInspectorAuth({ settings: on, slotText: KEY, spend: spend(90), now });
  assert.equal(s.use, "login");
  assert.match(s.line ?? "", /Switch-back point/);
  assert.equal(chooseInspectorAuth({ settings: on, slotText: KEY, spend: spend(95, "2026-09-30T23:00:00Z"), now }).use, "api");
  assert.deepEqual(monthSpend(spend(5), now), { usd: 5, calls: 1 });
});

test("no output line carries the key", () => {
  assert.ok(!scrubKeys(`failed with ${KEY} here`).includes("ABCDEFGH"));
  const s = chooseInspectorAuth({ settings: on, slotText: KEY, spend: [], now });
  assert.ok(!(s.line ?? "").includes("sk-ant"));
});

test("environment: the chosen slot key replaces an inherited ANTHROPIC_API_KEY; with none chosen the inherited one is left as it was", () => {
  const base = { ANTHROPIC_API_KEY: `${PREFIX}stray-000000000000000000000`, HOME: "/h" } as unknown as NodeJS.ProcessEnv;
  assert.equal(inspectorEnv(base).ANTHROPIC_API_KEY, base.ANTHROPIC_API_KEY);
  assert.equal(inspectorEnv(base, undefined, undefined, KEY).ANTHROPIC_API_KEY, KEY);
});

test("from the Hermes folder: reads settings, slot and the spend file", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true, monthlyBudgetUsd: 10 }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), `# note\n${KEY}\n`);
    assert.equal(inspectorAuthFromHome(home, now).use, "api");
    recordSpend(home, { at: now.toISOString(), costUsd: 9.5 });
    assert.equal(inspectorAuthFromHome(home, now).use, "login");
    assert.equal(inspectorAuthFromHome(path.join(home, "missing"), now).use, "login");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
