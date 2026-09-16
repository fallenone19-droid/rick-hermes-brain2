#!/usr/bin/env npx tsx
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

const r = spawnSync(
  "npx",
  ["tsx", "scripts/rick-agent-collaboration-stage1-smoke.ts"],
  { stdio: "inherit" },
);
assert.equal(r.status, 0);
assert.equal(BUSINESS_OPERATIONS_GATE, true);
console.log("AGENT COLLABORATION STAGE 1: REGISTRATION AUDIT PASS");
console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
console.log("\nok  rick-agent-collaboration-stage1 audit PASS");
