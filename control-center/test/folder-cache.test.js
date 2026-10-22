/**
 * The shared folder cache: a second read within the window costs no file reads; a new, removed or changed file is seen; a
 * writer's invalidation is immediate; the parsed big file is re-parsed only when it changes.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { folderSizeCached, invalidateFolderCache, readFileParsedCached, readJsonFolderCached, unreadableJsonFiles } from "../lib/folder-cache.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function dir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "folder-cache-"));
  fs.writeFileSync(path.join(d, "a.json"), JSON.stringify({ id: "a", status: "PENDING" }));
  fs.writeFileSync(path.join(d, "b.json"), JSON.stringify({ id: "b", status: "APPROVED" }));
  fs.writeFileSync(path.join(d, "notes.txt"), "not json");
  fs.writeFileSync(path.join(d, "bad.json"), "{ not json");
  return d;
}
/** Count every file operation the cache makes during one call (reads, stats and listings), by wrapping fs for that call. */
function countReads(fn) {
  const real = { readFileSync: fs.readFileSync, statSync: fs.statSync, readdirSync: fs.readdirSync };
  const n = { readFileSync: 0, statSync: 0, readdirSync: 0 };
  for (const k of Object.keys(real)) fs[k] = function counted(...a) { n[k] += 1; return real[k].apply(this, a); };
  try { return { value: fn(), reads: n.readFileSync, stats: n.statSync, listings: n.readdirSync }; } finally { Object.assign(fs, real); }
}

test("a folder is read once, then served from memory within the window; unreadable files are skipped", () => {
  const d = dir();
  const first = readJsonFolderCached(d);
  assert.deepEqual(first.map((r) => r.json.id).sort(), ["a", "b"]);
  const again = countReads(() => readJsonFolderCached(d));
  assert.equal(again.reads, 0, "no file read the second time");
  assert.equal(again.stats, 1, "only the folder itself is looked at inside the window, not every file");
  assert.equal(again.listings, 1);
  assert.deepEqual(again.value.map((r) => r.name).sort(), ["a.json", "b.json"]);
  assert.deepEqual(readJsonFolderCached(d, { filter: (n) => n.startsWith("b") }).map((r) => r.name), ["b.json"]);
  assert.deepEqual(unreadableJsonFiles(d), ["bad.json"], "the file that is not JSON is named, not hidden");
  assert.deepEqual(unreadableJsonFiles(path.join(d, "missing")), []);
});

test("a new file, a removed file and a rewrite are seen: at once when the folder changed, otherwise after the window", async () => {
  const d = dir();
  readJsonFolderCached(d);
  await sleep(20);
  fs.writeFileSync(path.join(d, "c.json"), JSON.stringify({ id: "c" }));
  assert.ok(readJsonFolderCached(d).some((r) => r.json.id === "c"), "a created file changes the folder's time and is seen at once");
  fs.rmSync(path.join(d, "a.json"));
  assert.ok(!readJsonFolderCached(d).some((r) => r.json.id === "a"), "a removed file is gone at once");
  // An in-place rewrite does not change the folder's time: it is seen after the window, or at once after invalidation.
  fs.writeFileSync(path.join(d, "b.json"), JSON.stringify({ id: "b", status: "CONSUMED" }));
  const within = readJsonFolderCached(d, { ttlMs: 60_000 }).find((r) => r.json.id === "b");
  assert.equal(within.json.status, "APPROVED", "still the remembered content inside the window");
  invalidateFolderCache(d);
  assert.equal(readJsonFolderCached(d).find((r) => r.json.id === "b").json.status, "CONSUMED", "fresh after the writer's invalidation");
  fs.writeFileSync(path.join(d, "b.json"), JSON.stringify({ id: "b", status: "STALE" }));
  assert.equal(readJsonFolderCached(d, { ttlMs: 0 }).find((r) => r.json.id === "b").json.status, "STALE", "a zero window always checks the files");
  assert.deepEqual(readJsonFolderCached(path.join(d, "missing")), [], "a missing folder is empty, never an error");
});

test("folder size and a parsed big file are kept until they change", () => {
  const d = dir();
  const size = folderSizeCached(d);
  assert.equal(size.count, 3, "three json files (the bad one counts for size)");
  const counted = countReads(() => folderSizeCached(d));
  assert.equal(counted.reads, 0);
  assert.equal(counted.stats, 1, "the folder's time only; no per-file stat inside the window");
  const log = path.join(d, "usage.jsonl");
  fs.writeFileSync(log, '{"n":1}\n{"n":2}\n');
  let parses = 0;
  const parse = (text) => { parses += 1; return text ? text.split("\n").filter(Boolean).length : 0; };
  assert.equal(readFileParsedCached(log, parse), 2);
  assert.equal(readFileParsedCached(log, parse), 2);
  assert.equal(parses, 1, "parsed once while unchanged");
  fs.writeFileSync(log, '{"n":1}\n{"n":2}\n{"n":3}\n');
  assert.equal(readFileParsedCached(log, parse), 3);
  assert.equal(parses, 2);
  assert.equal(readFileParsedCached(path.join(d, "nope.jsonl"), parse), 0, "a missing file is parsed as nothing");
});
