import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseShadowConfig, readShadowRecords, shadowReport } from "./supervisor-shadow";
import { reviewWithSupervisor } from "./supervisor";
import type { ProviderDeps } from "./supervisor-providers";
import type { SupervisorReviewPacket } from "./types";

const PACKET: SupervisorReviewPacket = {
  stageId: "stage-shadow-test", canonicalStageGoal: "test", acceptanceCriteria: ["a"], authorityClass: "LOW" as never, sourceBaseCommit: null, sourceFinalCommit: null, diffHash: "h".repeat(64),
  changedFiles: ["a.ts"], exactDiff: "+x", testsRun: [], testResults: [], auditResults: [], failedAttempts: 0, repairHistory: [], scopeVerification: { ok: true, detail: "" },
  securityImpact: [], authorityImpact: [], receipts: [], knownLimitations: [], unresolvedWarnings: [], deterministicValidationPass: true, scopeVerificationPass: true, requiredRegressionsPass: true,
};
const answer = (decision: string, hash = PACKET.diffHash) => JSON.stringify({ decision, severity: decision === "APPROVE" ? "info" : "blocker", summary: "s", issues: [], requiredChanges: [], requiredRetests: [], evidenceReviewed: ["e"], reviewedDiffHash: hash, stageId: PACKET.stageId, nextAction: "n" });
const ok = (content: string) => ({ ok: true as const, status: "OK" as const, model: "m", content, httpStatus: 200 });

function world(order: string[] = ["ollama", "openai"], shadowCfg?: unknown) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "shadow-"));
  fs.writeFileSync(path.join(home, "RICK_SUPERVISOR_PROVIDER.json"), JSON.stringify({ order }));
  if (shadowCfg !== undefined) fs.writeFileSync(path.join(home, "RICK_SUPERVISOR_SHADOW.json"), JSON.stringify(shadowCfg));
  const keys = ["HERMES_HOME", "OLLAMA_API_KEY", "OPENAI_API_KEY"];
  const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { HERMES_HOME: home, OLLAMA_API_KEY: "fake-ollama", OPENAI_API_KEY: "fake-openai" });
  const calls = { ollama: 0, openai: 0 };
  const make = (ollama: () => unknown, openai: () => unknown): ProviderDeps => ({
    ollama: async () => { calls.ollama += 1; return ollama() as never; },
    openai: async () => { calls.openai += 1; return openai() as never; },
  });
  const restore = () => { for (const k of keys) before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]); fs.rmSync(home, { recursive: true, force: true }); };
  return { home, calls, make, restore };
}

test("the shadow switch: on for 10 reviews by default; a damaged or missing file means the defaults; enabled:false and a limit are honoured", () => {
  assert.deepEqual(parseShadowConfig(null), { enabled: true, limit: 10 });
  assert.deepEqual(parseShadowConfig("{ no"), { enabled: true, limit: 10 });
  assert.deepEqual(parseShadowConfig('{"enabled": false}'), { enabled: false, limit: 10 });
  assert.deepEqual(parseShadowConfig('{"limit": 3}'), { enabled: true, limit: 3 });
  assert.equal(parseShadowConfig('{"limit": -1}').limit, 10);
});

test("through the real review: OpenAI is asked too, the Ollama answer is the one that counts, agreement is written down quietly, a disagreement is reported ONCE", async () => {
  const w = world();
  try {
    const agree = await reviewWithSupervisor({ packet: PACKET, deps: w.make(() => ok(answer("APPROVE")), () => ok(answer("APPROVE"))) });
    assert.equal(agree.decision, "APPROVE");
    assert.equal(agree.provider, "ollama");
    const disagree = await reviewWithSupervisor({ packet: PACKET, deps: w.make(() => ok(answer("APPROVE")), () => ok(answer("BLOCK"))) });
    assert.equal(disagree.decision, "APPROVE", "the shadow never changes the answer that counts");
    assert.equal(disagree.provider, "ollama");
    const unavailable = await reviewWithSupervisor({ packet: PACKET, deps: w.make(() => ok(answer("APPROVE")), () => ({ ok: false, status: "QUOTA", error: "OPENAI_QUOTA" })) });
    assert.equal(unavailable.decision, "APPROVE");
    const crash = await reviewWithSupervisor({ packet: PACKET, deps: w.make(() => ok(answer("APPROVE")), () => { throw new Error("boom"); }) });
    assert.equal(crash.decision, "APPROVE");
    assert.deepEqual(w.calls, { ollama: 4, openai: 4 });
    const recs = readShadowRecords(w.home);
    assert.deepEqual(recs.map((r) => r.agree), [true, false, null, null]);
    assert.equal(recs[1]!.note, "Ollama said APPROVE, OpenAI said BLOCK");
    const lines = shadowReport({ hermesHome: w.home });
    assert.equal(lines.length, 3, lines.join("\n"));
    assert.match(lines[0]!, /check 2 of 10: the two reviewers DISAGREE on stage-shadow-test \(Ollama APPROVE \/ info, OpenAI BLOCK \/ blocker\)/);
    assert.match(lines[1]!, /check 3 of 10: OpenAI gave no answer .*QUOTA.*not counted as a disagreement/);
    assert.deepEqual(shadowReport({ hermesHome: w.home }), [], "each result is reported once");
  } finally {
    w.restore();
  }
});

test("only the first reviews: at the limit nothing more is asked and ONE summary line says how many disagreed", async () => {
  const w = world(["ollama", "openai"], { limit: 2 });
  try {
    await reviewWithSupervisor({ packet: PACKET, deps: w.make(() => ok(answer("APPROVE")), () => ok(answer("APPROVE"))) });
    await reviewWithSupervisor({ packet: PACKET, deps: w.make(() => ok(answer("APPROVE")), () => ok(answer("REVISE"))) });
    const third = await reviewWithSupervisor({ packet: PACKET, deps: w.make(() => ok(answer("APPROVE")), () => ok(answer("BLOCK"))) });
    assert.equal(third.decision, "APPROVE");
    assert.equal(w.calls.openai, 2, "the third review did not ask OpenAI");
    assert.equal(readShadowRecords(w.home).length, 2);
    const lines = shadowReport({ hermesHome: w.home });
    assert.equal(lines.length, 2);
    assert.match(lines[1]!, /Supervisor shadow check finished: 2 reviews, 2 compared, 1 disagreed/);
  } finally {
    w.restore();
  }
});

test("no shadow when it is switched off, when OpenAI is the primary, or when Ollama failed and OpenAI answered as the fallback", async () => {
  const off = world(["ollama", "openai"], { enabled: false });
  try {
    await reviewWithSupervisor({ packet: PACKET, deps: off.make(() => ok(answer("APPROVE")), () => ok(answer("APPROVE"))) });
    assert.deepEqual(off.calls, { ollama: 1, openai: 0 });
    assert.deepEqual(readShadowRecords(off.home), []);
  } finally {
    off.restore();
  }
  const openaiFirst = world(["openai"]);
  try {
    const r = await reviewWithSupervisor({ packet: PACKET, deps: openaiFirst.make(() => ok(answer("BLOCK")), () => ok(answer("APPROVE"))) });
    assert.equal(r.provider, "openai");
    assert.deepEqual(openaiFirst.calls, { ollama: 0, openai: 1 }, "asked once, not twice");
    assert.deepEqual(readShadowRecords(openaiFirst.home), []);
  } finally {
    openaiFirst.restore();
  }
  const fallback = world();
  try {
    const r = await reviewWithSupervisor({ packet: PACKET, deps: fallback.make(() => ({ ok: false, status: "QUOTA", error: "x" }), () => ok(answer("APPROVE"))) });
    assert.equal(r.provider, "openai", "Ollama failed, OpenAI answered for real");
    assert.deepEqual(fallback.calls, { ollama: 1, openai: 1 }, "no second OpenAI call");
    assert.deepEqual(readShadowRecords(fallback.home), []);
  } finally {
    fallback.restore();
  }
});
