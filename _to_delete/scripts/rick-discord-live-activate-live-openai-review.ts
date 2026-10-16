#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Discord Windows live-activation promote repair.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR
 */
import fs from "node:fs";
import { execSync } from "node:child_process";
import {
  buildSupervisorReviewPacket,
  hashExactDiff,
  reviewWithSupervisor,
  evaluateExternalPass,
  saveSupervisorReviewRecord,
} from "../src/lib/rick-development-supervisor";
import { openaiSecretStatus } from "../src/lib/rick-dev-review/openai-client";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import { checkSyncHermesPs51File } from "../src/lib/rick-canonical-repo-runtime";

const OUT =
  "/opt/cursor/artifacts/discord_live_activate_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/discord-live-activate.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/discord-live-activate.diff", "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE_REF}...HEAD`, {
    encoding: "utf8",
  })
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const base = execSync(`git rev-parse ${BASE_REF}`, {
    encoding: "utf8",
  }).trim();

  const actLog = read("/opt/cursor/artifacts/discord_live_activate_smoke.log");
  const packLog = read("/opt/cursor/artifacts/discord_verifier_packaging_smoke.log");
  const discordLog = read("/opt/cursor/artifacts/discord_identity_sync_smoke.log");
  const a3Log = read("/opt/cursor/artifacts/slice-a3-anti-stale-status-ci-smoke.log");
  const aLog = read("/opt/cursor/artifacts/slice-a-after-discord-impl.log");
  const secLog = read("/opt/cursor/artifacts/slice-a3-security-regression.log");

  const actOk =
    /DISCORD_LIVE_ACTIVATION_TOOL_TEST_STATUS = PASS/.test(actLog) &&
    /DISCORD_PROMOTION_EVIDENCE_TEST_STATUS = PASS/.test(actLog) &&
    /DISCORD_MANIFEST_PROMOTION_TEST_STATUS = PASS/.test(actLog) &&
    /DISCORD_REAL_EXPORT_ACTIVATION_TOOL_TEST_STATUS = PASS/.test(actLog) &&
    /LIVE_HERMES_RESTART_EXECUTED = NO/.test(actLog) &&
    /LIVE_DISCORD_PROMOTION_EXECUTED = NO/.test(actLog) &&
    /RICK_CANONICAL_SYNC_BOOTSTRAPPER_CHANGED = NO/.test(actLog);
  const packOk =
    /DISCORD_VERIFIER_PACKAGING_REGRESSION = PASS/.test(packLog) &&
    /DISCORD_REAL_EXPORT_STAGING_TEST = PASS/.test(packLog);
  const discordOk =
    /DISCORD_IDENTITY_SYNC_TEST_STATUS = PASS/.test(discordLog) &&
    /DISCORD_FAIL_CLOSED_TEST_STATUS = PASS/.test(discordLog);
  const a3Ok = /SLICE_A3_ANTI_STALE_STATUS_CI_TEST_STATUS = PASS/.test(a3Log);
  const sliceAOk = /SLICE_A_TEST_STATUS = PASS/.test(aLog);
  const ps51Ok = /WINDOWS_PS51_COMPAT_TEST_STATUS = PASS/.test(a3Log);
  const secOk = /=== security:regression PASS ===/.test(secLog);
  const compat = checkSyncHermesPs51File();
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";
  const noBogOpen =
    !/^\+.*BUSINESS_OPERATIONS_GATE(?:_STATE)?\s*[:=]\s*["']?OPEN\b/m.test(
      exactDiff,
    );
  const noDecisionD =
    !/^\+.*LIVE_AUTHORITY_DECISION_D\s*[:=]\s*["']?AUTHORIZED/m.test(exactDiff);
  const noMulti =
    !/^\+.*MULTI_AGENT_SYSTEM_COMPLETION_STARTED\s*[:=]\s*["']?YES/m.test(
      exactDiff,
    );
  const noLiveExec =
    !/^\+\s*LIVE_HERMES_RESTART_EXECUTED\s*=\s*YES\b/m.test(exactDiff) &&
    !/^\+\s*LIVE_DISCORD_PROMOTION_EXECUTED\s*=\s*YES\b/m.test(exactDiff) &&
    !/^\+\s*LIVE_DISCORD_MESSAGE_TEST_EXECUTED\s*=\s*YES\b/m.test(exactDiff) &&
    !/^\+\s*"LIVE_HERMES_RESTART_EXECUTED"\s*:\s*"YES"/m.test(exactDiff) &&
    !/^\+\s*"LIVE_DISCORD_PROMOTION_EXECUTED"\s*:\s*"YES"/m.test(exactDiff);
  const hasRepair =
    changedFiles.includes("scripts/rick-discord-live-activate.ps1") &&
    changedFiles.includes(
      "control-center/lib/rick-discord-live-activate.ps1",
    ) &&
    changedFiles.includes("scripts/sync-hermes.ps1") &&
    /DISCORD_LIVE_ACTIVATION_TOOL_PACKAGING_MISSING/.test(exactDiff) &&
    /ACTIVE_VERIFIED_CURRENT/.test(exactDiff);
  const noBootstrapper = !changedFiles.includes(
    "scripts/rick-canonical-sync.ps1",
  );
  const allowedPrefixes = [
    "scripts/rick-discord-live-activate.ps1",
    "scripts/sync-hermes.ps1",
    "scripts/rick-canonical-repo-runtime-discord-live-activate-smoke.ts",
    "scripts/rick-canonical-repo-runtime-discord-verifier-packaging-smoke.ts",
    "scripts/rick-canonical-repo-runtime-discord-identity-sync-smoke.ts",
    "scripts/rick-canonical-repo-runtime-slice-a-smoke.ts",
    "scripts/rick-canonical-repo-runtime-slice-a3-smoke.ts",
    "scripts/rick-discord-live-activate-live-openai-review.ts",
    "control-center/lib/rick-discord-live-activate.ps1",
    "src/lib/rick-canonical-repo-runtime/discord-live-activate.ts",
    "src/lib/rick-canonical-repo-runtime/index.ts",
    "package.json",
    "rick/reviews/canonical-repo-runtime-integration/",
    "rick/ACTIVE-PHASE.md",
  ];
  const unexpected = changedFiles.filter(
    (f) => !allowedPrefixes.some((p) => f === p || f.startsWith(p)),
  );
  const scopeOk = unexpected.length === 0;
  const gatesOk =
    actOk &&
    packOk &&
    discordOk &&
    a3Ok &&
    sliceAOk &&
    ps51Ok &&
    secOk &&
    compat.ok &&
    bog &&
    hasRepair &&
    scopeOk &&
    noBogOpen &&
    noDecisionD &&
    noMulti &&
    noLiveExec &&
    noBootstrapper;

  const packet = buildSupervisorReviewPacket({
    stageId:
      "canonical-repo-runtime-integration-discord-live-activate-windows-promote-repair",
    canonicalStageGoal:
      "SENSITIVE Windows live Discord activation/promote repair under APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR: package self-contained rick-discord-live-activate.ps1 via control-center/lib; fail-closed prechecks; hermes gateway restart only; duplicate fail-closed; evidence-backed ACTIVE_VERIFIED_CURRENT; atomic identity+manifest refresh with rollback; no live execution this run; A2 bootstrapper unchanged. DO NOT MERGE.",
    acceptanceCriteria: [
      "WINDOWS_LIVE_ACTIVATION_TOOL packaged through real A2 export path",
      "CURRENT_PROMOTION_REQUIRES_VERIFICATION; BLIND_CURRENT_STAMP_ALLOWED=NO",
      "CURRENT_PROMOTION_UPDATES_RUNTIME_MANIFEST=YES with rollback on failure",
      "No live Hermes restart/promote/message this run",
      "A2 bootstrapper unchanged; no manual reseed",
      "exact hash bind; HUMAN_MERGE_REQUIRED",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-canonical-repo-runtime-discord-live-activate",
      "smoke:rick-canonical-repo-runtime-discord-verifier-packaging",
      "smoke:rick-canonical-repo-runtime-discord-identity-sync",
      "smoke:rick-canonical-repo-runtime-slice-a3",
      "smoke:rick-canonical-repo-runtime-slice-a2-*",
      "smoke:rick-canonical-repo-runtime-slice-a",
      "security:regression",
    ],
    testResults: [
      { id: "live_activate", passed: actOk, detail: actOk ? "PASS" : "FAIL" },
      { id: "packaging", passed: packOk, detail: packOk ? "PASS" : "FAIL" },
      { id: "discord_identity", passed: discordOk, detail: discordOk ? "PASS" : "FAIL" },
      { id: "a3", passed: a3Ok, detail: a3Ok ? "PASS" : "FAIL" },
      { id: "slice_a", passed: sliceAOk, detail: sliceAOk ? "PASS" : "FAIL" },
      { id: "ps51", passed: ps51Ok && compat.ok, detail: compat.ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "bootstrapper", passed: noBootstrapper, detail: noBootstrapper ? "UNCHANGED" : "CHANGED" },
      { id: "scope", passed: scopeOk, detail: scopeOk ? "BOUNDED" : unexpected.join(",") },
      {
        id: "walls",
        passed: bog && noBogOpen && noDecisionD && noMulti && noLiveExec,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "Preverify: Node promote not packaged; PS verifier read-only; manifest not refreshed on promote",
      "Repair: Windows PS live-activate tool + packaging + evidence/manifest promote with rollback",
    ],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "Bounded Windows live-activate tool + tests/docs; no bootstrapper; no live Discord",
    },
    securityImpact: [
      "No tokens/messages; evidence secret-free; fail-closed walls; CC read-only",
    ],
    authorityImpact: [
      "No BOG/D/Multi-Agent; no live restart/promote executed this run",
    ],
    receipts: [`diff ${diffHash}`, "LIVE_HERMES_RESTART_EXECUTED=NO"],
    knownLimitations: [
      "After merge: stable sync then separately authorized live activation command",
      "A2 bootstrapper unchanged — no manual reseed",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: scopeOk,
    requiredRegressionsPass:
      actOk && packOk && discordOk && a3Ok && sliceAOk && secOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed act=${actOk} pack=${packOk} discord=${discordOk} a3=${a3Ok} a=${sliceAOk} ps51=${ps51Ok} sec=${secOk} compat=${compat.ok} bog=${bog} repair=${hasRepair} scope=${scopeOk} boot=${noBootstrapper} unexpected=${unexpected.join(",")}`,
    );
  }

  const review = await reviewWithSupervisor({ packet, fixture: false });
  const external = evaluateExternalPass({
    packet,
    review,
    currentDiffHash: diffHash,
  });
  await saveSupervisorReviewRecord(review.reviewId, {
    packetMeta: {
      stageId: packet.stageId,
      diffHash: packet.diffHash,
      changedFiles,
      authorityClass: "AUTHORITY",
    },
    review,
    humanRequired: true,
    mergeEligibility: "HUMAN",
    autoMerge: false,
  });

  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash,
    CURRENT_TIP_DIFF_HASH: diffHash,
    HASH_MATCH: review.reviewedDiffHash === diffHash ? "PASS" : "FAIL",
    EXTERNAL_PASS: external.ok,
    HEAD: head,
    BASE: base,
    AUTHORIZATION:
      "APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR",
    RICK_CANONICAL_SYNC_BOOTSTRAPPER_CHANGED: "NO",
    A2_BOOTSTRAPPER_MANUAL_RESEED_REQUIRED: "NO",
    LIVE_HERMES_RESTART_EXECUTED: "NO",
    LIVE_DISCORD_PROMOTION_EXECUTED: "NO",
    LIVE_DISCORD_MESSAGE_TEST_EXECUTED: "NO",
    HUMAN_MERGE_REQUIRED:
      review.decision === "APPROVE" && review.reviewedDiffHash === diffHash
        ? "YES"
        : "NO",
    PR_MERGED: "NO",
    summary: review.summary,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || review.reviewedDiffHash !== diffHash) {
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
