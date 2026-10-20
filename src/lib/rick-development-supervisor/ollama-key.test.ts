/**
 * The Supervisor's Ollama provider needs OLLAMA_API_KEY in the doctor's environment. Michael (2026-10-20): use the key Hermes already has, which sits in the Hermes folder's .env file.
 * The REAL doctor (`--supervisor-provider-check`) is run with a temporary Hermes folder and a stand-in for the Ollama address (RICK_SUPERVISOR_OLLAMA_URL), so no outside call is made.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");

async function standIn(): Promise<{ url: string; seen: string[]; close: () => Promise<void> }> {
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    seen.push(String(req.headers.authorization ?? ""));
    req.resume();
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ choices: [{ message: { content: '{"ok": true}' } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  return { url: `http://127.0.0.1:${port}/v1/chat/completions`, seen, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

function check(hermes: string, url: string, extraEnv: Record<string, string> = {}): Promise<string> {
  return new Promise((resolve) => {
    const child = spawn(path.join(REPO_ROOT, "node_modules", ".bin", "tsx"), ["--tsconfig", path.join(REPO_ROOT, "tsconfig.json"), path.join(REPO_ROOT, "scripts", "rick-loop-doctor.mts"), "--supervisor-provider-check"], {
      cwd: hermes,
      env: { PATH: "/usr/bin:/bin", HOME: hermes, HERMES_HOME: hermes, RICK_SUPERVISOR_OLLAMA_URL: url, ...extraEnv } as unknown as NodeJS.ProcessEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", () => resolve(out));
  });
}

const home = (envText: string | null) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ollama-key-"));
  fs.writeFileSync(path.join(dir, "RICK_SUPERVISOR_PROVIDER.json"), JSON.stringify({ order: ["ollama"] }));
  if (envText !== null) fs.writeFileSync(path.join(dir, ".env"), envText);
  return dir;
};
const ollamaLine = (out: string) => out.split("\n").find((l) => l.startsWith("ollama:")) ?? "(no ollama line)";

test("the doctor passes the Ollama key from the Hermes .env file to the Supervisor's Ollama provider: the request carries it, the output never shows it", { timeout: 300_000 }, async () => {
  const fake = `test-${Math.random().toString(36).slice(2)}-${Date.now()}`;
  const hermes = home(`CURSOR_API_KEY=other\nOLLAMA_API_KEY="${fake}"\n`);
  const s = await standIn();
  try {
    const out = await check(hermes, s.url);
    assert.match(ollamaLine(out), /^ollama: WORKS/, out.slice(-600));
    assert.deepEqual(s.seen, [`Bearer ${fake}`], "exactly one request, with the key from the .env file");
    assert.ok(!out.includes(fake), "the key is never printed");
  } finally {
    await s.close();
    fs.rmSync(hermes, { recursive: true, force: true });
  }
});

test("without the key in the .env file (or without a .env file) the Ollama provider is not set up and no request is made; a key already in the environment is not replaced by the file's", { timeout: 400_000 }, async () => {
  const s = await standIn();
  const dirs = [home("CURSOR_API_KEY=other\n"), home(null), home('OLLAMA_API_KEY="from-the-file"\n')];
  try {
    for (const hermes of dirs.slice(0, 2)) assert.match(ollamaLine(await check(hermes, s.url)), /^ollama: FAILED NOT_CONFIGURED/);
    assert.deepEqual(s.seen, [], "no request without a key");
    const out = await check(dirs[2]!, s.url, { OLLAMA_API_KEY: "from-the-environment" });
    assert.match(ollamaLine(out), /^ollama: WORKS/);
    assert.deepEqual(s.seen, ["Bearer from-the-environment"], "the environment's key wins");
  } finally {
    await s.close();
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("a custom Ollama address is used only when it is an http(s) address", () => {
  const { ollamaChatUrl, OLLAMA_CHAT_URL } = require("./supervisor-providers") as typeof import("./supervisor-providers");
  assert.equal(ollamaChatUrl({}), OLLAMA_CHAT_URL);
  assert.equal(ollamaChatUrl({ RICK_SUPERVISOR_OLLAMA_URL: "http://127.0.0.1:9/x" }), "http://127.0.0.1:9/x");
  assert.equal(ollamaChatUrl({ RICK_SUPERVISOR_OLLAMA_URL: "file:///etc/passwd" }), OLLAMA_CHAT_URL);
  assert.equal(ollamaChatUrl({ RICK_SUPERVISOR_OLLAMA_URL: "  " }), OLLAMA_CHAT_URL);
});
