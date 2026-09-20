#!/usr/bin/env npx tsx
/** NS-P47/P73: Multi-Agent inventory refresh (read-only). */
import assert from "node:assert/strict";
import fs from "node:fs";
import { execSync } from "node:child_process";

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
assert.equal(inv.STAGE_605_COMPLETE, true);
assert.equal(inv.STAGE_605_STATUS, "COMPLETE");
assert.equal(inv.TI_D6C_STATUS, "NOT_AUTHORIZED");
assert.equal(inv.BUSINESS_OPERATIONS_GATE, "CLOSED");
assert.equal(inv.TENANT_ISOLATION_VERIFIED, "YES");
assert.equal(inv.refreshTaskId, "NS-NO-STALE-HARDENING");

const tip = execSync("git rev-parse origin/main", { encoding: "utf8" }).trim();
assert.equal(inv.TIP_MAIN, tip);
assert.match(md, new RegExp(tip.slice(0, 12)));
console.log(`ok  inventory tip matches origin/main ${tip.slice(0, 12)}`);

const ns = inv.modules.find((m: { root: string }) =>
  m.root.includes("rick-night-shift"),
);
assert.ok(ns);
assert.equal(ns.hasLeaseOwner, true);
assert.equal(ns.hasResumeBeforeSpawn, true);
assert.equal(ns.hasAuthorityGrant, false);
assert.equal(ns.fileCount, 19);
const liveCount = fs
  .readdirSync("src/lib/rick-night-shift")
  .filter((f) => f.endsWith(".ts")).length;
assert.equal(ns.fileCount, liveCount);
console.log("ok  night-shift inventory flags + live fileCount");

assert.match(md, /IMPLEMENTATION NOT STARTED/);
assert.match(md, /worker-lease/);
assert.match(md, /reclaim_before_admit/);
assert.match(md, /\*\*N\*\*/);
assert.match(md, /NS-NO-STALE-HARDENING|NS-P73/);
assert.match(md, /MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO/);
assert.doesNotMatch(md, /IMPLEMENTATION_STARTED = YES/);
console.log("ok  markdown inventory reflects lease + no authority grant");

assert.ok(
  (inv.correctionsThisRefresh || []).some((c: string) =>
    c.includes("NS-NO-STALE") ||
    c.includes("NS-P73") ||
    c.includes("hasAuthorityGrant true→false") ||
    c.includes("fileCount"),
  ),
);
console.log("ok  corrections recorded");

console.log("\n=== multi-agent inventory refresh PASS ===");
console.log("NS_P73_MULTI_AGENT_INVENTORY = PASS");
console.log("MULTI_AGENT_SYSTEM_COMPLETION_STARTED = NO");
console.log("STAGE_605_STATUS = COMPLETE");
console.log("TI_D6C_STATUS = NOT_AUTHORIZED");
console.log("TENANT_ISOLATION_VERIFIED = YES");
