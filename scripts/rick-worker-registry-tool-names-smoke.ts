#!/usr/bin/env npx tsx
/**
 * NS-P49: worker registry allowedTools must resolve to real tool names in tools.ts.
 * Ordinary metadata hygiene — no new capabilities.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { DEFAULT_WORKERS } from "../src/lib/rick-workers/registry";

const toolsSrc = fs.readFileSync("src/lib/rick-core/tools.ts", "utf8");
const toolNames = new Set(
  [...toolsSrc.matchAll(/\bname:\s*"([a-z0-9_]+)"/g)].map((m) => m[1]),
);
assert.ok(toolNames.size > 50, `expected many tools, got ${toolNames.size}`);
assert.ok(toolNames.has("trend_analyze"));
assert.ok(toolNames.has("vault_propose_write"));
assert.equal(toolNames.has("trend_run"), false);
assert.equal(toolNames.has("vault_write"), false);
console.log(`ok  tools.ts catalog size=${toolNames.size}`);

const stale: string[] = [];
for (const w of DEFAULT_WORKERS) {
  for (const t of w.allowedTools) {
    if (!toolNames.has(t)) stale.push(`${w.id}:${t}`);
  }
}
assert.equal(
  stale.length,
  0,
  `allowedTools missing from tools.ts: ${stale.join(", ")}`,
);
console.log("ok  all DEFAULT_WORKERS.allowedTools ⊆ tools.ts names");

const research = DEFAULT_WORKERS.find((w) => w.id.includes("research") || w.type === "RESEARCH");
assert.ok(research);
assert.ok(research!.allowedTools.includes("trend_analyze"));
assert.equal(research!.allowedTools.includes("trend_run"), false);
console.log("ok  research worker uses trend_analyze");

const writer = DEFAULT_WORKERS.find((w) => w.type === "WRITING");
assert.ok(writer);
assert.ok(writer!.allowedTools.includes("vault_propose_write"));
assert.equal(writer!.allowedTools.includes("vault_write"), false);
console.log("ok  writing worker uses vault_propose_write");

console.log("\n=== worker registry tool-name hygiene PASS ===");
