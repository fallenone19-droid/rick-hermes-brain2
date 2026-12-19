import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { costOf, parseRouting, readRouting, ROUTING_DEFAULTS } from "./routing";
import { logUsage, readUsage, summarizeUsage, usageFromBody } from "./usage";
import { buildAiderInvocation, prepareTurnInputs } from "./builder";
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

import { focusFilesFor } from "./builder";
import { repairCauseLabel, topRepairCauses } from "./usage";

test("a repair turn gets only the files the failure names (plus the notes); no match = everything", () => {
  const all = ["PROJECT_NOTES.md", "README.md", "app/src/main/kotlin/com/rickapp/app/AppScreen.kt", "app/src/main/kotlin/com/rickapp/app/Store.kt", "app/src/main/kotlin/com/rickapp/app/Other.kt"];
  const out = focusFilesFor(all, "e: file:///x/app/src/main/kotlin/com/rickapp/app/AppScreen.kt:12:5 Unresolved reference: foo");
  assert.deepEqual(out, ["PROJECT_NOTES.md", "app/src/main/kotlin/com/rickapp/app/AppScreen.kt"]);
  assert.deepEqual(focusFilesFor(all, "tests failed somewhere"), null);
  // files the last turn changed come along when few
  assert.ok(focusFilesFor(all, "AppScreen.kt:3 error", ["app/src/main/kotlin/com/rickapp/app/Store.kt"])!.includes("app/src/main/kotlin/com/rickapp/app/Store.kt"));
  assert.ok(!focusFilesFor(all, "AppScreen.kt:3 error", Array(7).fill("app/src/main/kotlin/com/rickapp/app/Other.kt"))!.includes("app/src/main/kotlin/com/rickapp/app/Other.kt"), "more than six changed files is not 'few'");
});

test("cached tokens are priced at the cached rate; repair causes get a stable label and a count", () => {
  assert.equal(costOf({ m: { in: 1, out: 2, cachedIn: 0.1 } }, "m", 1_000_000, 0, 500_000), 0.55);
  assert.deepEqual(usageFromBody('{"usage":{"prompt_tokens":10,"completion_tokens":5,"prompt_tokens_details":{"cached_tokens":4}}}'), { promptTokens: 10, completionTokens: 5, cachedTokens: 4 });
  const a = repairCauseLabel("BUILD FAILED\ne: file:///home/x/app/src/main/kotlin/A.kt:12:5 Unresolved reference: 'foo'");
  const b = repairCauseLabel("e: file:///other/app/src/main/kotlin/A.kt:99:1 Unresolved reference: 'bar'");
  assert.equal(a, b);
  assert.deepEqual(topRepairCauses([JSON.stringify({ label: a }), JSON.stringify({ label: b }), JSON.stringify({ label: "x" })]), [{ label: a, count: 2 }, { label: "x", count: 1 }]);
});

test("a follow-up change can use the diff format while a new project writes whole files", () => {
  assert.equal(parseRouting({ followupEditFormat: "diff" }).followupEditFormat, "diff");
  assert.equal(parseRouting({ followupEditFormat: "zip" }).followupEditFormat, null);
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "fu-"));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "fuh-"));
  const run = (args: string[]) => require("node:child_process").spawnSync("git", args, { cwd: repo });
  run(["init", "-q"]); fs.writeFileSync(path.join(repo, "index.html"), "<p>x</p>");
  const withFiles = prepareTurnInputs({ repoPath: repo, homeDir: home, instruction: "change it", testCmd: null, boxApiBase: "http://127.0.0.1:1", followupEditFormat: "diff" });
  assert.ok(withFiles.argv.join(" ").includes("--edit-format diff"));
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "fue-"));
  run(["init", "-q"]);
  const fresh = prepareTurnInputs({ repoPath: empty, homeDir: home, instruction: "build it", testCmd: null, boxApiBase: "http://127.0.0.1:1", followupEditFormat: "diff" });
  assert.ok(!fresh.argv.join(" ").includes("--edit-format"));
});

import http from "node:http";
import { spawnSync } from "node:child_process";
import { listProjectFilesForChat, runBuildTurnWithRepair, type BuildTurnResult } from "./builder";
import { localAsk, routedAsk, runPipeline } from "./pipeline";

const mkRepo = (files: Record<string, string>): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "focus-"));
  spawnSync("git", ["init", "-q"], { cwd: d });
  for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), c); }
  return d;
};
const okTurn = (over: Record<string, unknown> = {}): BuildTurnResult => ({ ok: true, exitCode: 0, timedOut: false, filesChanged: [], addedLines: 1, tail: "", commitSha: "a", testCmd: "npm test", testsPassed: true, testTail: null, ...over } as BuildTurnResult);

test("prepareTurnInputs narrows the chat to the focus files and names the others in the task", () => {
  const repo = mkRepo({ "a.js": "1", "b.js": "2", "c.js": "3" });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "fh-"));
  const t = prepareTurnInputs({ repoPath: repo, homeDir: home, instruction: "fix a", testCmd: null, boxApiBase: "http://127.0.0.1:1", focusFiles: ["a.js"] });
  assert.deepEqual(t.chatFiles, ["a.js"]);
  const task = fs.readFileSync(t.messageFile, "utf8");
  assert.ok(task.includes("b.js") && task.includes("c.js") && task.includes("other files"));
  const all = prepareTurnInputs({ repoPath: repo, homeDir: home, instruction: "fix a", testCmd: null, boxApiBase: "http://127.0.0.1:1" });
  assert.deepEqual(all.chatFiles, ["a.js", "b.js", "c.js"]);
});

test("a repair turn is handed only the failing file; a failure naming nothing hands over everything", async () => {
  const repo = mkRepo({ "a.js": "1", "b.js": "2" });
  const seen: Array<string[] | null | undefined> = [];
  const turns = [okTurn({ testsPassed: false, testTail: "Error in a.js:3", filesChanged: [{ status: "A", path: "a.js" }, { status: "A", path: "b.js" }] }), okTurn()];
  await runBuildTurnWithRepair({ repoPath: repo, jobsRepoRoot: path.dirname(repo), instruction: "build" }, async (o) => (seen.push(o.focusFiles), turns.shift()!));
  assert.equal(seen[0], undefined, "the first turn sees everything");
  assert.deepEqual(seen[1], ["a.js", "b.js"].filter((f) => f === "a.js" || f === "b.js"), "two changed files come along with the named one");
  const repo2 = mkRepo({ "a.js": "1", "b.js": "2" });
  const seen2: Array<string[] | null | undefined> = [];
  const t2 = [okTurn({ testsPassed: false, testTail: "something failed" }), okTurn()];
  await runBuildTurnWithRepair({ repoPath: repo2, jobsRepoRoot: path.dirname(repo2), instruction: "build" }, async (o) => (seen2.push(o.focusFiles), t2.shift()!));
  assert.equal(seen2[1], null);
});

test("the review fix turn is handed the files its defects name", async () => {
  const repo = mkRepo({ "a.js": "1", "b.js": "2", "c.js": "3" });
  const seen: Array<string[] | null | undefined> = [];
  const ask = async () => JSON.stringify({ defects: [{ severity: "major", what: "b.js never saves", fix: "save it" }] });
  await runPipeline({ repoPath: repo, jobsRepoRoot: path.dirname(repo), instruction: "change it" }, { ask, build: (async (o: { focusFiles?: string[] | null }) => (seen.push(o.focusFiles), okTurn())) as never, checkAcceptance: () => ({ status: "none", reason: "x" }) });
  assert.deepEqual(seen.at(-1), ["b.js"]);
});

test("routedAsk: a local stage uses the 3090, falls back to the cloud when it fails, and a cloud stage uses its own model", async () => {
  const routing = parseRouting({ stages: { plan: { backend: "local", model: "local-m" }, review: { backend: "cloud", model: "cloud-m" } } });
  const calls: string[] = [];
  const okLocal = (() => async () => (calls.push("local"), "L")) as never;
  const badLocal = (() => async () => { calls.push("local-fail"); throw new Error("3090 off"); }) as never;
  const cloud = ((_k: string, o: { model?: string }) => async () => (calls.push(`cloud:${o.model}`), "C")) as never;
  assert.equal(await routedAsk("k", routing, { local: okLocal, cloud })("s", "u", "plan"), "L");
  assert.equal(await routedAsk("k", routing, { local: badLocal, cloud })("s", "u", "plan"), "C");
  assert.equal(await routedAsk("k", routing, { local: okLocal, cloud })("s", "u", "review"), "C");
  assert.deepEqual(calls, ["local", "local-fail", "cloud:gpt-oss:120b", "cloud:cloud-m"]);
});

test("localAsk gives up quickly on an address nothing answers on", async () => {
  const t = Date.now();
  await assert.rejects(localAsk("http://100.64.0.1:11434", "m")("s", "u"));
  assert.ok(Date.now() - t < 9000);
});

test("the relay logs the token counts of an answer passing through, and still passes the answer on", async () => {
  const up = http.createServer((req, res) => { req.resume(); res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ choices: [], usage: { prompt_tokens: 7, completion_tokens: 3 } })); });
  await new Promise<void>((r) => up.listen(0, "127.0.0.1", () => r()));
  const got: Array<{ promptTokens: number; completionTokens: number }> = [];
  const relay = await startCloudModelRelay({ apiKey: "k", allowedModel: "m", onUsage: (u) => got.push(u), testUpstream: { host: "127.0.0.1", port: (up.address() as { port: number }).port } });
  const body = await new Promise<string>((resolve, reject) => {
    const rq = http.request({ socketPath: relay.socketPath, method: "POST", path: "/v1/chat/completions" }, (r) => { const c: Buffer[] = []; r.on("data", (x: Buffer) => c.push(x)); r.on("end", () => resolve(Buffer.concat(c).toString())); });
    rq.on("error", reject); rq.end(JSON.stringify({ model: "other", messages: [] }));
  });
  assert.ok(body.includes("prompt_tokens"));
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(got, [{ promptTokens: 7, completionTokens: 3 }]);
  relay.close(); up.close();
});

test("the usage report ignores the repair-cause file, and tests never write into the real logs", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rep-"));
  fs.writeFileSync(path.join(dir, "repair-causes.jsonl"), JSON.stringify({ label: "x" }) + "\n");
  logUsage({ stage: "build", backend: "cloud", model: "m", promptTokens: 1, completionTokens: 1, at: "2026-12-19T00:00:00Z" }, { RICK_TOKEN_USAGE_DIR: dir });
  assert.equal(readUsage("2026-01-01", { RICK_TOKEN_USAGE_DIR: dir }).length, 1);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "hh-"));
  logUsage({ stage: "x", backend: "cloud", model: "m", promptTokens: 1, completionTokens: 1 }, { HERMES_HOME: home });
  assert.ok(!fs.existsSync(path.join(home, "rick-token-usage")));
});
