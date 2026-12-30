/**
 * The cloud critic for the polish pass (lib/design-grader.js, Michael 12-30): Rick's direct call with the picture
 * attached and the cost in the ledger, its own daily cap apart from the stronger-model budget, Morty's route through
 * Rick, and designCheck using its answer (or the local model when it fails).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.CONTROL_CENTER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "grader-data-"));
const { runMigrations, closeDb } = await import("../lib/db.js");
runMigrations();
const g = await import("../lib/design-grader.js");
const sm = await import("../lib/stronger-model.js");
const { designCheck, designLogPath } = await import("../lib/design-compare.js");

const png = Buffer.from("not really a png but bytes");
const okJson = (obj, status = 200) => ({ ok: status < 300, status, json: async () => obj });
const answer = (text, usage = { prompt_eval_count: 1234, eval_count: 88 }, thinking = "") => okJson({ message: { role: "assistant", content: text, ...(thinking ? { thinking } : {}) }, ...usage });

test("gradeDirect: the picture and the question go to the cloud model, the cost lands in the ledger apart from the stronger-model budget", async () => {
  const seen = [];
  const rt = { kind: "direct", base: "https://cloud.example/v1", key: () => "sk-test", model: "glm-5.4", fetch: async (url, init) => { seen.push({ url, init }); return answer('{"grade":"A","matches":["pills dotted"],"gaps":[]}'); } };
  const now = new Date("2026-12-30T10:00:00Z");
  const r = await g.gradeDirect({ png, prompt: "FINAL polish review …", who: "self", tenantBindKey: "t1", note: "desktop job-repos/x", now }, rt);
  assert.equal(r.error, undefined);
  assert.equal(r.text, '{"grade":"A","matches":["pills dotted"],"gaps":[]}');
  assert.equal(r.model, "glm-5.4");
  assert.equal(r.promptTokens, 1234);
  assert.equal(r.completionTokens, 88);
  assert.ok(r.ms >= 0);
  assert.deepEqual(r.today, { calls: 1, tokens: 1322 });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, "https://cloud.example/api/chat", "Ollama's native chat API, which takes think:false");
  assert.equal(seen[0].init.headers.authorization, "Bearer sk-test");
  const body = JSON.parse(seen[0].init.body);
  assert.equal(body.model, "glm-5.4");
  assert.equal(body.think, false);
  assert.equal(body.messages[0].content, "FINAL polish review …");
  assert.deepEqual(body.messages[0].images, [png.toString("base64")]);
  // the ledger has the row under its own caller; the stronger-model budget does not count it
  assert.equal(sm.usageToday(now).calls, 0, "the stronger-model budget ignores grader rows");
  assert.deepEqual(g.graderUsageToday(now), { calls: 1, tokens: 1322 });
  assert.match(sm.budgetText(now), /0 of 20 asks/);
  assert.equal(g.costLine(r), "glm-5.4 cloud, 1.3k tokens, 0 s; today 1 look, 1.3k tokens");
});

test("gradeDirect: the daily cap, the off switch, a failed call and a model that only reasoned", async () => {
  const now = new Date("2026-12-30T11:00:00Z");
  const rt = { kind: "direct", base: "https://cloud.example/v1", key: "k", model: "glm-5.4", fetch: async () => answer('{"grade":"B","gaps":["x"]}') };
  assert.match((await g.gradeDirect({ png, prompt: "q", now, env: { DESIGN_GRADER_DAILY_CALLS: "0" } }, rt)).error, /switched off/);
  // one call already today (the test above) + cap 2: one more passes, the third is refused
  assert.equal((await g.gradeDirect({ png, prompt: "q", now, env: { DESIGN_GRADER_DAILY_CALLS: "2" } }, rt)).text, '{"grade":"B","gaps":["x"]}');
  assert.match((await g.gradeDirect({ png, prompt: "q", now, env: { DESIGN_GRADER_DAILY_CALLS: "2" } }, rt)).error, /2 cloud looks are used up/);
  assert.equal(g.graderDailyCap({}), 150);
  assert.equal(g.graderDailyCap({ DESIGN_GRADER_DAILY_CALLS: "abc" }), 150);
  const before = g.graderUsageToday(now).calls;
  const bad = await g.gradeDirect({ png, prompt: "q", now, env: {} }, { ...rt, fetch: async () => okJson({ error: { message: "model busy" } }, 503) });
  assert.match(bad.error, /glm-5.4 answered 503: model busy/);
  const mute = await g.gradeDirect({ png, prompt: "q", now, env: {} }, { ...rt, fetch: async () => answer("", {}, "hmm hmm") });
  assert.match(mute.error, /only reasoned/);
  // thought instead of answering once → the second call prefills the answer and the tail is completed into the verdict; tokens of both calls count
  const calls = [];
  const second = await g.gradeDirect({ png, prompt: "q", now, env: {} }, { ...rt, fetch: async (url, init) => { calls.push(JSON.parse(init.body)); return calls.length === 1 ? answer("", { prompt_eval_count: 1000, eval_count: 3000 }, "let me think") : answer('B","default_styling":false,"matches":[],"gaps":["tile heights"]}', { prompt_eval_count: 1000, eval_count: 20 }); } });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].messages[1].role, "assistant");
  assert.equal(calls[1].messages[1].content, '{"grade":"');
  assert.equal(second.text, '{"grade":"B","default_styling":false,"matches":[],"gaps":["tile heights"]}');
  assert.equal(second.promptTokens, 2000);
  assert.equal(second.completionTokens, 3020);
  assert.equal(g.graderUsageToday(now).calls, before + 1, "failed calls do not count as looks; the prefilled one above does");
  assert.match((await g.gradeDirect({ png, prompt: "q", now }, { ...rt, key: "" })).error, /OLLAMA_API_KEY/);
  assert.match((await g.gradeDirect({ png: Buffer.alloc(0), prompt: "q", now }, rt)).error, /nothing to grade/);
  assert.match((await g.gradeDirect({ png, prompt: "q", now }, null)).error, /not configured/);
  assert.equal(g.graderEnabled({}), true);
  assert.equal(g.graderEnabled({ CHAT_POLISH_GRADER: "local" }), false);
  assert.equal(g.graderEnabled({ CHAT_POLISH_GRADER: "0" }), false);
});

test("gradeWithCloud via Rick: the token goes along, Rick's numbers come back, refusals are plain", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "grader-tok-"));
  const tokenFile = path.join(dir, "internal-token.txt");
  fs.writeFileSync(tokenFile, "tok-123\n");
  const seen = [];
  const rt = { kind: "rick", url: "http://127.0.0.1:8788/", tokenFile, fetch: async (url, init) => { seen.push({ url, init }); return okJson({ ok: true, text: '{"grade":"B","gaps":["tile heights differ"]}', model: "glm-5.4", promptTokens: 900, completionTokens: 40, ms: 6500, today: { calls: 3, tokens: 4000 } }); } };
  const r = await g.gradeWithCloud({ png, prompt: "q", note: "phone x" }, rt);
  assert.equal(seen[0].url, "http://127.0.0.1:8788/api/internal/grade-design");
  assert.equal(seen[0].init.headers["x-internal-token"], "tok-123");
  const body = JSON.parse(seen[0].init.body);
  assert.equal(body.png, png.toString("base64"));
  assert.equal(body.who, "morty");
  assert.deepEqual(r, { text: '{"grade":"B","gaps":["tile heights differ"]}', model: "glm-5.4", promptTokens: 900, completionTokens: 40, ms: 6500, today: { calls: 3, tokens: 4000 } });
  assert.equal(g.costLine(r), "glm-5.4 cloud, 940 tokens, 7 s; today 3 looks, 4.0k tokens");
  assert.match((await g.gradeWithCloud({ png, prompt: "q" }, { ...rt, fetch: async () => okJson({ ok: false, error: "bad_token" }, 403) })).error, /refused the token/);
  assert.match((await g.gradeWithCloud({ png, prompt: "q" }, { ...rt, fetch: async () => okJson(null, 404) })).error, /no grade-design route/);
  assert.match((await g.gradeWithCloud({ png, prompt: "q" }, { ...rt, fetch: async () => okJson({ ok: false, error: "today's 150 cloud looks are used up" }) })).error, /150 cloud looks/);
  assert.match((await g.gradeWithCloud({ png, prompt: "q" }, { ...rt, fetch: async () => { throw new Error("ECONNREFUSED"); } })).error, /couldn't reach Rick/);
  assert.match((await g.gradeWithCloud({ png, prompt: "q" }, { ...rt, tokenFile: path.join(dir, "missing") })).error, /token file isn't there/);
  assert.equal(await g.gradeWithCloud({ png, prompt: "q" }, null), null, "no runtime = no cloud critic");
});

test("designCheck: the polish question goes to the cloud critic; its cost is in the head and the log; a failure falls back to the local model", async () => {
  const env = { CONTROL_CENTER_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "grader-log-")) };
  const facts = { measured: true, confirmed: ["every status pill has a dot"], pillsDotted: true, contrastOk: true, alignOk: true, clipped: [], clippedN: 0 };
  let localAsks = 0;
  const askLocal = async () => { localAsks++; return '{"grade":"B","matches":["type scale"],"gaps":[]}'; };
  const graderCalls = [];
  const cloud = async (a) => { graderCalls.push(a); return { text: '{"grade":"A","matches":["spacing is even"],"gaps":[]}', model: "glm-5.4", promptTokens: 1500, completionTokens: 60, ms: 7200, today: { calls: 5, tokens: 9000 } }; };
  const out = await designCheck(png, { model: "qwen3-vl:8b-64k", base: "http://127.0.0.1:9" }, { userText: "a crm", device: "desktop", target: "/tmp/proj", ask: askLocal, env, facts, grader: cloud });
  assert.match(out, /^DESIGN CHECK vs reference "[^"]+" \(qwen3-vl:8b-64k; polish pass by glm-5.4 cloud, 1.6k tokens, 7 s; today 5 looks, 9.0k tokens\): grade A/m);
  assert.equal(localAsks, 1, "the local model answered only the first question");
  assert.equal(graderCalls.length, 1);
  assert.match(graderCalls[0].prompt, /FINAL polish review|separates/i);
  assert.equal(graderCalls[0].note, "desktop /tmp/proj");
  assert.ok(Buffer.isBuffer(graderCalls[0].png));
  const log = fs.readFileSync(designLogPath(env), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const polish = log.find((e) => e.pass === "polish");
  assert.deepEqual(polish.grader, { model: "glm-5.4", promptTokens: 1500, completionTokens: 60, ms: 7200, today: { calls: 5, tokens: 9000 } });
  assert.equal(polish.said, "A");
  // a first B WITH gaps: the cloud critic gets the small model's claims and its verdict replaces them (the local model alone never re-asks about gaps)
  localAsks = 0; graderCalls.length = 0;
  const askGaps = async () => { localAsks++; return '{"grade":"B","matches":[],"gaps":["Status pills use inconsistent colors: all grey, should all be grey","KPI tiles are different heights"]}'; };
  const outClaims = await designCheck(png, { model: "qwen3-vl:8b-64k", base: "http://127.0.0.1:9" }, { userText: "a crm", device: "phone", target: "p", ask: askGaps, env, facts, grader: async (a) => { graderCalls.push(a); return { text: '{"grade":"B","matches":["pills consistent"],"gaps":["KPI tiles — the third is 8px taller — one fixed inner layout"]}', model: "glm-5.4", promptTokens: 1700, completionTokens: 90, ms: 9000, today: { calls: 6, tokens: 11000 } }; } });
  assert.equal(localAsks, 1);
  assert.equal(graderCalls.length, 1);
  assert.match(graderCalls[0].prompt, /CLAIMED BY A FIRST LOOK[\s\S]*- Status pills use inconsistent colors[\s\S]*- KPI tiles are different heights/);
  assert.match(outClaims, /polish pass by glm-5.4 cloud, 1.8k tokens, 9 s; today 6 looks, 11.0k tokens\): grade B/);
  assert.match(outClaims, /First pass: B with 2 gaps claimed by the small model; the cloud critic checked them against the picture and says B and names:/);
  assert.match(outClaims, /- KPI tiles — the third is 8px taller — one fixed inner layout/);
  assert.doesNotMatch(outClaims, /inconsistent colors/, "the dismissed claim is gone");
  const outClear = await designCheck(png, { model: "qwen3-vl:8b-64k", base: "http://127.0.0.1:9" }, { userText: "a crm", ask: askGaps, env, facts, grader: async () => ({ text: '{"grade":"A","matches":["even"],"gaps":[]}', model: "glm-5.4", promptTokens: 1, completionTokens: 1, ms: 1000 }) });
  assert.match(outClear, /: grade A/);
  assert.match(outClear, /says A: nothing left to fix\./);
  // the cloud critic fails on a B with gaps → the first verdict stands, the local model is NOT asked about its own gaps, the check says why
  localAsks = 0;
  const outStand = await designCheck(png, { model: "qwen3-vl:8b-64k", base: "http://127.0.0.1:9" }, { userText: "a crm", ask: askGaps, env, facts, grader: async () => ({ error: "timed out" }) });
  assert.equal(localAsks, 1);
  assert.match(outStand, /\(qwen3-vl:8b-64k\): grade B/);
  assert.match(outStand, /- KPI tiles are different heights/);
  assert.doesNotMatch(outStand, /Cloud critic not used/, "the first pass was the only pass; nothing to explain");
  // the critic fails → the local model answers the polish question, the check says so
  localAsks = 0;
  const outFail = await designCheck(png, { model: "qwen3-vl:8b-64k", base: "http://127.0.0.1:9" }, { userText: "a crm", ask: askLocal, env, facts, grader: async () => ({ error: "glm-5.4 answered 503 (busy)" }) });
  assert.equal(localAsks, 2);
  assert.match(outFail, /\(qwen3-vl:8b-64k; polish pass\): grade/);
  assert.match(outFail, /Cloud critic not used \(glm-5.4 answered 503 busy\); the local model answered the polish question\./);
  const logFail = fs.readFileSync(designLogPath(env), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((e) => e.pass === "polish").at(-1);
  assert.equal(logFail.graderError, "glm-5.4 answered 503 (busy)");
  assert.equal(logFail.grader, null);
  // CHAT_POLISH_GRADER=local keeps the cloud out even when a runtime is set up
  g.setDesignGraderRuntime({ kind: "direct", base: "x", key: "k", model: "m", fetch: async () => { throw new Error("must not be called"); } });
  localAsks = 0;
  const outLocal = await designCheck(png, { model: "qwen3-vl:8b-64k", base: "http://127.0.0.1:9" }, { userText: "a crm", ask: askLocal, env: { ...env, CHAT_POLISH_GRADER: "local" }, facts });
  assert.equal(localAsks, 2);
  assert.doesNotMatch(outLocal, /cloud/);
  g.setDesignGraderRuntime(null);
});

test.after(() => closeDb());
