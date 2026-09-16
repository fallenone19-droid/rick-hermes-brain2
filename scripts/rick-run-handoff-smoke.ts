/**
 * Smoke: unique RICK_HANDOFF artifact writer (reporting layer only).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildHandoffArtifactPath,
  formatHandoffEndBanner,
  writeRickRunHandoff,
} from "../src/lib/rick-development-supervisor/run-handoff";
import { writeRickRunAudit } from "../src/lib/rick-development-supervisor/run-audit";

async function main() {
  const runId = `handoff_smoke_${Date.now().toString(36)}`;
  const stageId = "rick-run-handoff-permanent";
  const out = await writeRickRunHandoff({
    runId,
    stageId,
    stageTitle: "Rick Run Handoff Permanent Requirement — smoke",
    branch: "cursor/rick-run-handoff-permanent-fc82",
    baseCommit: "n/a",
    finalCommit: "n/a",
    askedToDo: "Verify unique handoff artifact writer.",
    actuallyDid: "Wrote a unique RICK_HANDOFF markdown under /opt/cursor/artifacts.",
    currentResult: "PASS",
    filesChanged: ["src/lib/rick-development-supervisor/run-handoff.ts"],
    fileBuckets: {
      sourceImplementation: [
        "src/lib/rick-development-supervisor/run-handoff.ts",
      ],
      durableStateAudit: [],
      artifactOnly: [],
    },
    tests: [{ name: "smoke:rick-run-handoff", result: "PASS" }],
    whyOpenAiNotUsed: "Smoke only — no stage review submitted.",
    autoMergeEligible: false,
    humanMergeRequired: true,
    mergeBlockers: ["reporting-only PR; sensitive stages unchanged"],
    businessOperationsGateClosed: true,
    authorityExpansion: false,
    standingAuthorityModified: false,
    mergePolicyModified: false,
    charterL3L4Modified: false,
    customerTenantBoundaryModified: false,
    identityBoundaryPolicyModified: false,
    controllerLifecycle: "WAITING_HUMAN (observational smoke)",
    nextCanonicalStage: "rick-auto-merge-safe-class-stage1",
    nextClassification: "SENSITIVE_HUMAN_REQUIRED",
    hourlyPollingStatus: "OFF",
    durableState: {
      stageStatus: "PASS (reporting smoke)",
      checkpointStatus: "unchanged by smoke",
      auditReceiptStatus: "handoff written",
    },
    securityAuthority: {
      securityPolicy: false,
      approvalAuthorityPolicy: false,
      businessOperationsGate: false,
      credentialsSecrets: false,
      infrastructure: false,
      money: false,
      publishing: false,
      referencedOrTested: ["BUSINESS_OPERATIONS_GATE remains CLOSED"],
      notes: ["Reporting layer only — no authority semantics changed"],
    },
    currentState: "Handoff writer smoke PASS",
    nextAction: "DO NOTHING — handoff writer available for all future runs",
    humanAttentionRequired: false,
    problemsWarnings: [],
  });

  assert.ok(fs.existsSync(out.path), "handoff file must exist");
  assert.ok(out.path.includes("RICK_HANDOFF__"), "must use unique RICK_HANDOFF__ prefix");
  assert.ok(out.path.startsWith("/opt/cursor/artifacts/"), "must be under artifacts");
  const body = fs.readFileSync(out.path, "utf8");
  assert.ok(body.includes("# Rick Run Handoff"));
  assert.ok(body.includes("BUSINESS_OPERATIONS_GATE = **CLOSED**"));
  assert.ok(body.includes("AUTHORITY_EXPANSION = **NO**"));
  assert.ok(body.includes("HUMAN ATTENTION REQUIRED: **NO**"));
  assert.ok(fs.existsSync(out.pointerPath));

  const expectedName = path.basename(
    buildHandoffArtifactPath({ stageId, runId, timestamp: undefined }),
  );
  assert.ok(expectedName.startsWith("RICK_HANDOFF__"));

  // writeRickRunAudit must also emit a unique handoff by default
  const audit = await writeRickRunAudit(
    {
      runId: `${runId}_audit`,
      stageId,
      stageTitle: "audit→handoff coupling smoke",
      branch: "cursor/rick-run-handoff-permanent-fc82",
      baseCommit: null,
      finalCommit: null,
      askedToDo: "Ensure writeRickRunAudit emits unique handoff",
      actuallyDid: "Called writeRickRunAudit without skipHandoff",
      filesChanged: [],
      tests: [{ name: "audit-handoff-couple", result: "PASS" }],
      currentState: "ok",
      nextAction: "none",
      humanAttentionRequired: false,
    },
    {
      artifactPath: `/opt/cursor/artifacts/RICK_RUN_AUDIT_handoff_smoke_${runId}.md`,
      handoffCurrentResult: "PASS",
    },
  );
  assert.ok(audit.handoffPath && fs.existsSync(audit.handoffPath));

  console.log(out.banner);
  console.log(
    formatHandoffEndBanner({
      handoffPath: audit.handoffPath!,
      humanAttentionRequired: false,
      stageId,
      stageStatus: "PASS",
      nextAction: "reporting layer ready",
    }),
  );
  console.log("\nok  rick-run-handoff smoke PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
