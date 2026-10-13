import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { classifySupervisorResult, loadSupervisorKey, parseSupervisorEnv, supervisorBackoffActive, supervisorEnvFiles } from "./supervisor-access";

const fakeKey = "sk-test-0123456789abcdef";

test("parse takes only the Supervisor names, with export and quotes", () => {
  const parsed = parseSupervisorEnv(`# c\nexport OPENAI_API_KEY="${fakeKey}"\nCURSOR_API_KEY=cursor-secret\nDISCORD_BOT_TOKEN=abc\nOPENAI_REVIEW_MODEL=gpt-x\n`);
  assert.deepEqual(Object.keys(parsed).sort(), ["OPENAI_API_KEY", "OPENAI_REVIEW_MODEL"]);
  assert.equal(parsed.OPENAI_API_KEY, fakeKey);
});

test("key already in env: nothing is read", () => {
  const env = { OPENAI_API_KEY: "already" } as unknown as NodeJS.ProcessEnv;
  let reads = 0;
  assert.equal(loadSupervisorKey(env, "/h", () => (reads++, null)), "env");
  assert.equal(reads, 0);
});

test("scheduled pass: key comes from ~/.config/rick/openai.env, only that key is set", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "sup-home-"));
  const file = path.join(home, ".config", "rick", "openai.env");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `export OPENAI_API_KEY=${fakeKey}\nOTHER_SECRET=nope\n`);
  const env = { HOME: home } as unknown as NodeJS.ProcessEnv;
  assert.equal(loadSupervisorKey(env, path.join(home, "hermes")), "file");
  assert.equal(env.OPENAI_API_KEY, fakeKey);
  assert.equal(env.OTHER_SECRET, undefined);
});

test("falls back to the Hermes .env, and reports missing when nothing has it", () => {
  const env = { HOME: "/nope" } as unknown as NodeJS.ProcessEnv;
  const read = (f: string) => (f === "/hermes/.env" ? `OPENAI_API_KEY=${fakeKey}\n` : null);
  assert.equal(loadSupervisorKey(env, "/hermes", read), "file");
  const env2 = { HOME: "/nope" } as unknown as NodeJS.ProcessEnv;
  assert.equal(loadSupervisorKey(env2, "/hermes", () => null), "missing");
  assert.equal(env2.OPENAI_API_KEY, undefined);
  assert.equal(supervisorEnvFiles({ HOME: "/h" } as unknown as NodeJS.ProcessEnv, "/hh")[0], "/h/.config/rick/openai.env");
});

test("unavailable is told apart from a real verdict", () => {
  const unavailable = classifySupervisorResult({
    decision: "ESCALATE",
    summary: "OpenAI supervisor unavailable: OPENAI_API_KEY absent",
    reviewId: "unavail_abc",
    issues: [{ code: "OPENAI_SUPERVISOR_UNAVAILABLE", message: "OPENAI_API_KEY absent" }],
  });
  assert.deepEqual(unavailable, { kind: "unavailable", reason: "OPENAI_API_KEY missing in this environment" });
  const network = classifySupervisorResult({ decision: "ESCALATE", summary: "OpenAI supervisor unavailable: NETWORK sk-abcdef12345 down", reviewId: "unavail_x", issues: [{ code: "OPENAI_SUPERVISOR_UNAVAILABLE", message: "NETWORK sk-abcdef12345 down" }] });
  assert.equal(network.kind, "unavailable");
  assert.doesNotMatch(JSON.stringify(network), /abcdef12345/);
  const block = classifySupervisorResult({ decision: "BLOCK", summary: "Touches the merge policy", reviewId: "sup_1", issues: [] });
  assert.deepEqual(block, { kind: "verdict", decision: "BLOCK", summary: "Touches the merge policy" });
  assert.deepEqual(classifySupervisorResult(null), { kind: "none" });
});

test("backoff is active only until the time passes", () => {
  const now = new Date("2026-10-13T20:00:00Z");
  assert.equal(supervisorBackoffActive("2026-10-13T20:20:00Z", now), true);
  assert.equal(supervisorBackoffActive("2026-10-13T19:59:00Z", now), false);
  assert.equal(supervisorBackoffActive(null, now), false);
});
