#!/usr/bin/env npx tsx
/**
 * NS-P50: consequence registry must use real tools.ts names for vault write.
 * Ordinary metadata hygiene — no authority expansion.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { getToolConsequenceDescriptor } from "../src/lib/rick-autonomy/consequence";

const toolsSrc = fs.readFileSync("src/lib/rick-core/tools.ts", "utf8");
const toolNames = new Set(
  [...toolsSrc.matchAll(/\bname:\s*"([a-z0-9_]+)"/g)].map((m) => m[1]),
);
assert.ok(toolNames.has("vault_propose_write"));
assert.equal(toolNames.has("vault_write"), false);
console.log("ok  tools.ts has vault_propose_write, not vault_write");

const propose = getToolConsequenceDescriptor("vault_propose_write");
assert.equal(propose.name, "vault_propose_write");
assert.equal(propose.consequence, "LOCAL_REVERSIBLE_WRITE");
assert.equal(propose.semantics, "PLAN");
console.log("ok  vault_propose_write → LOCAL_REVERSIBLE_WRITE / PLAN");

const stale = getToolConsequenceDescriptor("vault_write");
assert.equal(
  stale.consequence,
  "UNKNOWN",
  "stale vault_write must fail closed (no exact registry / domain default)",
);
console.log("ok  vault_write → UNKNOWN (fail closed)");

const consSrc = fs.readFileSync("src/lib/rick-autonomy/consequence.ts", "utf8");
assert.equal(
  /\bvault_write:\s*\{/.test(consSrc),
  false,
  "registry must not declare vault_write key",
);
assert.ok(
  /\bvault_propose_write:\s*\{/.test(consSrc),
  "registry must declare vault_propose_write key",
);
assert.equal(
  /\|vault_write\|/.test(consSrc),
  false,
  "domain prefix heuristic must not list vault_write",
);
assert.ok(
  /\|vault_propose_write\|/.test(consSrc),
  "domain prefix heuristic must list vault_propose_write",
);
console.log("ok  source uses vault_propose_write only");

console.log("\n=== consequence tool-name hygiene PASS ===");
