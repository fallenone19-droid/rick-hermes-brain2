#!/usr/bin/env npx tsx
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

const r = spawnSync(
  "npx",
  [
    "tsx",
    "scripts/rick-control-center-stage3-task-command-live-execution-smoke.ts",
  ],
  { stdio: "inherit" },
);
assert.equal(r.status, 0);
assert.equal(BUSINESS_OPERATIONS_GATE, true);
console.log("CONTROL CENTER STAGE 3: REGISTRATION AUDIT PASS");
console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
console.log(
  "\nok  rick-control-center-stage3-task-command-live-execution audit PASS",
);
