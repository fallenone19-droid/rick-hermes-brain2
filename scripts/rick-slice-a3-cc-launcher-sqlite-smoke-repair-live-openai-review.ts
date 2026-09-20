#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Slice A3 Control Center launcher sqlite smoke repair.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI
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
  "/opt/cursor/artifacts/slice_a3_cc_launcher_sqlite_smoke_repair_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    `git diff ${BASE_REF}...HEAD > /tmp/slice-a3-cc-launcher-sqlite-smoke-repair.diff`,
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync(
    "/tmp/slice-a3-cc-launcher-sqlite-smoke-repair.diff",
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
  const aLog = read("/opt/cursor/artifacts/slice-a-after-a3-smoke.log");
  const secLog = read(
    "/opt/cursor/artifacts/slice-a3-security-regression.log",
  );

  const a3Ok =
    /SLICE_A3_ANTI_STALE_STATUS_CI_TEST_STATUS = PASS/.test(a3Log) &&
    /START_CONTROL_CENTER_SQLITE_SMOKE_SYNTAX_VALID = YES/.test(a3Log);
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
    !/^\+.*LIVE_AUTHORITY_DECISION_D\s*[:=]\s*["']?AUTHORIZED/m.test(
      exactDiff,
    );
  const noMulti =
    !/^\+.*MULTI_AGENT_SYSTEM_COMPLETION_STARTED\s*[:=]\s*["']?YES/m.test(
      exactDiff,
    );
  const noDiscord =
    !/^\+.*DISCORD_AUTO_UPDATE\s*[:=]\s*["']?YES/m.test(exactDiff) &&
    !/^\+.*LIVE_DISCORD_UPDATE_STARTED\s*[:=]\s*["']?YES/m.test(exactDiff);
  const hasRepair =
    changedFiles.includes("scripts/start-control-center.ps1") &&
    /\.catch\(\(\)=>process\.exit\(2\)\)"/.test(exactDiff) &&
    /START_CONTROL_CENTER_SQLITE_SMOKE_SYNTAX_VALID/.test(exactDiff);
  const noBootstrapperChange = !changedFiles.includes(
    "scripts/rick-canonical-sync.ps1",
  );
  const allowedPrefixes = [
    "scripts/start-control-center.ps1",
    "scripts/rick-canonical-repo-runtime-slice-a3-smoke.ts",
    "scripts/rick-slice-a3-cc-launcher-sqlite-smoke-repair-live-openai-review.ts",
    "rick/reviews/canonical-repo-runtime-integration/",
    "rick/ACTIVE-PHASE.md",
    "package.json",
  ];
  const unexpected = changedFiles.filter(
    (f) => !allowedPrefixes.some((p) => f === p || f.startsWith(p)),
  );
  const scopeOk = unexpected.length === 0;

  const gatesOk =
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
    noDiscord &&
    noBootstrapperChange;

  const packet = buildSupervisorReviewPacket({
    stageId:
      "canonical-repo-runtime-integration-slice-a3-cc-launcher-sqlite-smoke-repair",
    canonicalStageGoal:
      "SENSITIVE bounded A3 postmerge repair under APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI: fix missing closing paren in scripts/start-control-center.ps1 node:sqlite smoke JS so Windows PS5.1 launcher can start Control Center; keep node:sqlite check, localhost 127.0.0.1:8788, ASCII/PS5.1-safe comments; add regression START_CONTROL_CENTER_SQLITE_SMOKE_SYNTAX_VALID; do not touch A2 bootstrapper / Discord / BOG / Decision D / Multi-Agent. DO NOT MERGE from agent.",
    acceptanceCriteria: [
      "sqlite smoke JS ends with .catch(()=>process.exit(2)) complete parens",
      "START_CONTROL_CENTER_SQLITE_SMOKE_SYNTAX_VALID = YES",
      "node:sqlite capability check preserved (not weakened/removed)",
      "HOST=127.0.0.1 PORT=8788 localhost-only preserved",
      "A2 bootstrapper transport unchanged; no manual reseed required",
      "A3+A2+Slice A+security PASS; walls held; exact hash bind; HUMAN_MERGE_REQUIRED",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-canonical-repo-runtime-slice-a3",
      "smoke:rick-canonical-repo-runtime-slice-a2-wsl-native-wrapper",
      "smoke:rick-canonical-repo-runtime-slice-a2-wsl-transport",
      "smoke:rick-canonical-repo-runtime-slice-a2-repo-detection",
      "smoke:rick-canonical-repo-runtime-slice-a2-bootstrap-runtime",
      "smoke:rick-canonical-repo-runtime-slice-a2",
      "smoke:rick-canonical-repo-runtime-slice-a",
      "security:regression",
    ],
    testResults: [
      { id: "a3_status_ci", passed: a3Ok, detail: a3Ok ? "PASS" : "FAIL" },
      { id: "slice_a", passed: sliceAOk, detail: sliceAOk ? "PASS" : "FAIL" },
      {
        id: "ps51",
        passed: ps51Ok && compat.ok,
        detail: compat.ok ? "PASS" : "FAIL",
      },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "repair_surface", passed: hasRepair, detail: hasRepair ? "YES" : "NO" },
      {
        id: "bootstrapper_unchanged",
        passed: noBootstrapperChange,
        detail: noBootstrapperChange ? "YES" : "NO",
      },
      { id: "scope", passed: scopeOk, detail: scopeOk ? "BOUNDED" : unexpected.join(",") },
      { id: "bog", passed: bog && noBogOpen, detail: bog ? "CLOSED" : "OPEN" },
      {
        id: "walls",
        passed: noDecisionD && noMulti && noDiscord,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "A3 STATUS+CI merged as PR #296 (da30dbe); Windows rick-status CURRENT",
      "Windows start-control-center.ps1 failed: SyntaxError missing ) after argument list in node:sqlite smoke",
      "Michael proved corrected JS exits 0 on same Node 22.23.2 host",
    ],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "Bounded to start-control-center.ps1 sqlite smoke paren + ASCII comment fix + A3 smoke regression + review binder/docs; no bootstrapper transport change",
    },
    securityImpact: [
      "Launcher still requires node:sqlite; still localhost-only; .env untouched",
    ],
    authorityImpact: ["No BOG / Decision D / Multi-Agent expansion"],
    receipts: [
      `diff ${diffHash}`,
      "REAL_WINDOWS_FAILURE: MISSING_CLOSING_PAREN_IN_START_CONTROL_CENTER_NODE_SQLITE_SMOKE",
    ],
    knownLimitations: [
      "Linux agent did not re-run Windows Control Center start; postmerge sync + start remains Michael's next action after merge",
      "Do not manually reseed A2 LocalAppData bootstrapper",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: scopeOk,
    requiredRegressionsPass: a3Ok && sliceAOk && secOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed a3=${a3Ok} a=${sliceAOk} ps51=${ps51Ok} sec=${secOk} compat=${compat.ok} bog=${bog} repair=${hasRepair} scope=${scopeOk} boot=${noBootstrapperChange} unexpected=${unexpected.join(",")}`,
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
      "APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI",
    ROOT_CAUSE:
      "MISSING_CLOSING_PAREN_IN_START_CONTROL_CENTER_NODE_SQLITE_SMOKE",
    START_CONTROL_CENTER_SQLITE_SMOKE_SYNTAX_VALID: "YES",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    DISCORD_AUTO_UPDATE: "NO",
    A2_BOOTSTRAPPER_MANUAL_RESEED_REQUIRED: "NO",
    A3_BOOTSTRAPPER_RESEED_REQUIRED_AFTER_MERGE: "NO",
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
