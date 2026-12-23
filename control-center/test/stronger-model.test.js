/**
 * ask_stronger_model (lib/stronger-model.js): budget (daily calls, daily tokens, ten-minute burst) from the ledger table,
 * secrets blanked and secret files refused before anything leaves, honest errors, Morty's path through Rick's route.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.CONTROL_CENTER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "esc-data-"));
const { runMigrations, closeDb } = await import("../lib/db.js");
runMigrations();
const m = await import("../lib/stronger-model.js");

const answers = [];
const fakeModel = (text = "Likely cause: the port is in use. Change: PORT=0 in the test. Check: rerun.", usage = { prompt_tokens: 120, completion_tokens: 40 }) => async (url, init) => {
  answers.push(JSON.parse(init.body));
  return new Response(JSON.stringify({ choices: [{ message: { content: text } }], usage }), { status: 200, headers: { "content-type": "application/json" } });
};

test("direct ask: answer, ledger row, budget footer; secrets blanked and secret files refused; context cut", async () => {
  m.setStrongerRuntime({ kind: "direct", base: "https://cloud.example/v1", key: () => "k".repeat(20), model: "big-model", fetch: fakeModel() });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "esc-files-"));
  fs.writeFileSync(path.join(dir, "app.js"), "const token = 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ';\nexport const x = 1;\n");
  fs.writeFileSync(path.join(dir, ".env"), "SECRET=1");
  const out = await m.runAskStrongerModel({ action: "ask", question: "Tests fail with EADDRINUSE, my key is sk-abcdefghijklmnopqrstuvwxyz", context: "x".repeat(50_000), files: [path.join(dir, "app.js"), path.join(dir, ".env"), path.join(dir, "missing.js")] }, { tenantBindKey: "t", caller: "self" });
  assert.match(out, /^big-model answered:\n\nLikely cause: the port is in use/);
  assert.match(out, /\(stronger-model budget today: 1 of 20 asks\)$/);
  const sent = answers[0];
  assert.equal(sent.model, "big-model"); assert.equal(sent.stream, false);
  const user = sent.messages[1].content;
  assert.doesNotMatch(user, /sk-abcdefghijklmnopqrstuvwxyz|ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ/);
  assert.match(user, /\[secret blanked\]/);
  assert.match(user, /\.env: not attached \(secret file\)/); assert.match(user, /missing\.js: could not read/);
  assert.equal(user.length < 50_000, true, "context cut to 40k");
  assert.match(m.budgetText(), /^Stronger model today \(UTC\): 1 of 20 asks, 160 of 300,000 tokens/);
  assert.match(m.budgetText(), /self → big-model \(160 tokens\): Tests fail/);
  assert.equal(await m.runAskStrongerModel({ action: "ask" }, {}), "error: question is required — say what you are stuck on, what you tried, and what you expected.");
});

test("budget: burst of 6 in ten minutes, daily calls, daily tokens; failures recorded but not counted as spend", async () => {
  m.setStrongerRuntime({ kind: "direct", base: "https://cloud.example/v1", key: "k".repeat(20), model: "big-model", fetch: fakeModel("ok") });
  for (let i = 0; i < 5; i++) assert.match(await m.runAskStrongerModel({ action: "ask", question: `q${i}` }, {}), /^big-model answered/);
  assert.match(await m.runAskStrongerModel({ action: "ask", question: "q6" }, {}), /^not asked: 6 asks in the last ten minutes already/);
  const later = new Date(Date.now() + 11 * 60_000);
  assert.equal(m.budgetCheck(later, { STRONGER_MODEL_DAILY_CALLS: "6" }), "not asked: today's budget of 6 asks to the stronger model is used up (resets at midnight UTC). If this is important, tell Michael — STRONGER_MODEL_DAILY_CALLS raises it.");
  assert.match(m.budgetCheck(later, { STRONGER_MODEL_DAILY_TOKENS: "500" }), /^not asked: today's token budget/);
  assert.equal(m.budgetCheck(later, {}), null);
  // a failing endpoint: honest error, row with ok=0, does not add to spend
  m.setStrongerRuntime({ kind: "direct", base: "https://cloud.example/v1", key: "k".repeat(20), model: "big-model", fetch: async () => new Response(JSON.stringify({ error: { message: "model not found" } }), { status: 404 }) });
  const before = m.usageToday(later).tokens;
  assert.match(await m.askDirect({ question: "q", now: later, env: {} }), /^error: could not ask big-model \(the model endpoint answered 404: model not found\)/);
  assert.equal(m.usageToday(later).tokens, before);
  assert.match(m.budgetText(later), /FAILED: q/);
  // no key
  m.setStrongerRuntime({ kind: "direct", base: "x", key: () => "", model: "big-model" });
  assert.match(await m.runAskStrongerModel({ action: "ask", question: "q" }, {}), /needs OLLAMA_API_KEY/);
});

test("Morty's path: the question goes to Rick's loopback route with the token; 403 and down Rick are plain errors", async () => {
  const tokenFile = path.join(process.env.CONTROL_CENTER_DATA_DIR, "rick-token.txt");
  fs.writeFileSync(tokenFile, "tok-123\n");
  const seen = [];
  m.setStrongerRuntime({ kind: "rick", url: "http://127.0.0.1:8788", tokenFile, fetch: async (url, init) => { seen.push({ url, init }); return new Response(JSON.stringify({ ok: true, answer: "glm answered:\n\nUse PORT=0." }), { status: 200 }); } });
  assert.equal(await m.runAskStrongerModel({ action: "ask", question: "why EADDRINUSE?", context: "log" }, { caller: "morty" }), "glm answered:\n\nUse PORT=0.");
  assert.equal(seen[0].url, "http://127.0.0.1:8788/api/internal/ask-model");
  assert.equal(seen[0].init.headers["x-internal-token"], "tok-123");
  assert.deepEqual(JSON.parse(seen[0].init.body), { question: "why EADDRINUSE?", context: "log", attachments: "", caller: "morty" });
  assert.match(await m.runAskStrongerModel({ action: "budget", question: "" }, {}), /budget lives on Rick's side/);
  m.setStrongerRuntime({ kind: "rick", url: "http://127.0.0.1:8788", tokenFile, fetch: async () => new Response("{}", { status: 403 }) });
  assert.match(await m.runAskStrongerModel({ action: "ask", question: "q" }, {}), /Rick refused the token/);
  m.setStrongerRuntime({ kind: "rick", url: "http://127.0.0.1:8788", tokenFile: "/nonexistent/token", fetch: async () => { throw new Error("x"); } });
  assert.match(await m.runAskStrongerModel({ action: "ask", question: "q" }, {}), /token file isn't there/);
  assert.equal(m.ASK_STRONGER_MODEL_TOOL.function.name, "ask_stronger_model");
  closeDb();
});
