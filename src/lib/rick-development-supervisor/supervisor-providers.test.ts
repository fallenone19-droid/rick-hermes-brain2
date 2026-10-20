import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { askSupervisorProviders, isJsonObject, readSupervisorProviderConfig, type ProviderDeps } from "./supervisor-providers";
import { reviewWithSupervisor } from "./supervisor";
import type { SupervisorReviewPacket } from "./types";

const msgs = [{ role: "user" as const, content: "x" }];
const okJson = '{"decision":"APPROVE"}';
const fake = (o: { openai?: () => Promise<any>; ollama?: () => Promise<any> }, calls: string[] = []): ProviderDeps => ({
  openai: async () => { calls.push("openai"); return o.openai ? o.openai() : { ok: true, status: "OK", content: okJson, model: "gpt" }; },
  ollama: async () => { calls.push("ollama"); return o.ollama ? o.ollama() : { ok: true, status: "OK", content: okJson, model: "glm" }; },
});
const all = () => true;

test("the switch file: missing, broken or empty means OpenAI alone (the old behaviour); a list is kept in order without repeats or unknown names", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sup-prov-"));
  try {
    assert.deepEqual(readSupervisorProviderConfig(dir).order, ["openai"]);
    assert.deepEqual(readSupervisorProviderConfig(undefined).order, ["openai"]);
    const f = path.join(dir, "RICK_SUPERVISOR_PROVIDER.json");
    fs.writeFileSync(f, "{ nope");
    assert.deepEqual(readSupervisorProviderConfig(dir).order, ["openai"]);
    fs.writeFileSync(f, JSON.stringify({ order: ["gemini"] }));
    assert.deepEqual(readSupervisorProviderConfig(dir).order, ["openai"], "nothing usable: the old behaviour");
    fs.writeFileSync(f, JSON.stringify({ order: ["ollama", "openai", "ollama", "x"], ollama_model: " glm-5.3 " }));
    assert.deepEqual(readSupervisorProviderConfig(dir), { order: ["ollama", "openai"], ollamaModel: "glm-5.3" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Ollama first: its good answer is used and OpenAI is never asked (no OpenAI spend)", async () => {
  const calls: string[] = [];
  const r = await askSupervisorProviders({ messages: msgs, config: { order: ["ollama", "openai"], ollamaModel: "glm-5.3" }, deps: fake({}, calls), configured: all });
  assert.equal(r.answer.provider, "ollama");
  assert.equal(r.answer.ok, true);
  assert.deepEqual(calls, ["ollama"]);
});

test("falls back to OpenAI when Ollama is out of quota, times out, errors, is not set up, or answers something that is not a JSON object", async () => {
  for (const [name, ollama, configured] of [
    ["quota", async () => ({ ok: false, status: "QUOTA", error: "OLLAMA_RATE_OR_QUOTA" }), all],
    ["timeout", async () => ({ ok: false, status: "TIMEOUT", error: "t" }), all],
    ["http error", async () => ({ ok: false, status: "HTTP_ERROR", error: "Ollama HTTP 500" }), all],
    ["thrown", async () => { throw new Error("boom"); }, all],
    ["prose, not JSON", async () => ({ ok: true, status: "OK", content: "Looks fine to me." }), all],
    ["a JSON list", async () => ({ ok: true, status: "OK", content: "[1]" }), all],
    ["no key", async () => ({ ok: true, status: "OK", content: okJson }), (p: string) => p !== "ollama"],
  ] as const) {
    const calls: string[] = [];
    const r = await askSupervisorProviders({ messages: msgs, config: { order: ["ollama", "openai"], ollamaModel: "m" }, deps: fake({ ollama }, calls), configured });
    assert.equal(r.answer.provider, "openai", name);
    assert.equal(r.answer.ok, true, name);
    assert.equal(r.tried[0]?.provider, "ollama", name);
    assert.notEqual(r.tried[0]?.outcome, "answered", name);
    if (name === "no key") assert.deepEqual(calls, ["openai"], "an unset provider is not even called");
  }
});

test("when every provider fails, the LAST failure is returned with the provider that gave it, and the tried list says what happened", async () => {
  const r = await askSupervisorProviders({
    messages: msgs,
    config: { order: ["ollama", "openai"], ollamaModel: "m" },
    deps: fake({ ollama: async () => ({ ok: false, status: "TIMEOUT", error: "slow" }), openai: async () => ({ ok: false, status: "QUOTA", error: "PROVIDER_QUOTA_EXHAUSTED" }) }),
    configured: all,
  });
  assert.equal(r.answer.ok, false);
  assert.equal(r.answer.provider, "openai");
  assert.equal(r.answer.error, "PROVIDER_QUOTA_EXHAUSTED");
  assert.deepEqual(r.tried.map((t) => t.provider), ["ollama", "openai"]);
  assert.match(r.tried[0]!.outcome, /TIMEOUT/);
  const none = await askSupervisorProviders({ messages: msgs, config: { order: ["ollama", "openai"], ollamaModel: "m" }, deps: fake({}), configured: () => false });
  assert.equal(none.answer.ok, false);
  assert.equal(none.answer.status, "NOT_CONFIGURED");
});

test("OpenAI alone (the default) asks only OpenAI", async () => {
  const calls: string[] = [];
  const r = await askSupervisorProviders({ messages: msgs, config: { order: ["openai"], ollamaModel: "m" }, deps: fake({}, calls), configured: all });
  assert.equal(r.answer.provider, "openai");
  assert.deepEqual(calls, ["openai"]);
  assert.equal(isJsonObject("{}"), true);
  assert.equal(isJsonObject("[]"), false);
  assert.equal(isJsonObject("null"), false);
  assert.equal(isJsonObject(undefined), false);
});

const packet: SupervisorReviewPacket = {
  stageId: "demo", canonicalStageGoal: "g", acceptanceCriteria: ["a"], authorityClass: "DEVELOPMENT" as never, sourceBaseCommit: "b", sourceFinalCommit: "c", diffHash: "h1",
  changedFiles: ["a.ts"], exactDiff: "+x", testsRun: [], testResults: [{ id: "t", passed: true }], auditResults: [], failedAttempts: 0, repairHistory: [],
  scopeVerification: { ok: true, detail: "ok" }, securityImpact: [], authorityImpact: [], receipts: [], knownLimitations: [], unresolvedWarnings: [], deterministicValidationPass: true,
} as never;

test("through the real reviewWithSupervisor with a stubbed network: Ollama first answers, the result names ollama; out of quota on both says so with the OpenAI words the doctor reads", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sup-prov-int-"));
  const keep = { ...process.env };
  const realFetch = globalThis.fetch;
  try {
    fs.writeFileSync(path.join(dir, "RICK_SUPERVISOR_PROVIDER.json"), JSON.stringify({ order: ["ollama", "openai"] }));
    // The shadow check (supervisor-shadow.ts) asks OpenAI a second time by default; this test counts the network calls of the reviewers themselves, so it is switched off here (its own tests cover it).
    fs.writeFileSync(path.join(dir, "RICK_SUPERVISOR_SHADOW.json"), JSON.stringify({ enabled: false }));
    Object.assign(process.env, { HERMES_HOME: dir, OLLAMA_API_KEY: "test-not-a-key", OPENAI_API_KEY: "test-not-a-key-2" });
    delete process.env.RICK_SUPERVISOR_FIXTURE;
    const urls: string[] = [];
    const decision = { decision: "APPROVE", severity: "info", summary: "fine", issues: [], requiredChanges: [], requiredRetests: [], evidenceReviewed: ["diff"], reviewedDiffHash: "h1", stageId: "demo", nextAction: "land" };
    globalThis.fetch = (async (url: string) => {
      urls.push(String(url));
      if (String(url).includes("ollama.com")) return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(decision) } }] }), { status: 200 });
      return new Response("{}", { status: 500 });
    }) as never;
    const ok = await reviewWithSupervisor({ packet });
    assert.equal(ok.provider, "ollama");
    assert.equal(ok.decision, "APPROVE");
    assert.equal(urls.length, 1);
    assert.match(urls[0]!, /ollama\.com/);
    // both providers out of quota
    urls.length = 0;
    globalThis.fetch = (async (url: string) => { urls.push(String(url)); return new Response("insufficient_quota", { status: 429 }); }) as never;
    const down = await reviewWithSupervisor({ packet });
    assert.equal(down.decision, "ESCALATE");
    assert.equal(down.provider, "openai");
    assert.match(down.summary, /^OpenAI supervisor unavailable: QUOTA PROVIDER_QUOTA_EXHAUSTED/);
    assert.match(down.summary, /tried: ollama .*QUOTA/);
    assert.equal(urls.length, 2);
  } finally {
    globalThis.fetch = realFetch;
    for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k];
    Object.assign(process.env, keep);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
