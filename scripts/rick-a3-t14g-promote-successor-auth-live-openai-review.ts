#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — A3 T14g successor-auth allowlist for live Discord Windows promote.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR
 *
 * TEST-ONLY compatibility repair. Does not alter live Discord activation behavior.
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
  "/opt/cursor/artifacts/a3_t14g_promote_successor_auth_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    `git diff ${BASE_REF}...HEAD > /tmp/a3-t14g-promote-successor-auth.diff`,
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync(
    "/tmp/a3-t14g-promote-successor-auth.diff",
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

  const a3Log = read(
    "/opt/cursor/artifacts/slice-a3-anti-stale-status-ci-smoke.log",
  );
  const actLog = read("/opt/cursor/artifacts/discord_live_activate_smoke.log");
  const packLog = read(
    "/opt/cursor/artifacts/discord_verifier_packaging_smoke.log",
  );
  const discordLog = read(
    "/opt/cursor/artifacts/discord_identity_sync_smoke.log",
  );
  const aLog = read("/opt/cursor/artifacts/slice-a-after-t14g-repair.log");
  const a2Log = read("/opt/cursor/artifacts/slice-a2-after-t14g-repair.log");
  const secLog = read("/opt/cursor/artifacts/slice-a3-security-regression.log");

  const a3Ok =
    /SLICE_A3_ANTI_STALE_STATUS_CI_TEST_STATUS = PASS/.test(a3Log) &&
    /PASS T14g A3 authorization stamped/.test(a3Log);
  const actOk =
    /DISCORD_LIVE_ACTIVATION_TOOL_TEST_STATUS = PASS/.test(actLog) &&
    /DISCORD_PROMOTION_EVIDENCE_TEST_STATUS = PASS/.test(actLog) &&
    /DISCORD_MANIFEST_PROMOTION_TEST_STATUS = PASS/.test(actLog) &&
    /DISCORD_REAL_EXPORT_ACTIVATION_TOOL_TEST_STATUS = PASS/.test(actLog) &&
    /LIVE_HERMES_RESTART_EXECUTED = NO/.test(actLog) &&
    /LIVE_DISCORD_PROMOTION_EXECUTED = NO/.test(actLog);
  const packOk =
    /DISCORD_VERIFIER_PACKAGING_REGRESSION = PASS/.test(packLog) &&
    /DISCORD_REAL_EXPORT_STAGING_TEST = PASS/.test(packLog);
  const discordOk =
    /DISCORD_IDENTITY_SYNC_TEST_STATUS = PASS/.test(discordLog) &&
    /DISCORD_FAIL_CLOSED_TEST_STATUS = PASS/.test(discordLog);
  const sliceAOk = /SLICE_A_TEST_STATUS = PASS/.test(aLog);
  const a2Ok =
    /SLICE_A2_WSL_NATIVE_WRAPPER_TEST_STATUS = PASS/.test(a2Log) &&
    /SLICE_A2_WSL_TRANSPORT_TEST_STATUS = PASS/.test(a2Log) &&
    /SLICE_A2_REPO_DETECTION_TEST_STATUS = PASS/.test(a2Log) &&
    /SLICE_A2_BOOTSTRAP_RUNTIME_TEST_STATUS = PASS/.test(a2Log) &&
    /SLICE_A2_ANTI_STALE_CORE_TEST_STATUS = PASS/.test(a2Log);
  const transportOk =
    /PASS T17 A2 bootstrapper transport unchanged vs main/.test(a3Log);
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
    !/^\+.*LIVE_AUTHORITY_DECISION_D\s*[:=]\s*["']?AUTHORIZED/m.test(
      exactDiff,
    );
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
    changedFiles.includes(
      "scripts/rick-canonical-repo-runtime-slice-a3-smoke.ts",
    ) &&
    /APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR/.test(
      exactDiff,
    ) &&
    /A3_ON_MAIN === "YES"/.test(exactDiff) &&
    !/\bAPPROVE_\*/.test(exactDiff) &&
    !/startsWith\(["']APPROVE_/.test(exactDiff);
  const noActivationTool =
    !changedFiles.includes("scripts/rick-discord-live-activate.ps1") &&
    !changedFiles.includes("control-center/lib/rick-discord-live-activate.ps1") &&
    !changedFiles.includes(
      "src/lib/rick-canonical-repo-runtime/discord-live-activate.ts",
    );
  const noBootstrapper = !changedFiles.includes(
    "scripts/rick-canonical-sync.ps1",
  );
  const allowedPrefixes = [
    "scripts/rick-canonical-repo-runtime-slice-a3-smoke.ts",
    "scripts/rick-a3-t14g-promote-successor-auth-live-openai-review.ts",
    "rick/reviews/canonical-repo-runtime-integration/",
    "rick/ACTIVE-PHASE.md",
  ];
  const unexpected = changedFiles.filter(
    (f) => !allowedPrefixes.some((p) => f === p || f.startsWith(p)),
  );
  const scopeOk = unexpected.length === 0;
  const gatesOk =
    a3Ok &&
    actOk &&
    packOk &&
    discordOk &&
    sliceAOk &&
    a2Ok &&
    transportOk &&
    ps51Ok &&
    secOk &&
    compat.ok &&
    bog &&
    hasRepair &&
    noActivationTool &&
    scopeOk &&
    noBogOpen &&
    noDecisionD &&
    noMulti &&
    noLiveExec &&
    noBootstrapper;

  const packet = buildSupervisorReviewPacket({
    stageId:
      "canonical-repo-runtime-integration-a3-t14g-promote-successor-auth",
    canonicalStageGoal:
      "SENSITIVE TEST-ONLY A3 T14g successor-auth compatibility under APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR: allow exact token when A3_ON_MAIN=YES and SLICE_A3_STARTED=YES; no wildcards; no activation/tool/bootstrapper/BOG/D/Multi-Agent changes; no live Discord execution. DO NOT MERGE.",
    acceptanceCriteria: [
      "T14g PASS with APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR",
      "REPAIR_SCOPE=TEST_ONLY_SUCCESSOR_AUTH_COMPAT; AUTHORIZATION_VALIDATION_WEAKENED=NO",
      "WILDCARD_AUTHORIZATION_ALLOWED=NO; UNRELATED_AUTHORIZATIONS_ADDED=NO",
      "PR_306 activation/tool/promotion logic unchanged",
      "A3+Discord+A2+Slice A+security PASS; walls held; exact hash bind; HUMAN_MERGE_REQUIRED",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-canonical-repo-runtime-slice-a3",
      "smoke:rick-canonical-repo-runtime-discord-live-activate",
      "smoke:rick-canonical-repo-runtime-discord-verifier-packaging",
      "smoke:rick-canonical-repo-runtime-discord-identity-sync",
      "smoke:rick-canonical-repo-runtime-slice-a2-*",
      "smoke:rick-canonical-repo-runtime-slice-a",
      "security:regression",
    ],
    testResults: [
      { id: "a3_t14g", passed: a3Ok, detail: a3Ok ? "PASS" : "FAIL" },
      { id: "live_activate", passed: actOk, detail: actOk ? "PASS" : "FAIL" },
      { id: "packaging", passed: packOk, detail: packOk ? "PASS" : "FAIL" },
      {
        id: "discord_identity",
        passed: discordOk,
        detail: discordOk ? "PASS" : "FAIL",
      },
      { id: "slice_a2", passed: a2Ok, detail: a2Ok ? "PASS" : "FAIL" },
      {
        id: "a2_transport",
        passed: transportOk,
        detail: transportOk ? "PASS" : "FAIL",
      },
      { id: "slice_a", passed: sliceAOk, detail: sliceAOk ? "PASS" : "FAIL" },
      {
        id: "ps51",
        passed: ps51Ok && compat.ok,
        detail: compat.ok ? "PASS" : "FAIL",
      },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      {
        id: "activation_unchanged",
        passed: noActivationTool,
        detail: noActivationTool ? "YES" : "NO",
      },
      {
        id: "bootstrapper",
        passed: noBootstrapper,
        detail: noBootstrapper ? "UNCHANGED" : "CHANGED",
      },
      {
        id: "scope",
        passed: scopeOk,
        detail: scopeOk ? "BOUNDED" : unexpected.join(","),
      },
      {
        id: "walls",
        passed: bog && noBogOpen && noDecisionD && noMulti && noLiveExec,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "PR #306 merged live-activate promote tool; postmerge A3 T14g FAIL 56/57",
      "Root cause: T14g allowlist missing LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR successor entry",
      "Repair: exact-token successor auth with A3_ON_MAIN+SLICE_A3_STARTED gates (same pattern as Discord identity)",
    ],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "Bounded to A3 smoke T14g successor allowlist + review binder/docs; no activation tool; no bootstrapper",
    },
    securityImpact: [
      "No authorization wildcards; exact successor token only; walls unchanged",
    ],
    authorityImpact: [
      "No BOG/D/Multi-Agent expansion; no live Discord restart/promote/message",
    ],
    receipts: [
      `diff ${diffHash}`,
      "ROOT_CAUSE=A3_T14G_SUCCESSOR_AUTH_ALLOWLIST_MISSING_ENTRY",
    ],
    knownLimitations: [
      "After merge: re-run postmerge verify then stable sync; live activation remains separately authorized",
      "A2 bootstrapper unchanged — no manual reseed",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: scopeOk,
    requiredRegressionsPass:
      a3Ok &&
      actOk &&
      packOk &&
      discordOk &&
      a2Ok &&
      transportOk &&
      sliceAOk &&
      secOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed a3=${a3Ok} act=${actOk} pack=${packOk} discord=${discordOk} a2=${a2Ok} transport=${transportOk} a=${sliceAOk} ps51=${ps51Ok} sec=${secOk} compat=${compat.ok} bog=${bog} repair=${hasRepair} tool=${noActivationTool} scope=${scopeOk} boot=${noBootstrapper} unexpected=${unexpected.join(",")}`,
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
    ROOT_CAUSE: "A3_T14G_SUCCESSOR_AUTH_ALLOWLIST_MISSING_ENTRY",
    REPAIR_SCOPE: "TEST_ONLY_SUCCESSOR_AUTH_COMPAT",
    AUTHORIZATION_VALIDATION_WEAKENED: "NO",
    WILDCARD_AUTHORIZATION_ALLOWED: "NO",
    UNRELATED_AUTHORIZATIONS_ADDED: "NO",
    PR_306_ACTIVATION_LOGIC_CHANGED: "NO",
    RICK_CANONICAL_SYNC_BOOTSTRAPPER_CHANGED: "NO",
    A2_BOOTSTRAPPER_MANUAL_RESEED_REQUIRED: "NO",
    LIVE_HERMES_RESTART_EXECUTED: "NO",
    LIVE_DISCORD_PROMOTION_EXECUTED: "NO",
    LIVE_DISCORD_MESSAGE_TEST_EXECUTED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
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
