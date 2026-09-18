#!/usr/bin/env npx tsx
/** NS-P47: Multi-Agent inventory refresh (read-only). */
import assert from "node:assert/strict";
import fs from "node:fs";

const inv = JSON.parse(
  fs.readFileSync(
    "rick/reviews/night-shift/MULTI_AGENT_SYSTEM_COMPLETION_INVENTORY.json",
    "utf8",
  ),
);
const md = fs.readFileSync(
  "rick/reviews/night-shift/MULTI_AGENT_SYSTEM_COMPLETION_INVENTORY.md",
  "utf8",
);

assert.equal(inv.IMPLEMENTATION_STARTED, "NO");
assert.equal(inv.STAGE_605_COMPLETE, false);
assert.equal(inv.STAGE_605_STATUS, "PARKED_HUMAN");
assert.equal(inv.TI_D6C_STATUS, "NOT_AUTHORIZED");

const ns = inv.modules.find((m: { root: string }) =>
  m.root.includes("rick-night-shift"),
);
assert.ok(ns);
assert.equal(ns.hasLeaseOwner, true);
assert.equal(ns.hasResumeBeforeSpawn, true);
assert.equal(ns.hasAuthorityGrant, false);
assert.equal(ns.fileCount, 14);
console.log("ok  night-shift inventory flags corrected");

assert.match(md, /IMPLEMENTATION NOT STARTED/);
assert.match(md, /worker-lease/);
assert.match(md, /reclaim_before_admit/);
assert.match(md, /\*\*N\*\*/);
assert.doesNotMatch(md, /No Multi-Agent System Completion implementation.*STARTED = YES/i);
console.log("ok  markdown inventory reflects lease + no authority grant");

assert.ok(
  (inv.correctionsThisRefresh || []).some((c: string) =>
    c.includes("hasAuthorityGrant true→false"),
  ),
);
console.log("ok  corrections recorded");

console.log("\n=== multi-agent inventory refresh PASS ===");
console.log("MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO");
console.log("STAGE_605_STATUS = PARKED_HUMAN");
