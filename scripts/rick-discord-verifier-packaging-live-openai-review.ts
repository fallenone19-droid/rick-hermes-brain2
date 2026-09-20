#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Discord Windows verifier packaging defect repair.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_DISCORD_IDENTITY_AND_SYNC_IMPLEMENTATION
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
  "/opt/cursor/artifacts/discord_verifier_packaging_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/discord-verifier-packaging.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync(
    "/tmp/discord-verifier-packaging.diff",
    "utf8",
  );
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

  const packLog = read("/opt/cursor/artifacts/discord_verifier_packaging_smoke.log");
  const discordLog = read("/opt/cursor/artifacts/discord_identity_sync_smoke.log");
  const a3Log = read("/opt/cursor/artifacts/slice-a3-anti-stale-status-ci-smoke.log");
  const aLog = read("/opt/cursor/artifacts/slice-a-after-discord-impl.log");
  const secLog = read("/opt/cursor/artifacts/slice-a3-security-regression.log");

  const packOk =
    /DISCORD_VERIFIER_PACKAGING_REGRESSION = PASS/.test(packLog) &&
    /DISCORD_REAL_EXPORT_STAGING_TEST = PASS/.test(packLog) &&
    /CANONICAL_EXPORT_CONTAINS_DISCORD_VERIFIER = YES/.test(packLog) &&
    /STAGING_CONTAINS_DISCORD_VERIFIER = YES/.test(packLog) &&
    /WINDOWS_DESTINATION_CONTAINS_DISCORD_VERIFIER = YES/.test(packLog) &&
    /MISSING_REQUIRED_VERIFIER_FAILS_SYNC = YES/.test(packLog) &&
    /RICK_CANONICAL_SYNC_BOOTSTRAPPER_CHANGED = NO/.test(packLog);
  const discordOk =
    /DISCORD_IDENTITY_SYNC_TEST_STATUS = PASS/.test(discordLog) &&
    /DISCORD_FAIL_CLOSED_TEST_STATUS = PASS/.test(discordLog) &&
    /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = NO/.test(discordLog) &&
    /BLIND_CURRENT_STAMP_ALLOWED = NO/.test(discordLog);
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
  const noDiscordLive =
    !/^\+.*DISCORD_AUTO_UPDATE\s*[:=]\s*["']?YES/m.test(exactDiff) &&
    !/^\+.*LIVE_DISCORD_UPDATE_STARTED\s*[:=]\s*["']?YES/m.test(exactDiff) &&
    !/^\+.*AUTO_GATEWAY_RESTART\s*[:=]\s*["']?YES/m.test(exactDiff) &&
    !/^\+.*LIVE_DISCORD_ACTIVATION_STARTED\s*[:=]\s*["']?YES/m.test(exactDiff);
  const hasRepair =
    changedFiles.includes("scripts/sync-hermes.ps1") &&
    changedFiles.includes(
      "control-center/lib/rick-discord-version-verify.ps1",
    ) &&
    changedFiles.includes(
      "scripts/rick-canonical-repo-runtime-discord-verifier-packaging-smoke.ts",
    ) &&
    /DISCORD_VERIFIER_PACKAGING_MISSING/.test(exactDiff) &&
    /VERIFIER_INSTALL_EXISTENCE_CHECK/.test(exactDiff);
  const noBootstrapper = !changedFiles.includes(
    "scripts/rick-canonical-sync.ps1",
  );
  const allowedPrefixes = [
    "scripts/sync-hermes.ps1",
    "scripts/rick-discord-version-verify.ps1",
    "scripts/rick-discord-version-verify.ts",
    "scripts/rick-canonical-repo-runtime-discord-identity-sync-smoke.ts",
    "scripts/rick-canonical-repo-runtime-discord-verifier-packaging-smoke.ts",
    "scripts/rick-canonical-repo-runtime-slice-a-smoke.ts",
    "scripts/rick-canonical-repo-runtime-slice-a3-smoke.ts",
    "scripts/rick-discord-verifier-packaging-live-openai-review.ts",
    "control-center/lib/rick-discord-version-verify.ps1",
    "package.json",
    "rick/reviews/canonical-repo-runtime-integration/",
    "rick/ACTIVE-PHASE.md",
  ];
  const unexpected = changedFiles.filter(
    (f) => !allowedPrefixes.some((p) => f === p || f.startsWith(p)),
  );
  const scopeOk = unexpected.length === 0;
  const gatesOk =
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
    noDiscordLive &&
    noBootstrapper;

  const packet = buildSupervisorReviewPacket({
    stageId:
      "canonical-repo-runtime-integration-discord-verifier-packaging-repair",
    canonicalStageGoal:
      "SENSITIVE Discord verifier packaging repair under APPROVE_CANONICAL_REPO_RUNTIME_DISCORD_IDENTITY_AND_SYNC_IMPLEMENTATION: ship self-contained PS1 via already-archived control-center/lib; sync-hermes fail-closed existence check; advertise WINDOWS_DISCORD_VERIFIER_INSTALLED only after install; real A2 export/staging regression; no bootstrapper reseed; no live Discord activation. DO NOT MERGE.",
    acceptanceCriteria: [
      "CANONICAL_EXPORT/STAGING/WINDOWS_DESTINATION contain Discord verifier",
      "VERIFIER_INSTALL_EXISTENCE_CHECK=YES; missing verifier fails sync",
      "FALSE_VERIFIER_INSTALL_SUCCESS_ALLOWED=NO",
      "A2 bootstrapper unchanged; no manual reseed",
      "Discord pending/CURRENT contracts unchanged; no live activation",
      "exact hash bind; HUMAN_MERGE_REQUIRED",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-canonical-repo-runtime-discord-verifier-packaging",
      "smoke:rick-canonical-repo-runtime-discord-identity-sync",
      "smoke:rick-canonical-repo-runtime-slice-a3",
      "smoke:rick-canonical-repo-runtime-slice-a2-*",
      "smoke:rick-canonical-repo-runtime-slice-a",
      "security:regression",
    ],
    testResults: [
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
        passed: bog && noBogOpen && noDecisionD && noMulti && noDiscordLive,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "Root cause: A2 git archive allowlist omitted scripts/rick-discord-version-verify.*; sync-hermes silently skipped and still printed path",
      "Repair: package PS1 under control-center/lib (already archived); fail-closed install + existence check",
    ],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "Bounded packaging repair + tests/docs; no rick-canonical-sync.ps1; no live Discord",
    },
    securityImpact: [
      "Verifier remains no-git/no-token/no-network; no live Discord/gateway mutation",
    ],
    authorityImpact: [
      "No BOG/D/Multi-Agent; no Discord auto-update; no gateway restart this run",
    ],
    receipts: [`diff ${diffHash}`, "LIVE_DISCORD_ACTIVATION_STARTED=NO"],
    knownLimitations: [
      "After merge, human stable LocalAppData sync required to install verifier on Windows",
      "A2 bootstrapper unchanged — no manual reseed",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: scopeOk,
    requiredRegressionsPass: packOk && discordOk && a3Ok && sliceAOk && secOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed pack=${packOk} discord=${discordOk} a3=${a3Ok} a=${sliceAOk} ps51=${ps51Ok} sec=${secOk} compat=${compat.ok} bog=${bog} repair=${hasRepair} scope=${scopeOk} boot=${noBootstrapper} unexpected=${unexpected.join(",")}`,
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
      "APPROVE_CANONICAL_REPO_RUNTIME_DISCORD_IDENTITY_AND_SYNC_IMPLEMENTATION",
    ROOT_CAUSE:
      "A2_ARCHIVE_ALLOWLIST_OMITTED_SCRIPTS_VERIFIER_SYNC_SILENT_SKIP_AND_FALSE_ADVERTISE",
    RICK_CANONICAL_SYNC_BOOTSTRAPPER_CHANGED: "NO",
    A2_BOOTSTRAPPER_MANUAL_RESEED_REQUIRED: "NO",
    LIVE_DISCORD_ACTIVATION_STARTED: "NO",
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
