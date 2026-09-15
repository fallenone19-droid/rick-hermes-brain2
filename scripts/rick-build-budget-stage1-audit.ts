/**
 * Audit launcher for development usage efficiency.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { formatAuditMarkdown } from "../src/lib/rick-development-supervisor/stage-audit";
import type { MajorStageAudit } from "../src/lib/rick-development-supervisor/stage-audit";

function main(): void {
  const smoke = spawnSync(
    "npx",
    ["tsx", "scripts/rick-build-budget-stage1-smoke.ts"],
    { stdio: "inherit", shell: false },
  );
  assert.equal(smoke.status, 0, "usage efficiency smoke must pass");

  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts?: Record<string, string>;
  };
  assert.ok(pkg.scripts?.["smoke:rick-build-budget-stage1"]);
  assert.ok(pkg.scripts?.["audit:rick-build-budget-stage1"]);

  const audit: MajorStageAudit = {
    schemaVersion: 1,
    auditId: "fixture",
    stageId: "fixture",
    title: "fixture",
    startedAt: null,
    completedAt: "2026-01-01T00:00:00.000Z",
    sourceBaseline: null,
    pr: null,
    mergeCommit: null,
    changedFiles: [],
    testResults: {},
    openAIReviewIds: [],
    revisionCycles: [],
    issuesFound: [],
    repairsMade: [],
    reviewedDiffHash: null,
    finalDiffHash: null,
    securityImpact: [],
    authorityImpact: [],
    knownLimitations: [],
    receipts: [],
    usageTelemetry: { cursorRunCount: 3, testExecutionCount: 7 },
    finalPassEvidence: [],
    nextStageId: null,
    nextStageOutcome: null,
  };
  const markdown = formatAuditMarkdown(audit);
  assert.match(markdown, /## Usage summary/);
  assert.match(markdown, /cursorRunCount: 3/);
  assert.match(markdown, /testExecutionCount: 7/);

  const stageSpec = JSON.parse(
    readFileSync(
      path.join(
        ".hermes",
        "development",
        "stages",
        "rick-build-budget-stage1.json",
      ),
      "utf8",
    ),
  ) as { smokeCommands?: string[]; auditCommands?: string[] };
  assert.ok(
    stageSpec.smokeCommands?.includes("npm run smoke:rick-build-budget-stage1"),
  );
  assert.ok(
    stageSpec.auditCommands?.includes("npm run audit:rick-build-budget-stage1"),
  );

  console.log("BUILD BUDGET STAGE 1: PASS");
  console.log("NO IDLE POLLING: PASS");
  console.log("USAGE TELEMETRY: PASS");
}

main();
