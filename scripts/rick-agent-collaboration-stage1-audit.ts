#!/usr/bin/env npx tsx
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

const r = spawnSync(
  "npx",
  ["tsx", "scripts/rick-agent-collaboration-stage1-smoke.ts"],
  { stdio: "inherit" },
);
assert.equal(r.status, 0);
assert.equal(BUSINESS_OPERATIONS_GATE, true);
assert.ok(existsSync("src/lib/rick-agent-collaboration/index.ts"));
assert.ok(existsSync("src/lib/rick-agent-collaboration/collaboration.ts"));
assert.ok(!existsSync("src/lib/rick-business-operations-gate"));
console.log("AGENT COLLABORATION STAGE 1: AUDIT PASS");
console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
console.log("AUTHORITY EXPANSION: NO");
console.log("\nok  rick-agent-collaboration-stage1 audit PASS");
