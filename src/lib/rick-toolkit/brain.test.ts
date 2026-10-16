import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { brainChat, brainHealth, buildStatusRows, checkBrainUrl, loadToolkitConfig } from "./index";

const repoRoot = process.cwd();

function server(handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => handler(req, body, res));
    });
    s.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${(s.address() as AddressInfo).port}/v1`, close: () => new Promise((r) => s.close(() => r())) }));
  });
}

test("URL policy: only this machine or a private network", () => {
  assert.equal(checkBrainUrl("http://127.0.0.1:8000/v1").ok, true);
  assert.equal(checkBrainUrl("http://192.168.1.20:11434/v1").ok, true);
  assert.equal(checkBrainUrl("http://localhost:8000/v1").ok, true);
  for (const bad of ["https://api.openai.com/v1", "http://example.com/v1", "ftp://127.0.0.1", "http://u:p@127.0.0.1/v1", "nope"]) assert.equal(checkBrainUrl(bad).ok, false, bad);
});

test("mock chat answers without a server", async () => {
  const r = await brainChat({ messages: [{ role: "user", content: "hi" }], repoRoot, mock: true });
  assert.equal(r.mock, true);
  assert.equal(r.engine, "vllm");
  await assert.rejects(brainChat({ messages: [], repoRoot, mock: true }), /bad_messages/);
});

test("a public URL is refused for chat and reported unavailable for health", async () => {
  await assert.rejects(brainChat({ messages: [{ role: "user", content: "x" }], repoRoot, baseUrl: "https://api.openai.com/v1" }), /url_refused:not_a_local_host/);
  const h = await brainHealth({ repoRoot, baseUrl: "https://api.openai.com/v1" });
  assert.equal(h.available, false);
  assert.match(h.reason ?? "", /url_refused/);
});

test("real client against a local OpenAI-style server: health lists models, chat returns the reply and sends the right body", async () => {
  let seen: { path?: string; body?: Record<string, unknown> } = {};
  const s = await server((req, body, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "Qwen/Qwen3-32B" }] }));
    seen = { path: req.url, body: JSON.parse(body) };
    res.end(JSON.stringify({ choices: [{ message: { content: "hello from the brain" } }] }));
  });
  try {
    const h = await brainHealth({ repoRoot, baseUrl: s.url });
    assert.equal(h.available, true);
    assert.deepEqual(h.models, ["Qwen/Qwen3-32B"]);
    const r = await brainChat({ messages: [{ role: "user", content: "say hi" }], repoRoot, baseUrl: s.url, maxTokens: 16 });
    assert.equal(r.text, "hello from the brain");
    assert.equal(r.mock, false);
    assert.equal(seen.path, "/v1/chat/completions");
    assert.equal(seen.body?.model, "Qwen/Qwen3-32B");
    assert.equal(seen.body?.max_tokens, 16);
    assert.equal(seen.body?.stream, false);
  } finally {
    await s.close();
  }
});

test("server errors and a dead server do not throw from health, and chat reports the status", async () => {
  const s = await server((_req, _b, res) => {
    res.statusCode = 503;
    res.end("{}");
  });
  try {
    assert.deepEqual((await brainHealth({ repoRoot, baseUrl: s.url })).reason, "http_503");
    await assert.rejects(brainChat({ messages: [{ role: "user", content: "x" }], repoRoot, baseUrl: s.url }), /http_503/);
  } finally {
    await s.close();
  }
  const dead = await brainHealth({ repoRoot, baseUrl: "http://127.0.0.1:9/v1", timeoutMs: 500 });
  assert.equal(dead.available, false);
});

test("brain config: vLLM main, Ollama and ExLlamaV2 fallbacks, Qwen3 models, status row waits for the GPU", () => {
  const cap = loadToolkitConfig(repoRoot).capabilities["rick-brain"]!;
  assert.equal(cap.engine, "vllm");
  assert.deepEqual(cap.fallback, ["ollama", "exllamav2"]);
  assert.match(cap.settings!.model, /Qwen3-32B/);
  assert.match(cap.settings!.altModel, /Qwen3-30B-A3B/);
  assert.equal(buildStatusRows(loadToolkitConfig(repoRoot), { repoRoot, gpu: false }).find((r) => r.capability === "rick-brain")?.state, "waiting_for_gpu");
});
