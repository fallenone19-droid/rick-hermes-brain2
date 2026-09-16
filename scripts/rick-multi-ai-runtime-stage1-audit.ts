#!/usr/bin/env npx tsx
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

const smoke = spawnSync(
  "npx",
  ["tsx", "scripts/rick-multi-ai-runtime-stage1-smoke.ts"],
  { stdio: "inherit" },
);
assert.equal(smoke.status, 0);
assert.ok(existsSync("src/lib/rick-multi-ai-runtime/index.ts"));
assert.ok(
  existsSync(".hermes/development/stages/rick-multi-ai-runtime-stage1.json"),
);
assert.equal(BUSINESS_OPERATIONS_GATE, true);
assert.ok(!existsSync("src/lib/rick-business-operations-gate"));
console.log("MULTI_AI_RUNTIME STAGE 1: PASS");
console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
console.log("AUTHORITY EXPANSION: NO");
console.log("\nok  rick-multi-ai-runtime-stage1 audit PASS");
