import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { API_SETTINGS_FILE, API_SPEND_FILE, KEY_STATE_FILE, SIGNINS_FILE, classifyKeyFailure, cycleStart, estimateUnfinishedCost, readKeyState, signInLine, takeUnseenSignInLines, noteAuthLine, readSpend, KEY_SLOT_FILE, chooseInspectorAuth, DEFAULT_API_SETTINGS, inspectorAuthFromHome, cycleSpend, parseKeySlot, recordSpend, scrubKeys } from "./api-credits";
import { claudeHeadlessRunner, inspectorEnv, loginCheckRunner, testApiKeyCall } from "./runner";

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

test("on with a key: api; warn at 70%; login at the switch-back point; a new cycle starts at zero", () => {
  const spend = (usd: number, at = "2026-10-20T00:00:00Z") => [{ at, costUsd: usd }];
  const a = chooseInspectorAuth({ settings: on, slotText: KEY, spend: spend(10), now });
  assert.ok(a.use === "api" && !a.warn && a.key === KEY);
  const w = chooseInspectorAuth({ settings: on, slotText: KEY, spend: spend(75), now });
  assert.ok(w.use === "api" && w.warn);
  assert.match(w.line ?? "", /70% of the budget is used/);
  const s = chooseInspectorAuth({ settings: on, slotText: KEY, spend: spend(100), now });
  assert.equal(s.use, "login");
  assert.match(s.line ?? "", /Switch-back point/);
  assert.equal(chooseInspectorAuth({ settings: on, slotText: KEY, spend: spend(95, "2026-09-30T23:00:00Z"), now }).use, "api");
  assert.deepEqual(cycleSpend(spend(5), now), { usd: 5, calls: 1 });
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
    recordSpend(home, { at: now.toISOString(), costUsd: 10 });
    assert.equal(inspectorAuthFromHome(home, now).use, "login");
    assert.equal(inspectorAuthFromHome(path.join(home, "missing"), now).use, "login");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a spend file with one damaged line is flagged, and over the limit it means the login, never a zero total", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    fs.mkdirSync(path.join(home, "rick-inspections"));
    fs.writeFileSync(path.join(home, API_SPEND_FILE), `{"at":"2026-10-20T00:00:00Z","costUsd":10}\n{"at":"2026-10-2\n`);
    const spend = readSpend(home);
    assert.equal(spend.rows.length, 1);
    assert.equal(spend.damaged, true);
    const a = inspectorAuthFromHome(home, now);
    assert.equal(a.use, "login");
    assert.match(a.line ?? "", /damaged/);
    assert.equal(readSpend(path.join(home, "none")).damaged, false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the real runner: the slot key reaches claude and the cost is recorded; a failing key call is repeated on the login", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  const oldHome = process.env.HERMES_HOME;
  try {
    process.env.HERMES_HOME = home;
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), `# note\n${KEY}\n`);
    const seen = path.join(home, "seen-key.txt");
    const stub = path.join(home, "claude-stub.sh");
    // The stub writes the key it was given to a file, then answers like `claude -p --output-format json`. With the key and a "fail" file it breaks; on the login it works.
    fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s' "$ANTHROPIC_API_KEY" > '${seen}'\nif [ -f '${home}/fail' ] && [ -n "$ANTHROPIC_API_KEY" ]; then echo '{"is_error":true,"result":"boom ${KEY}","total_cost_usd":0.25}'; exit 1; fi\necho '{"result":"fine","total_cost_usd":0.5,"usage":{"input_tokens":1,"output_tokens":1}}'\n`, { mode: 0o755 });
    const runner = claudeHeadlessRunner({ bin: stub, label: "pull request 7" });
    const ok = await runner.run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    assert.equal(ok.kind, "ok");
    assert.equal(fs.readFileSync(seen, "utf8"), KEY);
    fs.writeFileSync(path.join(home, "fail"), "");
    const again = await runner.run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    assert.equal(again.kind, "ok", "the grading still happens, on the login");
    assert.equal(fs.readFileSync(seen, "utf8"), "", "the second attempt had no key");
    assert.deepEqual(readSpend(home).rows.map((r) => r.costUsd), [0.5, 0.25]);
    const lines = takeUnseenSignInLines(home);
    assert.equal(lines.length, 2);
    assert.match(lines[0]!, /grading of pull request 7 used the API key \(\$0\.50\)/);
    assert.match(lines[1]!, /used the Max plan login \(the API call failed\)/);
    assert.ok(!lines.join("").includes("ABCDEFGH"));
  } finally {
    if (oldHome === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = oldHome;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a call killed on the time limit is counted at the month's average, and a runner given a home needs no environment variable", async () => {
  assert.equal(estimateUnfinishedCost([], now), 1);
  assert.equal(estimateUnfinishedCost([{ at: "2026-10-01T00:00:00Z", costUsd: 2 }, { at: "2026-10-02T00:00:00Z", costUsd: 4 }, { at: "2026-09-02T00:00:00Z", costUsd: 100 }], now), 3);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  const oldHome = process.env.HERMES_HOME;
  const oldLocal = process.env.LOCALAPPDATA;
  try {
    delete process.env.HERMES_HOME;
    delete process.env.LOCALAPPDATA;
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    const stub = path.join(home, "slow.sh");
    fs.writeFileSync(stub, "#!/bin/sh\nsleep 5\n", { mode: 0o755 });
    const r = await claudeHeadlessRunner({ bin: stub, home }).run({ prompt: "p", cwd: home, timeoutMs: 300 });
    assert.ok(r.kind === "unavailable" && r.spentUsd === 1);
    assert.equal(readSpend(home).rows.length, 1);
  } finally {
    if (oldHome !== undefined) process.env.HERMES_HOME = oldHome;
    if (oldLocal !== undefined) process.env.LOCALAPPDATA = oldLocal;
    fs.rmSync(home, { recursive: true, force: true });
  }
});


test("the plain login check never uses the key, and a successful answer is scrubbed too", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    const seen = path.join(home, "seen.txt");
    const stub = path.join(home, "c.sh");
    fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s' "$ANTHROPIC_API_KEY" > '${seen}'\necho '{"result":"echo ${KEY}","total_cost_usd":0.1}'\n`, { mode: 0o755 });
    const login = await loginCheckRunner({ bin: stub, home }).run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    assert.equal(fs.readFileSync(seen, "utf8"), "");
    assert.equal(readSpend(home).rows.length, 0);
    assert.equal(login.kind, "ok");
    const paid = await claudeHeadlessRunner({ bin: stub, home }).run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    assert.ok(paid.kind === "ok" && paid.text.includes("[key removed]") && !paid.text.includes("ABCDEFGH"));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a Hermes folder where the spend file cannot be written means the login", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    fs.writeFileSync(path.join(home, "rick-inspections"), "a file where the folder should be");
    const a = inspectorAuthFromHome(home, now);
    assert.equal(a.use, "login");
    assert.match(a.line ?? "", /cannot be written/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a switch to the login leaves one line in api-credits.log, not one per call", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), "# nothing pasted yet\n");
    fs.mkdirSync(path.join(home, "rick-inspections"));
    const stub = path.join(home, "c.sh");
    fs.writeFileSync(stub, `#!/bin/sh\necho '{"result":"fine"}'\n`, { mode: 0o755 });
    const runner = claudeHeadlessRunner({ bin: stub, home });
    await runner.run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    await runner.run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    const log = fs.readFileSync(path.join(home, "rick-inspections", "api-credits.log"), "utf8").trim().split("\n");
    assert.equal(log.length, 1);
    assert.match(log[0]!, /key slot is empty: using the login/);
    // With the key in use there is no trace line per call.
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    await runner.run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    await runner.run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    noteAuthLine(home, null);
    assert.equal(fs.readFileSync(path.join(home, "rick-inspections", "api-credits.log"), "utf8").trim().split("\n").length, 1);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

function keyStub(home: string, mode: "reject" | "credits") {
  const seen = path.join(home, "seen.txt");
  const stub = path.join(home, "claude-key.sh");
  const msg = mode === "reject" ? "Invalid API key" : "Credit balance is too low";
  fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s;' "$ANTHROPIC_API_KEY" >> '${seen}'\nif [ -n "$ANTHROPIC_API_KEY" ]; then echo '{"is_error":true,"result":"${msg}"}'; exit 1; fi\necho '{"result":"fine","total_cost_usd":0.1}'\n`, { mode: 0o755 });
  return { stub, seen };
}

test("a rejected key: the grading falls back to the login at once, the key stays off until the slot file is replaced", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  const oldHome = process.env.HERMES_HOME;
  try {
    process.env.HERMES_HOME = home;
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    const { stub, seen } = keyStub(home, "reject");
    const runner = claudeHeadlessRunner({ bin: stub, label: "pull request 8" });
    assert.equal((await runner.run({ prompt: "p", cwd: home, timeoutMs: 20000 })).kind, "ok");
    assert.equal(readKeyState(home)?.state, "rejected");
    assert.equal((await runner.run({ prompt: "p", cwd: home, timeoutMs: 20000 })).kind, "ok");
    assert.equal(fs.readFileSync(seen, "utf8"), `${KEY};;;`, "the key was tried once; the next grading did not use it");
    const lines = takeUnseenSignInLines(home);
    assert.match(lines.join("\n"), /used the Max plan login \(key rejected\)/);
    // a replaced slot file is tried again
    const later = new Date(Date.now() + 5000);
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    fs.utimesSync(path.join(home, KEY_SLOT_FILE), later, later);
    await runner.run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    assert.equal(fs.readFileSync(seen, "utf8"), `${KEY};;;${KEY};;`);
  } finally {
    if (oldHome === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = oldHome;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("credits used up: the login is used until the next renewal, then the key is tried again", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  const oldHome = process.env.HERMES_HOME;
  try {
    process.env.HERMES_HOME = home;
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true, cycleStartsOn: 15 }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    const { stub } = keyStub(home, "credits");
    assert.equal((await claudeHeadlessRunner({ bin: stub }).run({ prompt: "p", cwd: home, timeoutMs: 20000 })).kind, "ok");
    assert.equal(readKeyState(home)?.state, "credits");
    const soon = inspectorAuthFromHome(home, new Date(Date.now() + 86_400_000));
    assert.equal(soon.use === "login" && /credits ran out/.test(soon.line ?? ""), true);
    const afterRenewal = new Date(cycleStart(new Date(), 15).getTime() + 32 * 86_400_000);
    assert.equal(inspectorAuthFromHome(home, afterRenewal).use, "api");
  } finally {
    if (oldHome === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = oldHome;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the credit cycle starts on the renewal day; failures are told apart; lines name the sign-in", () => {
  assert.equal(cycleStart(new Date("2026-10-27T12:00:00Z"), 15).toISOString(), "2026-10-15T00:00:00.000Z");
  assert.equal(cycleStart(new Date("2026-10-10T12:00:00Z"), 15).toISOString(), "2026-09-15T00:00:00.000Z");
  assert.equal(classifyKeyFailure("Invalid API key · Please run /login"), "rejected");
  assert.equal(classifyKeyFailure("Credit balance is too low"), "credits");
  assert.equal(classifyKeyFailure("could not start claude: ENOENT"), "other");
  assert.equal(classifyKeyFailure(`${"x".repeat(400)} Invalid API key`), "other", "only the start of the message counts");
  assert.equal(classifyKeyFailure("the grading of pull request 401 and 403 mentions billing"), "other", "a number or a word in the grading text is not a failure");
  assert.equal(classifyKeyFailure("API Error: 401 {\"type\":\"authentication_error\"}"), "rejected");
  assert.match(signInLine({ at: "x", with: "login", reason: "credits used up" }), /^Inspector: a grading used the Max plan login \(credits used up\)\.$/);
  assert.equal(cycleSpend([{ at: "2026-10-14T00:00:00Z", costUsd: 50 }, { at: "2026-10-16T00:00:00Z", costUsd: 7 }], new Date("2026-10-27T00:00:00Z"), 15).usd, 7);
});


test("a damaged key-state file keeps the key off, and a grading the login could not finish is not logged as done", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    fs.mkdirSync(path.join(home, "rick-inspections"));
    assert.equal(inspectorAuthFromHome(home).use, "api");
    fs.writeFileSync(path.join(home, KEY_STATE_FILE), "{not json");
    const a = inspectorAuthFromHome(home);
    assert.equal(a.use === "login" && /cannot be read/.test(a.line ?? ""), true);
    assert.equal(a.use === "login" && a.reason, "key state file unreadable");
    assert.match(signInLine({ at: "x", label: "pull request 9", with: "login", reason: "key rejected", ok: false }), /did not finish/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the sign-in rows tell the truth: a login that failed too, and a key call that ran out of time, are logged as not finished", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  const oldHome = process.env.HERMES_HOME;
  try {
    process.env.HERMES_HOME = home;
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    const broken = path.join(home, "broken.sh");
    fs.writeFileSync(broken, `#!/bin/sh\necho '{"is_error":true,"result":"overloaded"}'; exit 1\n`, { mode: 0o755 });
    const r = await claudeHeadlessRunner({ bin: broken, label: "pull request 5" }).run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    assert.equal(r.kind, "unavailable");
    const slow = path.join(home, "slow.sh");
    fs.writeFileSync(slow, "#!/bin/sh\nsleep 5\n", { mode: 0o755 });
    await claudeHeadlessRunner({ bin: slow, label: "pull request 6" }).run({ prompt: "p", cwd: home, timeoutMs: 300 });
    const lines = takeUnseenSignInLines(home);
    assert.equal(lines.length, 2);
    assert.match(lines[0]!, /grading of pull request 5 did not finish \(the Max plan login/);
    assert.match(lines[1]!, /grading of pull request 6 did not finish \(the API key: ran out of time\)/);
  } finally {
    if (oldHome === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = oldHome;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("--test-call: the key alone is used, the cost is recorded, and a failure is told apart without printing the key", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), `# note\n${KEY}\n`);
    const seen = path.join(home, "env.txt");
    const stub = path.join(home, "c.sh");
    // success only when a key is present and there is no login file in the Claude folder
    fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s|%s' "$ANTHROPIC_API_KEY" "$(ls -A "$CLAUDE_CONFIG_DIR" | wc -l)" > '${seen}'\nif [ -f '${home}/bad' ]; then echo '{"is_error":true,"result":"Invalid API key ${KEY}","total_cost_usd":0}'; exit 1; fi\necho '{"result":"ok","total_cost_usd":0.02}'\n`, { mode: 0o755 });
    const ok = await testApiKeyCall(home, { bin: stub });
    assert.equal(ok.ok, true);
    assert.equal(fs.readFileSync(seen, "utf8"), `${KEY}|0`);
    assert.deepEqual(readSpend(home).rows.map((r) => r.costUsd), [0.02]);
    fs.writeFileSync(path.join(home, "bad"), "");
    const bad = await testApiKeyCall(home, { bin: stub });
    assert.equal(bad.ok, false);
    assert.match(bad.detail, /^rejected:/);
    assert.ok(!bad.detail.includes("ABCDEFGH"));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), "# nothing\n");
    assert.match((await testApiKeyCall(home, { bin: stub })).detail, /empty/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});


test("the login retry is bounded by the time limit", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    const slow = path.join(home, "slowkey.sh");
    // the key call takes a second and fails; the login is slow as well. With a 2 second limit the retry may only use what is left (about 1 second): the whole grading ends near 2 seconds, not near 3
    fs.writeFileSync(slow, `#!/bin/sh\nif [ -n "$ANTHROPIC_API_KEY" ]; then sleep 1; echo '{"is_error":true,"result":"overloaded"}'; exit 1; fi\nsleep 10\n`, { mode: 0o755 });
    const oldHome = process.env.HERMES_HOME;
    process.env.HERMES_HOME = home;
    try {
      const t0 = Date.now();
      await claudeHeadlessRunner({ bin: slow, retryFloorMs: 100 }).run({ prompt: "p", cwd: home, timeoutMs: 2000 });
      const took = Date.now() - t0;
      assert.ok(took < 2700, `the login retry got more than what was left of the limit (${took} ms)`);
      assert.ok(took > 1500, `the retry did run (${took} ms)`);
    } finally {
      if (oldHome === undefined) delete process.env.HERMES_HOME;
      else process.env.HERMES_HOME = oldHome;
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});


test("the plain login path writes a row too: key switched on but not set up, and a login that fails is marked not finished", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  const oldHome = process.env.HERMES_HOME;
  try {
    process.env.HERMES_HOME = home;
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), "# nothing pasted yet\n");
    const good = path.join(home, "good.sh");
    fs.writeFileSync(good, `#!/bin/sh\necho '{"result":"fine"}'\n`, { mode: 0o755 });
    const bad = path.join(home, "bad.sh");
    fs.writeFileSync(bad, `#!/bin/sh\necho '{"is_error":true,"result":"overloaded"}'; exit 1\n`, { mode: 0o755 });
    await claudeHeadlessRunner({ bin: good, label: "pull request 1" }).run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    await claudeHeadlessRunner({ bin: bad, label: "pull request 2" }).run({ prompt: "p", cwd: home, timeoutMs: 20000 });
    const rows = fs.readFileSync(path.join(home, SIGNINS_FILE), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    assert.equal(rows.length, 2);
    assert.deepEqual([rows[0].with, rows[0].reason, rows[0].ok], ["login", "API key not set up", true]);
    assert.deepEqual([rows[1].with, rows[1].ok], ["login", false]);
  } finally {
    if (oldHome === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = oldHome;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the status script lists the last gradings and which sign-in each used", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.mkdirSync(path.join(home, "rick-inspections"));
    fs.writeFileSync(path.join(home, SIGNINS_FILE), `${JSON.stringify({ at: "x", label: "pull request 3", with: "login", reason: "key rejected" })}\n${JSON.stringify({ at: "y", label: "pull request 4", with: "api-key", reason: "key", costUsd: 0.71 })}\n`);
    const r = spawnSync(path.join(__dirname, "../../../node_modules/.bin/tsx"), [path.join(__dirname, "../../../scripts/rick-inspector-credits.mts"), home], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /last 2 gradings/);
    assert.match(r.stdout, /grading of pull request 3 used the Max plan login \(key rejected\)/);
    assert.match(r.stdout, /grading of pull request 4 used the API key \(\$0\.71\)/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the chooser counts spend from the renewal day (cycleStartsOn), not from the 1st", () => {
  const now = new Date("2026-10-27T12:00:00Z");
  const rows = [{ at: "2026-10-10T00:00:00Z", costUsd: 95 }, { at: "2026-10-20T00:00:00Z", costUsd: 5 }];
  const sameMonth = chooseInspectorAuth({ settings: { ...on, cycleStartsOn: 1 }, slotText: KEY, spend: rows, now });
  assert.equal(sameMonth.use, "login", "from the 1st the $100 is spent");
  const renewed = chooseInspectorAuth({ settings: { ...on, cycleStartsOn: 15 }, slotText: KEY, spend: rows, now });
  assert.equal(renewed.use, "api", "since the 15th only $5 is spent");
});

test("--test-call: the key alone is used, the cost is recorded, and a failure is told apart without printing the key", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), `# note\n${KEY}\n`);
    const seen = path.join(home, "env.txt");
    const stub = path.join(home, "c.sh");
    // success only when a key is present and there is no login file in the Claude folder
    fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s|%s' "$ANTHROPIC_API_KEY" "$(ls -A "$CLAUDE_CONFIG_DIR" | wc -l)" > '${seen}'\nif [ -f '${home}/bad' ]; then echo '{"is_error":true,"result":"Invalid API key ${KEY}","total_cost_usd":0}'; exit 1; fi\necho '{"result":"ok","total_cost_usd":0.02}'\n`, { mode: 0o755 });
    const ok = await testApiKeyCall(home, { bin: stub });
    assert.equal(ok.ok, true);
    assert.equal(fs.readFileSync(seen, "utf8"), `${KEY}|0`);
    assert.deepEqual(readSpend(home).rows.map((r) => r.costUsd), [0.02]);
    fs.writeFileSync(path.join(home, "bad"), "");
    const bad = await testApiKeyCall(home, { bin: stub });
    assert.equal(bad.ok, false);
    assert.match(bad.detail, /^rejected:/);
    assert.ok(!bad.detail.includes("ABCDEFGH"));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), "# nothing\n");
    assert.match((await testApiKeyCall(home, { bin: stub })).detail, /empty/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a burst of more than 20 new sign-in rows says how many earlier ones are not listed; the retry is bounded by the time limit", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.mkdirSync(path.join(home, "rick-inspections"));
    fs.writeFileSync(path.join(home, SIGNINS_FILE), Array.from({ length: 25 }, (_, i) => JSON.stringify({ at: "2026-10-27T12:00:00Z", label: `pull request ${i}`, with: "login", reason: "API credits off" })).join("\n") + "\n");
    const lines = takeUnseenSignInLines(home);
    assert.equal(lines.length, 21);
    assert.match(lines[0]!, /5 earlier gradings are not listed here/);
    fs.writeFileSync(path.join(home, API_SETTINGS_FILE), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), KEY);
    const slow = path.join(home, "slowkey.sh");
    // the key call takes a second and fails; the login is slow as well. With a 2 second limit the retry may only use what is left (about 1 second): the whole grading ends near 2 seconds, not near 3
    fs.writeFileSync(slow, `#!/bin/sh\nif [ -n "$ANTHROPIC_API_KEY" ]; then sleep 1; echo '{"is_error":true,"result":"overloaded"}'; exit 1; fi\nsleep 10\n`, { mode: 0o755 });
    const oldHome = process.env.HERMES_HOME;
    process.env.HERMES_HOME = home;
    try {
      const t0 = Date.now();
      await claudeHeadlessRunner({ bin: slow, retryFloorMs: 100 }).run({ prompt: "p", cwd: home, timeoutMs: 2000 });
      const took = Date.now() - t0;
      assert.ok(took < 2700, `the login retry got more than what was left of the limit (${took} ms)`);
      assert.ok(took > 1500, `the retry did run (${took} ms)`);
    } finally {
      if (oldHome === undefined) delete process.env.HERMES_HOME;
      else process.env.HERMES_HOME = oldHome;
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the credit cycle starts on the renewal day; failures are told apart; lines name the sign-in", () => {
  assert.equal(cycleStart(new Date("2026-10-27T12:00:00Z"), 15).toISOString(), "2026-10-15T00:00:00.000Z");
  assert.equal(cycleStart(new Date("2026-10-10T12:00:00Z"), 15).toISOString(), "2026-09-15T00:00:00.000Z");
  assert.equal(classifyKeyFailure("Invalid API key · Please run /login"), "rejected");
  assert.equal(classifyKeyFailure("Credit balance is too low"), "credits");
  assert.equal(classifyKeyFailure("could not start claude: ENOENT"), "other");
  assert.equal(classifyKeyFailure("the grading of pull request 401 and 403 mentions billing"), "other", "a number or a word in the grading text is not a failure");
  assert.equal(classifyKeyFailure("API Error: 401 {\"type\":\"authentication_error\"}"), "rejected");
  assert.match(signInLine({ at: "x", with: "login", reason: "credits used up" }), /^Inspector: a grading used the Max plan login \(credits used up\)\.$/);
  assert.equal(cycleSpend([{ at: "2026-10-14T00:00:00Z", costUsd: 50 }, { at: "2026-10-16T00:00:00Z", costUsd: 7 }], new Date("2026-10-27T00:00:00Z"), 15).usd, 7);
});

test("--test-call: the key alone is used, the cost is recorded, and a failure is told apart without printing the key", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "api-credits-"));
  try {
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), `# note\n${KEY}\n`);
    const seen = path.join(home, "env.txt");
    const stub = path.join(home, "c.sh");
    // success only when a key is present and there is no login file in the Claude folder
    fs.writeFileSync(stub, `#!/bin/sh\nprintf '%s|%s' "$ANTHROPIC_API_KEY" "$(ls -A "$CLAUDE_CONFIG_DIR" | wc -l)" > '${seen}'\nif [ -f '${home}/bad' ]; then echo '{"is_error":true,"result":"Invalid API key ${KEY}","total_cost_usd":0}'; exit 1; fi\necho '{"result":"ok","total_cost_usd":0.02}'\n`, { mode: 0o755 });
    const ok = await testApiKeyCall(home, { bin: stub });
    assert.equal(ok.ok, true);
    assert.equal(fs.readFileSync(seen, "utf8"), `${KEY}|0`);
    assert.deepEqual(readSpend(home).rows.map((r) => r.costUsd), [0.02]);
    fs.writeFileSync(path.join(home, "bad"), "");
    const bad = await testApiKeyCall(home, { bin: stub });
    assert.equal(bad.ok, false);
    assert.match(bad.detail, /^rejected:/);
    assert.ok(!bad.detail.includes("ABCDEFGH"));
    fs.writeFileSync(path.join(home, KEY_SLOT_FILE), "# nothing\n");
    assert.match((await testApiKeyCall(home, { bin: stub })).detail, /empty/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
