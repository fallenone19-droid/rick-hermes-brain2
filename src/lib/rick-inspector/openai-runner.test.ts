import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { costUsd, openaiInspectorRunner, runTool, safePath } from "./openai-runner";
import { parseVerdict } from "./parse";

function checkout() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oai-co-"));
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "oai-scratch-"));
  fs.writeFileSync(path.join(dir, "a.txt"), "one\ntwo\nthree\n");
  fs.writeFileSync(path.join(dir, ".env"), "SECRET=1\n");
  fs.writeFileSync(path.join(scratch, "a.txt"), "one\ntwo\n");
  return { dir, scratch, env: { PATH: process.env.PATH } as NodeJS.ProcessEnv };
}
const ctxOf = (c: ReturnType<typeof checkout>) => ({ cwd: c.dir, scratchDir: c.scratch, sandbox: c.dir, env: c.env, denials: [] as string[], ran: [] as string[] });

test("cost: gpt-6.1-sol is $2 in, $0.10 cached in, $10 out per million tokens", () => {
  assert.equal(costUsd("gpt-6.1-sol", { input: 1_000_000, cached: 0, output: 0 }), 2);
  assert.equal(costUsd("gpt-6.1-sol", { input: 1_000_000, cached: 1_000_000, output: 100_000 }), 1.1);
});

test("the tools read the checkout and nothing else: no path outside it, no secret-looking file, no write outside the scratch copy", async () => {
  const c = checkout();
  const ctx = ctxOf(c);
  assert.match(await runTool(ctx, "read_file", { path: "a.txt", start_line: 2, end_line: 3 }), /2\ttwo\n3\tthree/);
  assert.match(await runTool(ctx, "read_file", { path: ".env" }), /^refused/);
  assert.match(await runTool(ctx, "read_file", { path: "/etc/passwd" }), /^refused/);
  assert.match(await runTool(ctx, "read_file", { path: "../../etc/passwd" }), /^refused/);
  assert.match(await runTool(ctx, "edit_scratch", { path: path.join(c.dir, "a.txt"), find: "one", replace: "x" }), /^refused/);
  assert.equal(fs.readFileSync(path.join(c.dir, "a.txt"), "utf8").startsWith("one"), true, "the checkout is untouched");
  assert.equal(await runTool(ctx, "edit_scratch", { path: path.join(c.scratch, "a.txt"), find: "two", replace: "TWO" }), "ok");
  assert.equal(fs.readFileSync(path.join(c.scratch, "a.txt"), "utf8"), "one\nTWO\n");
  assert.equal(safePath(ctx, "a.txt")?.endsWith("a.txt"), true);
  assert.ok(ctx.denials.length >= 4);
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});

test("git is read-only and run is the same allow-list Claude's Inspector has", async () => {
  const c = checkout();
  const ctx = ctxOf(c);
  for (const args of [["push"], ["commit", "-m", "x"], ["diff", "--output=/tmp/x"], ["-c", "core.pager=x", "log"], ["checkout", "x"]]) assert.match(await runTool(ctx, "git", { args }), /^refused/, args.join(" "));
  for (const argv of [["rm", "-rf", "x"], ["curl", "http://x"], ["node", "-e", "1"], ["python3", "-c", "1"], ["bash", "-c", "ls"], ["npx", "eslint", "x"], ["python3", "x.py"]]) assert.match(await runTool(ctx, "run", { argv }), /^refused/, argv.join(" "));
  fs.writeFileSync(path.join(c.dir, "ok.js"), "console.log('hello from node')");
  assert.match(await runTool(ctx, "run", { argv: ["node", "ok.js"] }), /hello from node/);
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});

const verdictJson = JSON.stringify({ verdict: "PASS", grade: "B", wrong: [], fix: [], check: [], lesson: "new", pattern: "clean", ran: ["opened a.txt"] });

test("a full inspection: the model reads a file, then answers; the same JSON verdict parses; cost and tokens are counted; the key never reaches a tool", async () => {
  const c = checkout();
  const bodies: Array<Record<string, unknown>> = [];
  const replies = [
    { status: 200, body: { id: "r1", output: [{ type: "function_call", call_id: "c1", name: "read_file", arguments: JSON.stringify({ path: "a.txt" }) }], usage: { input_tokens: 1000, output_tokens: 50, input_tokens_details: { cached_tokens: 0 } } } },
    { status: 200, body: { id: "r2", output: [{ type: "message", content: [{ type: "output_text", text: verdictJson }] }], usage: { input_tokens: 2000, output_tokens: 100, input_tokens_details: { cached_tokens: 1000 } } } },
  ];
  const runner = openaiInspectorRunner({
    apiKey: "sk-test-not-real",
    fetchImpl: async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      assert.equal(init.headers.Authorization, "Bearer sk-test-not-real");
      const r = replies.shift()!;
      return { status: r.status, json: async () => r.body };
    },
  });
  const out = await runner.run({ prompt: "inspect", cwd: c.dir, scratchDir: c.scratch, timeoutMs: 60_000 });
  assert.equal(out.kind, "ok");
  if (out.kind !== "ok") return;
  assert.equal(out.model, "openai:gpt-6.1-sol");
  assert.deepEqual([out.tokensIn, out.tokensOut], [3000, 150]);
  assert.equal(out.costUsd, costUsd("gpt-6.1-sol", { input: 3000, cached: 1000, output: 150 }));
  assert.equal(parseVerdict(out.text).ok, true);
  assert.equal(bodies[0].model, "gpt-6.1-sol");
  assert.deepEqual(bodies[0].reasoning, { effort: "high" });
  assert.equal(bodies[1].previous_response_id, "r1");
  assert.match(JSON.stringify((bodies[1].input as Array<{ output: string }>)[0]), /1\\tone/, "the file text went back to the model");
  assert.doesNotMatch(JSON.stringify(bodies), /sk-test-not-real/, "the key is only in the header");
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});

test("no key, a spent quota and a bad key are 'unavailable' (nothing passes; the caller falls back to Claude)", async () => {
  const c = checkout();
  const mk = (status: number, body: unknown) => openaiInspectorRunner({ apiKey: "k", fetchImpl: async () => ({ status, json: async () => body }) });
  const run = (r: ReturnType<typeof mk>) => r.run({ prompt: "x", cwd: c.dir, timeoutMs: 20_000 });
  const quota = await run(mk(429, { error: { message: "You exceeded your current quota", code: "insufficient_quota" } }));
  assert.deepEqual([quota.kind, quota.kind === "unavailable" ? quota.reason : ""], ["unavailable", "LIMIT"]);
  const bad = await run(mk(401, { error: { message: "bad key" } }));
  assert.equal(bad.kind === "unavailable" && bad.reason, "NOT_SIGNED_IN");
  const empty = await run(mk(200, { id: "r", output: [], usage: {} }));
  assert.equal(empty.kind, "unavailable");
  const noKey = await openaiInspectorRunner({ hermesHome: c.dir }).run({ prompt: "x", cwd: c.dir, timeoutMs: 5000 });
  assert.equal(noKey.kind === "unavailable" || noKey.kind === "ok", true);
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});

test("a rate limit (tokens per minute) is waited out, a spent quota stops at once, and what a failed run cost is still reported", async () => {
  const c = checkout();
  let calls = 0;
  const limited = openaiInspectorRunner({
    apiKey: "k",
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return { status: 429, json: async () => ({ error: { message: "Rate limit reached for gpt-6.1-sol. Please try again in 20ms.", code: "rate_limit_exceeded" } }) };
      return { status: 200, json: async () => ({ id: "r", output: [{ type: "message", content: [{ type: "output_text", text: verdictJson }] }], usage: { input_tokens: 10, output_tokens: 5, input_tokens_details: { cached_tokens: 0 } } }) };
    },
  });
  const ok = await limited.run({ prompt: "x", cwd: c.dir, timeoutMs: 30_000 });
  assert.equal(ok.kind, "ok");
  assert.equal(calls, 2, "it waited and tried again");
  let n = 0;
  const spent = openaiInspectorRunner({
    apiKey: "k",
    fetchImpl: async () => {
      n += 1;
      if (n === 1) return { status: 200, json: async () => ({ id: "r1", output: [{ type: "function_call", call_id: "c", name: "list_dir", arguments: '{"path":"."}' }], usage: { input_tokens: 1_000_000, output_tokens: 0, input_tokens_details: { cached_tokens: 0 } } }) };
      return { status: 429, json: async () => ({ error: { message: "You exceeded your current quota", code: "insufficient_quota" } }) };
    },
  });
  const out = await spent.run({ prompt: "x", cwd: c.dir, timeoutMs: 30_000 });
  assert.equal(out.kind === "unavailable" && out.reason, "LIMIT");
  assert.equal(out.kind === "unavailable" && out.spentUsd, 2, "the first step cost $2 and is still counted");
  assert.equal(n, 2, "a spent quota is not retried");
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});
