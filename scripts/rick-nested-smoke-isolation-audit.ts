#!/usr/bin/env npx tsx
/**
 * Nested smoke isolation — capability audit.
 * Returns PASS=X FAIL=Y TOTAL=Z. Mandatory failure => repair does not PASS.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

type Row = { id: string; ok: boolean; detail: string };
const rows: Row[] = [];

function check(id: string, ok: boolean, detail: string) {
  rows.push({ id, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} — ${id}: ${detail}`);
}

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

function main() {
  console.log("=== audit:nested-smoke-isolation ===");
  const root = process.cwd();
  const isoPath = path.join(
    root,
    "src/lib/rick-dev-orchestrator/test-isolation.ts",
  );
  const runnerPath = path.join(
    root,
    "src/lib/rick-dev-orchestrator/stage-runner.ts",
  );
  const smokePath = path.join(
    root,
    "scripts/rick-nested-smoke-isolation-smoke.ts",
  );
  const pkg = JSON.parse(read(path.join(root, "package.json")));

  const iso = read(isoPath);
  const runner = read(runnerPath);
  const smoke = read(smokePath);
  const s22 = read(path.join(root, "scripts/rick-dev-automation-stage2-2-smoke.ts"));
  const s23 = read(path.join(root, "scripts/rick-dev-automation-stage2-3-smoke.ts"));
  const s231 = read(
    path.join(root, "scripts/rick-dev-automation-stage2-3-1-smoke.ts"),
  );
  const index = read(path.join(root, "src/lib/rick-dev-orchestrator/index.ts"));
  const merge = read(
    path.join(root, "src/lib/rick-dev-orchestrator/merge-policy.ts"),
  );
  const sourceOut = read(
    path.join(root, "src/lib/rick-dev-orchestrator/source-output.ts"),
  );

  check(
    "isolation_wrapper_exists",
    fs.existsSync(isoPath) &&
      /withIsolatedRegressionState/.test(iso) &&
      /runRegressionIsolated/.test(iso),
    "test-isolation.ts API present",
  );

  check(
    "deterministic_fingerprint",
    /captureProtectedStateFingerprint/.test(iso) &&
      /digest/.test(iso) &&
      /fingerprintDiffs/.test(iso),
    "pre/post fingerprint + digest",
  );

  check(
    "temp_state_redirection",
    /RICK_ORCH_MEMORY_DIR/.test(iso) &&
      /RICK_RESEARCH_STORE_ROOT/.test(iso) &&
      /mkdtempSync/.test(iso),
    "temp memory/research roots",
  );

  check(
    "durable_report_suppression",
    /RICK_WRITE_DURABLE_REPORT/.test(iso) &&
      iso.includes('"0"'),
    "forces RICK_WRITE_DURABLE_REPORT=0",
  );

  check(
    "tracked_restore_fallback",
    /restoreSnapshot/.test(iso) &&
      /NESTED_TEST_STATE_POLLUTION/.test(iso) &&
      /ISOLATION_RESTORE_FAILED/.test(iso),
    "snapshot restore + fail-closed statuses",
  );

  check(
    "untracked_cleanup",
    /untrackedBefore/.test(iso) &&
      /UNTRACKED_ADDED/.test(iso) &&
      /isProtectedRelPath/.test(iso),
    "new protected untracked removed",
  );

  check(
    "outer_changes_preserved",
    /Worktree-aware|pre-dirty|intentional outer/i.test(iso) &&
      !/git checkout -- \./.test(iso),
    "no broad git checkout -- .",
  );

  check(
    "failure_cleanup",
    /finally/.test(iso) && /threw/.test(iso),
    "try/finally cleanup on throw",
  );

  check(
    "source_baseline_compatible",
    /attributeSourceChangesSinceBaseline/.test(smoke) &&
      /fixture leak|fixture mutations|prior-a/.test(smoke),
    "smoke asserts fixture diffs excluded",
  );

  check(
    "no_broad_allowlist_workaround",
    !/scopeAllowPrefixes[\s\S]{0,200}prior-a/.test(sourceOut) &&
      !/automation-safe-stage-a/.test(
        sourceOut.match(/scopeAllow|allowlist|ALWAYS_ALLOW/)?.[0] || "",
      ) &&
      !/NESTED.*ALLOWLIST|pollution.*allow/i.test(merge),
    "no fixture dirt allowlist in source-output/merge-policy",
  );

  check(
    "no_safety_weakening",
    !/moneyGate\s*=\s*true/.test(iso) &&
      !/FORCE_APPROVE/.test(iso) &&
      !/skipMergePolicy/.test(runner),
    "isolation does not clear money/merge gates",
  );

  check(
    "stage_runner_wired",
    /runNpmScriptIsolated/.test(runner) &&
      /isolate:\s*true/.test(runner) &&
      /NESTED_TEST_STATE_POLLUTION/.test(runner),
    "stage-runner isolates nested commands",
  );

  check(
    "smokes_use_shared_helper",
    /withIsolatedRegressionState/.test(s22) &&
      /withIsolatedRegressionState/.test(s23) &&
      /withIsolatedRegressionState/.test(s231),
    "2.2 / 2.3 / 2.3.1 use shared isolation",
  );

  check(
    "exported_from_index",
    /withIsolatedRegressionState/.test(index) &&
      /NESTED_TEST_STATE_POLLUTION/.test(index),
    "public exports present",
  );

  check(
    "package_scripts",
    pkg.scripts?.["smoke:nested-smoke-isolation"] &&
      pkg.scripts?.["audit:nested-smoke-isolation"],
    "npm scripts registered",
  );

  check(
    "no_stage_execution_in_repair",
    !/runOrchestrator\(/.test(smoke) &&
      !/learning-system-phase-b/.test(smoke) &&
      !/books-stage8/.test(smoke),
    "smoke does not execute business stages",
  );

  check(
    "no_approval_creation",
    !/issueAutoApproval\(/.test(iso) &&
      !/approvePendingApproval\(/.test(iso),
    "isolation layer does not create approvals",
  );

  check(
    "no_publish_spend_deploy",
    !/autonomousPublishing:\s*"ENABLED"/.test(iso) &&
      !/autonomousSpending:\s*"ENABLED"/.test(iso) &&
      !/productionDeployment:\s*"ENABLED"/.test(iso) &&
      !/kdp\.amazon|stripe\.charges|deployToProd/i.test(iso),
    "no publish/spend/deploy capability",
  );

  // Static: protected paths cover known pollution targets
  check(
    "protects_vc_reports",
    /RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_REPORT/.test(iso) &&
      /RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_REPORT/.test(iso) &&
      /RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_REPORT/.test(iso),
    "VC durable reports protected",
  );

  check(
    "protects_stages_dir",
    /\.hermes\/development\/stages\//.test(iso),
    "stages/ prefix protected",
  );

  const pass = rows.filter((r) => r.ok).length;
  const fail = rows.filter((r) => !r.ok).length;
  const total = rows.length;
  console.log(`\nPASS=${pass}`);
  console.log(`FAIL=${fail}`);
  console.log(`TOTAL=${total}`);
  if (fail > 0) process.exit(1);
}

main();
