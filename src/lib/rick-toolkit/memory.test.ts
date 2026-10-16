import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildStatusRows, loadToolkitConfig, memoryCount, memorySearch, memoryStore, readTrace, redact, resetMockMemory, trace } from "./index";
import { scanPythonVenv } from "./license-scan";

const repoRoot = process.cwd();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rick-mem-"));
const ITEMS = [
  { id: "a", text: "Never merge a pull request without an approved gate" },
  { id: "b", text: "Etsy listings need file formats in the title" },
  { id: "c", text: "Cursor credits expire on October 20" },
];

test("mock memory stores, upserts and finds the closest item", () => {
  resetMockMemory();
  memoryStore(ITEMS, { repoRoot, mock: true });
  memoryStore([{ id: "a", text: "Never merge a pull request without an approved gate" }], { repoRoot, mock: true });
  assert.equal(memoryCount({ repoRoot, mock: true }), 3);
  const r = memorySearch("which gate approves a merge", 2, { repoRoot, mock: true });
  assert.equal(r.mock, true);
  assert.equal(r.hits[0].id, "a");
});

test("bad input is refused", () => {
  assert.throws(() => memoryStore([{ id: "", text: "x" }], { repoRoot, mock: true }), /bad_item/);
  assert.throws(() => memorySearch("  ", 3, { repoRoot, mock: true }), /empty_query/);
});

test("Qdrant and Langfuse are framework-only (unavailable), and trace refuses a non-wired engine", () => {
  const caps = loadToolkitConfig(repoRoot).capabilities;
  assert.match(caps["rick-memory"]!.engines.qdrant.unavailable ?? "", /framework only/);
  assert.match(caps["rick-trace"]!.engines.langfuse.unavailable ?? "", /Docker/);
  const rows = buildStatusRows(loadToolkitConfig(repoRoot), { repoRoot, gpu: false });
  assert.equal(rows.find((r) => r.capability === "rick-trace")?.state, "installed");
});

test("trace writes redacted JSONL lines under rick-toolkit/trace", () => {
  const dir = tmp();
  try {
    const now = new Date("2026-10-16T12:00:00Z");
    trace({ jobId: "wj_1", event: "tool_call", detail: { note: "used api_key=abc123SECRET and sk-abcdefghijkl", n: 3 } }, { hermesHome: dir, repoRoot, now });
    trace({ jobId: "wj_1", event: "finished" }, { hermesHome: dir, repoRoot, now });
    const recs = readTrace(dir, "2026-10-16");
    assert.equal(recs.length, 2);
    assert.doesNotMatch(JSON.stringify(recs), /abc123SECRET|sk-abcdefghijkl/);
    assert.match(JSON.stringify(recs[0]), /\[redacted\]/);
    assert.equal(recs[0].detail?.n, 3);
    assert.throws(() => trace({ jobId: "", event: "x" }, { hermesHome: dir, repoRoot }), /bad_event/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("redact leaves ordinary text alone", () => {
  assert.equal(redact("job finished in 3 steps"), "job finished in 3 steps");
});

const py = path.join(os.homedir(), ".rick-toolkit/venvs/memory/bin/python");
test("real Chroma: store, persist across processes, search", { skip: !fs.existsSync(py), timeout: 300_000 }, () => {
  const dir = tmp();
  try {
    const o = { repoRoot, dataDir: dir, collection: "unit" };
    assert.equal(memoryStore(ITEMS, o).stored, 3);
    assert.equal(memoryCount(o), 3); // a second process reads what the first wrote
    const r = memorySearch("which gate approves a merge", 2, o);
    assert.equal(r.mock, false);
    assert.equal(r.hits[0].id, "a");
    assert.equal(r.hits.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test("the memory venv has no copyleft package", { skip: !fs.existsSync(py) }, () => {
  assert.deepEqual(scanPythonVenv(py, repoRoot), []);
});
