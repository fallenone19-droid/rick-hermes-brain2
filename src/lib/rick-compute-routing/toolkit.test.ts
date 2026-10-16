import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { classifyLicense } from "../rick-asset-library/license-policy";

const toolkit = JSON.parse(fs.readFileSync(path.join(process.cwd(), "rick", "open-source-toolkit", "TOOLKIT.json"), "utf8")) as {
  items: { id: string; license: string; verifiedFrom: string; checkedOn: string; status: string; avoidPaths?: string[]; order: number }[];
};

test("every toolkit entry is under an allowed license, with a source and a date", () => {
  assert.ok(toolkit.items.length >= 25);
  const ids = new Set<string>();
  for (const t of toolkit.items) {
    assert.equal(classifyLicense(t.license), "allowed", `${t.id}: ${t.license}`);
    assert.match(t.verifiedFrom, /LICENSE|card/i, t.id);
    assert.match(t.checkedOn, /^2026-/, t.id);
    assert.ok(!ids.has(t.id), `duplicate ${t.id}`);
    ids.add(t.id);
  }
});

test("Michael's order: evals first, then voices, then local coding workers", () => {
  const first = (n: number) => toolkit.items.filter((t) => t.order === n).map((t) => t.id);
  assert.deepEqual(first(1), ["promptfoo", "deepeval"]);
  assert.deepEqual(first(2), ["kokoro-82m", "chatterbox", "faster-whisper"]);
  assert.deepEqual(first(3), ["openhands", "aider", "cline", "qwen3-coder-30b-a3b"]);
});

test("tools with a license trap record the folders that must not be used", () => {
  const avoid = (id: string) => toolkit.items.find((t) => t.id === id)?.avoidPaths ?? [];
  assert.deepEqual(avoid("unsloth"), ["studio/"]);
  assert.deepEqual(avoid("axolotl"), ["src/axolotl/integrations/"]);
  assert.ok(avoid("langfuse").includes("ee/"));
});

test("nothing in the toolkit is marked installed", () => {
  for (const t of toolkit.items) assert.doesNotMatch(t.status, /^installed/, t.id);
});
