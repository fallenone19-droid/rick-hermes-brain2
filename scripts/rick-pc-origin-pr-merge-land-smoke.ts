#!/usr/bin/env npx tsx
/**
 * Smoke: PC `origin pr merge` land path — OWNER_BOOTSTRAP push fail-closed,
 * merge failure leaves APPROVED + CC report. No live forge merge.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  OWNER_BOOTSTRAP_GIT_PUSH_FORBIDDEN,
  PC_MERGE_CC_REPORT_SCHEMA,
  createWakeConsumerMergeDriver,
  shouldSkipLocalApprovedResumeMerge,
  writePcMergeControlCenterReport,
} from "../src/lib/rick-discord-human-gate";

async function main(): Promise<void> {
  assert.equal(
    shouldSkipLocalApprovedResumeMerge({}).reason,
    "PC_ORIGIN_PR_MERGE_ALLOWED",
  );
  assert.equal(
    shouldSkipLocalApprovedResumeMerge({ CURSOR_AGENT: "1" }).skip,
    true,
  );
  console.log("PASS PC land default; hosted agent skips");

  const src = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-discord-human-gate/approved-resume-merge.ts",
    ),
    "utf8",
  );
  assert.match(src, /RICK_ALLOW_OWNER_BOOTSTRAP_GIT_PUSH_MAIN/);
  assert.match(src, /OWNER_BOOTSTRAP_GIT_PUSH_FORBIDDEN/);
  assert.match(src, /PC_ORIGIN_PR_MERGE/);
  assert.match(src, /\["pr", "merge"/);
  // Break-glass only — default path must not push main without the env.
  assert.match(src, /GIT_NOFF_PUSH_BREAK_GLASS/);
  assert.doesNotMatch(src, /GIT_NOFF_PUSH_FALLBACK/);
  console.log("PASS merge driver is PC origin pr merge; bootstrap fail-closed");

  const wake = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-controller-wake-once.ps1"),
    "utf8",
  );
  assert.match(wake, /RICK_LAND_HOST=local/);
  assert.match(wake, /RICK_PC_ORIGIN_PR_MERGE=1/);
  assert.match(wake, /RICK_CLOUD_LAND_AUTO_SYNC_WAIT=0/);
  assert.match(wake, /RICK_ALLOW_OWNER_BOOTSTRAP_GIT_PUSH_MAIN=0/);
  console.log("PASS wake env pins PC land + bootstrap forbidden");

  const waitSrc = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-discord-human-gate/cloud-land-auto-sync-wait.ts",
    ),
    "utf8",
  );
  assert.match(waitSrc, /RICK_CLOUD_LAND_AUTO_SYNC_WAIT === "1"/);
  console.log("PASS cloud-land wait is opt-in only");

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pc-merge-"));
  process.env.RICK_PC_MERGE_CC_DIR = path.join(root, "cc");
  const report = await writePcMergeControlCenterReport({
    gate_id: "dhg_test_pc_merge",
    pr_number: 447,
    reason: "MERGE_FAILED",
    detail: "origin pr merge refused (test)",
  });
  assert.ok(fs.existsSync(report));
  const latest = JSON.parse(
    fs.readFileSync(path.join(root, "cc", "LATEST_REPORT.json"), "utf8"),
  );
  assert.equal(latest.kind, PC_MERGE_CC_REPORT_SCHEMA);
  assert.equal(latest.outcome, "MERGE_FAILED_GATE_STAYS_APPROVED");
  assert.equal(latest.walls.gateMarkedStale, "NO");
  assert.equal(latest.walls.ownerBootstrapGitPush, "FORBIDDEN");
  console.log("PASS PC merge CC report");

  // Driver construction must not throw; live origin merge not invoked here.
  const driver = createWakeConsumerMergeDriver(process.cwd());
  assert.equal(typeof driver.mergePr, "function");
  assert.equal(OWNER_BOOTSTRAP_GIT_PUSH_FORBIDDEN.length > 0, true);
  console.log("PASS createWakeConsumerMergeDriver constructible");

  console.log("\nALL PC_ORIGIN_PR_MERGE_LAND SMOKES PASS");
  console.log("OWNER_BOOTSTRAP_GIT_PUSH=FORBIDDEN_DEFAULT");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
