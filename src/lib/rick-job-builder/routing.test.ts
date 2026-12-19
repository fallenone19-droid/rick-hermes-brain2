import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { costOf, parseRouting, readRouting, ROUTING_DEFAULTS } from "./routing";
import { logUsage, readUsage, summarizeUsage, usageFromBody } from "./usage";
import { buildAiderInvocation } from "./builder";
import { startCloudModelRelay } from "./cloud-relay";

test("missing or broken routing file means the old defaults", () => {
  assert.deepEqual(readRouting({ RICK_JOB_BUILDER_MODELS_FILE: "/nonexistent/x.json" }), ROUTING_DEFAULTS);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rt-")), "r.json");
  fs.writeFileSync(f, "{ not json");
  assert.deepEqual(readRouting({ RICK_JOB_BUILDER_MODELS_FILE: f }), ROUTING_DEFAULTS);
});

test("routing file sets the build model, edit format and per-stage backend; bad values fall back", () => {
  const r = parseRouting({ buildModel: "qwen3-coder:480b", editFormat: "diff", buildMaxMinutes: 25, stages: { plan: { backend: "local", model: "qwen3.6-35b-q" }, review: { backend: "x", model: "bad model!" } }, localUrl: "http://evil.example.com:11434", prices: { "qwen3-coder:480b": { in: 1, out: 4 }, junk: { in: "x" } } });
  assert.equal(r.buildModel, "qwen3-coder:480b");
  assert.equal(r.editFormat, "diff");
  assert.equal(r.buildMaxMinutes, 25);
  assert.deepEqual(r.stages.plan, { backend: "local", model: "qwen3.6-35b-q" });
  assert.deepEqual(r.stages.review, { backend: "cloud", model: "gpt-oss:120b" });
  assert.equal(r.localUrl, ROUTING_DEFAULTS.localUrl, "a prompt is never sent to an unknown host");
  assert.equal(costOf(r.prices, "qwen3-coder:480b", 1_000_000, 500_000), 3);
  assert.equal(r.prices.junk, undefined);
});

test("usage log: counts from the body, daily file, summary by stage, local calls cost nothing, unpriced models are named", () => {
  assert.deepEqual(usageFromBody('{"usage":{"prompt_tokens":10,"completion_tokens":5}}'), { promptTokens: 10, completionTokens: 5 });
  assert.equal(usageFromBody("nope"), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "use-"));
  const env = { RICK_TOKEN_USAGE_DIR: dir };
  logUsage({ stage: "build", backend: "cloud", model: "gpt-oss:120b", promptTokens: 1_000_000, completionTokens: 1_000_000, at: "2026-12-19T10:00:00.000Z" }, env);
  logUsage({ stage: "plan", backend: "local", model: "qwen3.6-35b-q", promptTokens: 500, completionTokens: 500, at: "2026-12-19T10:01:00.000Z" }, env);
  logUsage({ stage: "review", backend: "cloud", model: "mystery", promptTokens: 5, completionTokens: 5, at: "2026-12-19T10:02:00.000Z" }, env);
  assert.ok(fs.existsSync(path.join(dir, "2026-12-19.jsonl")));
  const recs = readUsage("2026-12-19T00:00:00Z", env);
  assert.equal(recs.length, 3);
  const s = summarizeUsage(recs, ROUTING_DEFAULTS.prices);
  assert.equal(s.rows.find((r) => r.stage === "build")?.dollars, 0.75);
  assert.equal(s.rows.find((r) => r.stage === "plan")?.dollars, 0);
  assert.deepEqual(s.unpriced, ["mystery"]);
  assert.equal(s.totalDollars, 0.75);
});

test("Aider is told the routed model and edit format", () => {
  const a = buildAiderInvocation({ venvDir: "/v", messageFile: "/m", settingsFile: "/s", testCmd: null, boxApiBase: "http://127.0.0.1:1", model: "qwen3-coder:480b", editFormat: "diff" });
  assert.ok(a.argv.includes("openai/qwen3-coder:480b"));
  assert.ok(a.argv.join(" ").includes("--edit-format diff"));
  assert.ok(a.settingsYaml.includes("openai/qwen3-coder:480b"));
  const d = buildAiderInvocation({ venvDir: "/v", messageFile: "/m", settingsFile: "/s", testCmd: null, boxApiBase: "http://127.0.0.1:1" });
  assert.ok(d.argv.includes("openai/gpt-oss:120b"));
  assert.ok(!d.argv.includes("--edit-format"));
});

test("relay refuses without a key (usage hook does not change the walls)", async () => {
  await assert.rejects(startCloudModelRelay({ apiKey: " ", allowedModel: "x", onUsage: () => {} }));
});
