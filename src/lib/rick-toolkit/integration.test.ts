import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { chunkMarkdown, defaultKnowledgeFiles, evalsCrossCheck, indexKnowledge, readTrace, resetMockMemory, routeWithToolkit, searchKnowledge } from "./index";

const repoRoot = process.cwd();
const REQ = { taskType: "routine" as const, promptTokens: 1000, localContextWindow: 32000 };

function modelServer(): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const s = http.createServer((_req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ data: [{ id: "Qwen/Qwen3-32B" }] }));
    });
    s.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${(s.address() as AddressInfo).port}/v1`, close: () => new Promise((r) => s.close(() => r())) }));
  });
}

test("routing: a live local model server means local by default; no server means the cloud (NO_LOCAL)", async () => {
  const s = await modelServer();
  try {
    const live = await routeWithToolkit(REQ, { repoRoot, baseUrl: s.url });
    assert.equal(live.health.available, true);
    assert.equal(live.decision.provider, "local");
    assert.equal(live.decision.reason, "LOCAL_DEFAULT");
  } finally {
    await s.close();
  }
  const dead = await routeWithToolkit(REQ, { repoRoot, baseUrl: "http://127.0.0.1:9/v1", timeoutMs: 400 });
  assert.equal(dead.health.available, false);
  assert.equal(dead.decision.provider, "claude");
  assert.equal(dead.decision.reason, "NO_LOCAL");
  assert.match(dead.logLine, /routine -> claude \(NO_LOCAL\)/);
});

test("routing: every decision can be traced, redacted, one JSON line per job", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rick-wire-"));
  try {
    const now = new Date("2026-10-16T12:00:00Z");
    await routeWithToolkit({ ...REQ, taskType: "security" }, { repoRoot, baseUrl: "http://127.0.0.1:9/v1", timeoutMs: 300, hermesHome: home, jobId: "wj_test", now });
    const recs = readTrace(home, "2026-10-16");
    assert.equal(recs.length, 1);
    assert.equal(recs[0].event, "route");
    assert.equal(recs[0].detail?.reason, "NO_LOCAL");
    assert.equal(recs[0].detail?.localAvailable, false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a public model URL is not 'available' (prompts never leave), so routing falls back to the cloud", async () => {
  const r = await routeWithToolkit(REQ, { repoRoot, baseUrl: "https://api.openai.com/v1" });
  assert.equal(r.health.available, false);
  assert.equal(r.decision.reason, "NO_LOCAL");
});

test("evals cross-check: the toolkit engine and Rick's in-repo graders agree on the golden cases", () => {
  const r = evalsCrossCheck({ repoRoot });
  assert.equal(r.builtinOk, true);
  assert.equal(r.toolkit.ok, true, JSON.stringify(r.toolkit.failed));
  assert.equal(r.agree, true);
  assert.ok(r.builtinCases >= 8);
});

test("markdown chunking splits at headings, caps length, and ids are stable", () => {
  const md = "# A\nintro\n\n## B\n" + "x".repeat(40) + "\n\n## C\nend";
  const a = chunkMarkdown("n.md", md, 30);
  assert.ok(a.length >= 4);
  assert.ok(a.every((c) => c.text.length <= 30 && c.source === "n.md"));
  assert.deepEqual(chunkMarkdown("n.md", md, 30).map((c) => c.id), a.map((c) => c.id));
});

test("knowledge index (mock memory): finds the right note and never writes to the source files", () => {
  resetMockMemory();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-know-"));
  try {
    const f = path.join(dir, "skill.md");
    fs.writeFileSync(f, "# Etsy\nListings need file formats in the title.\n\n# Merging\nNever merge a pull request without an approved gate.\n");
    const before = fs.statSync(f).mtimeMs;
    const content = fs.readFileSync(f, "utf8");
    const r = indexKnowledge({ files: [f], repoRoot, mock: true });
    assert.deepEqual(r, { files: 1, chunks: 2 });
    assert.match(searchKnowledge("which gate approves a merge", 1, { repoRoot, mock: true })[0].text, /approved gate/);
    assert.equal(fs.statSync(f).mtimeMs, before);
    assert.equal(fs.readFileSync(f, "utf8"), content);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const memPy = path.join(os.homedir(), ".rick-toolkit/venvs/memory/bin/python");
test("real: Rick's own lessons and skills notes are indexed read-only into Chroma and searched", { skip: !fs.existsSync(memPy) || defaultKnowledgeFiles(repoRoot).length === 0, timeout: 300_000 }, () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-know-db-"));
  try {
    const files = defaultKnowledgeFiles(repoRoot);
    const r = indexKnowledge({ repoRoot, dataDir });
    assert.equal(r.files, files.length);
    assert.ok(r.chunks >= files.length);
    const hits = searchKnowledge("promptfoo rick-evals golden cases fixed test sets", 3, { repoRoot, dataDir });
    assert.ok(hits.length > 0);
    assert.ok(hits.some((h) => /eval/i.test(h.text)), "an eval note should come back");
    // read only: the working tree has no changes
    assert.equal(execFileSync("git", ["status", "--porcelain", "--", "lessons", "RickVault"], { cwd: repoRoot }).toString().trim(), "");
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
