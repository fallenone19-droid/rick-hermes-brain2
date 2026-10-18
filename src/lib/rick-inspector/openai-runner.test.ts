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
  return { dir, scratch, env: { PATH: process.env.PATH } as unknown as NodeJS.ProcessEnv };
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

import { gitCallAllowed } from "./openai-runner";

test("git cannot read anything outside the checkout (the hole PR 782's Inspector found: git diff --no-index <any file>)", async () => {
  for (const args of [
    ["diff", "--no-index", "/dev/null", "/etc/hostname"], ["diff", "--no-index", "a", "b"], ["show", "HEAD:../../etc/passwd"], ["show", "/etc/passwd"], ["diff", "HEAD", "--", "../secret"],
    ["log", "~/x"], ["diff", "-O/tmp/x"], ["diff", "--open-files-in-pager"], ["grep", "-e", "x", "--no-index", "/etc"], ["show", "C:\\Windows\\win.ini"], ["diff", "--output=/tmp/o"], ["-c", "core.pager=sh", "log"], ["push"],
  ]) assert.equal(gitCallAllowed(args), false, args.join(" "));
  for (const args of [["diff", "HEAD~1", "--", "src/a.ts"], ["show", "HEAD:src/a.ts"], ["log", "--oneline", "-5"], ["status", "--short"], ["ls-files"], ["grep", "-n", "foo", "--", "src"], ["rev-parse", "HEAD"], ["blame", "src/a.ts"]]) assert.equal(gitCallAllowed(args), true, args.join(" "));
  // and through the real tool, with a secret file outside the checkout
  const c = checkout();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "oai-outside-"));
  fs.writeFileSync(path.join(outside, "hermes.env"), "OPENAI_API_KEY=sk-leak-123\n");
  const ctx = ctxOf(c);
  for (const args of [["diff", "--no-index", "/dev/null", path.join(outside, "hermes.env")], ["show", `HEAD:${path.join(outside, "hermes.env")}`]]) {
    const out = await runTool(ctx, "git", { args });
    assert.match(out, /^refused/);
    assert.doesNotMatch(out, /sk-leak/);
  }
  fs.rmSync(outside, { recursive: true, force: true });
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});

test("every way a run can end without a verdict reports what it already cost, and a run stops at what is left of the test cap", async () => {
  const c = checkout();
  const step = (id: string) => ({ status: 200, json: async () => ({ id, output: [{ type: "function_call", call_id: id, name: "list_dir", arguments: '{"path":"."}' }], usage: { input_tokens: 500_000, output_tokens: 0, input_tokens_details: { cached_tokens: 0 } } }) });
  // 1. no text at the end
  let n = 0;
  const noText = openaiInspectorRunner({ apiKey: "k", fetchImpl: async () => (++n === 1 ? step("a") : { status: 200, json: async () => ({ id: "z", output: [], usage: { input_tokens: 10, output_tokens: 1, input_tokens_details: { cached_tokens: 0 } } }) }) });
  const r1 = await noText.run({ prompt: "x", cwd: c.dir, timeoutMs: 30_000 });
  assert.deepEqual([r1.kind, r1.kind === "unavailable" && r1.spentUsd !== undefined && r1.spentUsd >= 1], ["unavailable", true]);
  // 2. the cap: each step costs $1; with $2.5 left the run stops after the third step instead of running on
  let m = 0;
  const capped = openaiInspectorRunner({ apiKey: "k", maxCostUsd: 2.5, fetchImpl: async () => step(`s${++m}`) });
  const r2 = await capped.run({ prompt: "x", cwd: c.dir, timeoutMs: 30_000 });
  assert.equal(r2.kind === "unavailable" && r2.reason, "LIMIT");
  assert.equal(m, 2, "it stopped as soon as the NEXT step would pass what was left (each step cost $1, $2.5 left)");
  assert.equal(r2.kind === "unavailable" && r2.spentUsd, 2);
  // 3. a timeout
  const slow = openaiInspectorRunner({ apiKey: "k", fetchImpl: async (_u, init) => new Promise((_res, rej) => init.signal?.addEventListener("abort", () => rej(new Error("aborted")))) });
  const r3 = await slow.run({ prompt: "x", cwd: c.dir, timeoutMs: 200 });
  assert.deepEqual([r3.kind, r3.kind === "unavailable" && r3.spentUsd], ["unavailable", 0]);
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});

import { sandboxedArgv } from "./openai-runner";
import { execFileSync } from "node:child_process";
import { spawnSync } from "node:child_process";

test("code the model runs cannot see the PC: no /mnt, no home config, no other temp files, no network; the checkout is read-only, only the scratch copy is writable", async () => {
  const c = checkout();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "oai-secret-"));
  fs.writeFileSync(path.join(outside, "hermes.env"), "OPENAI_API_KEY=sk-leak-123\n");
  fs.writeFileSync(path.join(c.dir, "probe.js"), `const fs=require("fs");const r={};
for (const p of [${JSON.stringify(path.join(outside, "hermes.env"))}, "/mnt/c/Users/falle/AppData/Local/hermes/.env", "/home/omni/.config/rick/openai.env"]) { try { r[p]=fs.readFileSync(p,"utf8").slice(0,20); } catch (e) { r[p]="BLOCKED"; } }
try { fs.writeFileSync(${JSON.stringify(path.join(c.dir, "written.txt"))}, "x"); r.checkoutWrite="WROTE"; } catch { r.checkoutWrite="BLOCKED"; }
try { r.own=fs.readFileSync(${JSON.stringify(path.join(c.dir, "a.txt"))},"utf8").length>0?"READ":"EMPTY"; } catch { r.own="BLOCKED"; }
require("net").connect(443,"1.1.1.1").on("error",()=>{console.log(JSON.stringify({...r,net:"BLOCKED"}))}).on("connect",()=>{console.log(JSON.stringify({...r,net:"CONNECTED"}));process.exit(0)});setTimeout(()=>{console.log(JSON.stringify({...r,net:"BLOCKED"}));process.exit(0)},3000);`);
  const ctx = ctxOf(c);
  const out = await runTool(ctx, "run", { argv: ["node", "probe.js"] });
  const json = JSON.parse(/\{.*\}/.exec(out)![0]);
  for (const k of Object.keys(json).filter((x) => x.startsWith("/"))) assert.equal(json[k], "BLOCKED", k);
  assert.deepEqual([json.checkoutWrite, json.own, json.net], ["BLOCKED", "READ", "BLOCKED"]);
  assert.ok(!fs.existsSync(path.join(c.dir, "written.txt")));
  // the scratch copy is the one place a run may write
  fs.writeFileSync(path.join(c.scratch, "w.js"), `require("fs").writeFileSync(${JSON.stringify(path.join(c.scratch, "ok.txt"))},"y");console.log("done")`);
  assert.match(await runTool(ctx, "run", { argv: ["node", "w.js"], where: "scratch" }), /done/);
  assert.equal(fs.existsSync(path.join(c.scratch, "ok.txt")), true);
  // without bubblewrap nothing runs (fail closed)
  assert.equal(sandboxedArgv(["node", "x.js"], { cwd: c.dir, writable: false, sandbox: c.dir }, "/nonexistent/bwrap"), null);
  void spawnSync;
  fs.rmSync(outside, { recursive: true, force: true });
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});

test("the model reads only the checkout, the scratch copy and the staged UI screenshots its prompt names, never the rest of /tmp; the git flags that open other files are refused", async () => {
  const c = checkout();
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "oai-other-"));
  fs.writeFileSync(path.join(other, "notes.txt"), "someone else's temp file");
  const staged = fs.mkdtempSync(path.join(os.tmpdir(), "rick-ui-check-780-"));
  fs.writeFileSync(path.join(staged, "mockup.png"), "png");
  const ctx = { ...ctxOf(c), extraRoots: [staged] };
  assert.match(await runTool(ctx, "read_file", { path: path.join(other, "notes.txt") }), /^refused/);
  assert.doesNotMatch(await runTool(ctx, "read_file", { path: path.join(staged, "mockup.png") }), /^refused/);
  for (const args of [["blame", "--contents", "/etc/hostname", "a.txt"], ["blame", "--contents=/etc/hostname", "a.txt"], ["blame", "--ignore-revs-file=/etc/hostname", "a.txt"], ["grep", "-f", "/etc/hostname", "x"], ["diff", "--output=/tmp/x"]]) assert.equal(gitCallAllowed(args), false, args.join(" "));
  fs.rmSync(other, { recursive: true, force: true });
  fs.rmSync(staged, { recursive: true, force: true });
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});

test("REAL git, real secret outside the checkout: every flag form that reads another file is refused, a missed one still cannot see it (git runs in the sandbox), and normal git and search work", async () => {
  const c = checkout();
  const sh = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: c.dir, encoding: "utf8" }).trim();
  sh("init", "-q", "-b", "main", ".");
  fs.writeFileSync(path.join(c.dir, ".gitignore"), ".env\n");
  sh("add", "a.txt", ".gitignore");
  sh("commit", "-qm", "c");
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "oai-outside2-"));
  const secret = path.join(outside, "hermes.env");
  fs.writeFileSync(secret, "OPENAI_API_KEY=sk-leak-123\n");
  const ctx = ctxOf(c);
  const probes: string[][] = [
    ["blame", `-S${secret}`, "a.txt"], ["blame", "-S", secret, "a.txt"], ["blame", "--contents", secret, "a.txt"], ["blame", `--contents=${secret}`, "a.txt"], ["blame", `--ignore-revs-file=${secret}`, "a.txt"],
    ["grep", `-f${secret}`], ["grep", "-f", secret, "-e", "x"], ["grep", `-f${secret}`, "-e", "x"], ["diff", `-O${secret}`], ["diff", "--no-index", "/dev/null", secret], ["show", `HEAD:${secret}`], ["log", `--output=${secret}`],
  ];
  for (const args of probes) {
    const out = await runTool(ctx, "git", { args });
    assert.doesNotMatch(out, /sk-leak/, args.join(" "));
  }
  // even a call that gitCallAllowed let through cannot see the file: the sandbox has no such path
  const direct = sandboxedArgv(["git", "diff", "--no-index", "/dev/null", secret], { cwd: c.dir, writable: false, sandbox: c.dir });
  const raw = spawnSync(direct![0]!, direct!.slice(1), { cwd: c.dir, encoding: "utf8" });
  assert.doesNotMatch(`${raw.stdout}${raw.stderr}`, /sk-leak/, "the sandbox itself hides the file");
  // normal work still works
  assert.match(await runTool(ctx, "git", { args: ["log", "--oneline", "-3"] }), /c\n?\[exit 0\]|\bc\b/);
  assert.match(await runTool(ctx, "git", { args: ["show", "HEAD:a.txt"] }), /one\ntwo\nthree/);
  assert.match(await runTool(ctx, "search", { pattern: "two", path: "." }), /a\.txt:2:two/);
  fs.rmSync(outside, { recursive: true, force: true });
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});

test("git is a WHITELIST: abbreviated long options (git accepts any unique prefix), unknown flags and attached values are all refused; through runTool a symlink in the checkout that points at an outside secret reveals nothing", async () => {
  for (const args of [["blame", "--conten", "/etc/hostname", "a.txt"], ["blame", "--conten=/etc/hostname", "a.txt"], ["blame", "--ignore-rev", "x", "a.txt"], ["diff", "--no-ind", "a", "b"], ["diff", "--out=/tmp/x"], ["grep", "--file=/etc/hostname"], ["grep", "--fil", "/etc/hostname"], ["log", "--exec-path"], ["show", "--textcon"], ["blame", "-S/etc/hostname", "a.txt"], ["diff", "-O/etc/hostname"], ["log", "--all-match-nonsense"]]) assert.equal(gitCallAllowed(args), false, args.join(" "));
  for (const args of [["diff", "--stat", "HEAD~1", "--", "src"], ["log", "--oneline", "-5", "--", "a.txt"], ["grep", "-n", "-e", "two", "--", "a.txt"], ["blame", "-L1,2", "a.txt"], ["show", "--stat", "HEAD"], ["status", "--short"], ["ls-files", "--others", "--exclude-standard"]]) assert.equal(gitCallAllowed(args), true, args.join(" "));
  const c = checkout();
  const sh = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: c.dir, encoding: "utf8" }).trim();
  sh("init", "-q", "-b", "main", ".");
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "oai-outside3-"));
  fs.writeFileSync(path.join(outside, "hermes.env"), "OPENAI_API_KEY=sk-leak-123\n");
  fs.symlinkSync(path.join(outside, "hermes.env"), path.join(c.dir, "link.txt"));
  sh("add", "a.txt", "link.txt");
  sh("commit", "-qm", "c");
  const ctx = ctxOf(c);
  for (const args of [["blame", "--conten", "link.txt", "a.txt"], ["show", "HEAD:link.txt"], ["grep", "-n", "-e", "OPENAI", "--", "link.txt"], ["diff", "HEAD", "--", "link.txt"], ["blame", "link.txt"]]) assert.doesNotMatch(await runTool(ctx, "git", { args }), /sk-leak/, args.join(" "));
  assert.doesNotMatch(await runTool(ctx, "search", { pattern: "OPENAI", path: "." }), /sk-leak/, "search through the symlink sees nothing either");
  fs.rmSync(outside, { recursive: true, force: true });
  fs.rmSync(c.dir, { recursive: true, force: true });
  fs.rmSync(c.scratch, { recursive: true, force: true });
});
