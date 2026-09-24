#!/usr/bin/env npx tsx
/**
 * Smoke: WSL canonical Control Center sync repair callsite + helper contracts.
 * Stage: wsl-canonical-control-center-sync-repair
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  analyzeSyncHermesWslCcCopy,
  DEFAULT_WSL_CANONICAL_CONTROL_CENTER,
} from "../src/lib/rick-canonical-repo-runtime/wsl-canonical-control-center-sync";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL ${msg}`);
  console.log(`PASS ${msg}`);
}

function main() {
  const root = process.cwd();
  const syncPath = path.join(root, "scripts/sync-hermes.ps1");
  const src = fs.readFileSync(syncPath, "utf8");
  const a = analyzeSyncHermesWslCcCopy(src);

  assert(a.implemented, "WSL_CANONICAL_CC_COPY_IMPLEMENTED");
  assert(
    src.includes("Sync-WslCanonicalControlCenterFromStaging"),
    `WSL_CANONICAL_CC_COPY_CALLSITE = Sync-WslCanonicalControlCenterFromStaging`,
  );
  assert(
    /control-center|\$srcCcWin|wslpath/.test(src),
    "WSL_CANONICAL_CC_COPY_SOURCE = staging control-center (via wslpath)",
  );
  assert(
    src.includes(DEFAULT_WSL_CANONICAL_CONTROL_CENTER) ||
      src.includes("$WslCanonicalControlCenter"),
    `WSL_CANONICAL_CC_COPY_DESTINATION = ${DEFAULT_WSL_CANONICAL_CONTROL_CENTER}`,
  );
  assert(a.hasDeployedManifestWrite, "DEPLOYED_MANIFEST_UPDATED_AFTER_PAYLOAD_COPY");
  assert(a.hasFinalVerificationGate, "FINAL_SYNC_VERIFICATION gate present");
  assert(a.refusesPassOnWslCcFailure, "SYNC_CAN_REPORT_PASS_WITH_STALE_WSL_CC = NO");
  assert(a.noWindowsRuntimeGitPull, "WINDOWS_RUNTIME_GIT_PULL_AVAILABLE = NO");
  assert(
    /WSL_RUNTIME_MANIFEST_MIRROR_FAILED/.test(src),
    "WSL runtime manifest mirror fail-closed",
  );

  // Focused node tests
  const t = spawnSync(
    process.execPath,
    [
      "--test",
      "--test-concurrency=1",
      "test/wsl-canonical-cc-sync-repair.test.js",
    ],
    {
      cwd: path.join(root, "control-center"),
      encoding: "utf8",
    },
  );
  process.stdout.write(t.stdout || "");
  process.stderr.write(t.stderr || "");
  assert(t.status === 0, "focused wsl-canonical-cc-sync-repair tests");

  console.log("\nok  wsl-canonical-control-center-sync-repair smoke PASS");
}

main();
