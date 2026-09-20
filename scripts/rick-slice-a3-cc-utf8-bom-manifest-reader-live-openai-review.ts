#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Slice A3 Control Center UTF-8 BOM manifest reader repair.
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
  "/opt/cursor/artifacts/slice_a3_cc_utf8_bom_manifest_reader_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    `git diff ${BASE_REF}...HEAD > /tmp/slice-a3-cc-utf8-bom-manifest-reader.diff`,
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync(
    "/tmp/slice-a3-cc-utf8-bom-manifest-reader.diff",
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
    /RUNTIME_SYNC_MANIFEST_UTF8_BOM_ACCEPTED = YES/.test(a3Log) &&
    /RUNTIME_SYNC_MANIFEST_NORMAL_UTF8_ACCEPTED = YES/.test(a3Log) &&
    /RUNTIME_SYNC_MANIFEST_MALFORMED_JSON_NOT_ACCEPTED = YES/.test(a3Log) &&
    /BOM_MANIFEST_LOADER_FOUND = YES/.test(a3Log);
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
    changedFiles.includes("control-center/lib/runtime-sync-status.js") &&
    exactDiff.includes("\\uFEFF") &&
    /\.replace\(\/\^\\uFEFF\//.test(exactDiff);
  const noBootstrapperChange = !changedFiles.includes(
    "scripts/rick-canonical-sync.ps1",
  );
  const ccOnlyDiff = execSync(
    `git diff ${BASE_REF}...HEAD -- control-center/lib/runtime-sync-status.js`,
    { encoding: "utf8" },
  );
  const noPathOrderChange =
    !/runtimeSyncManifestCandidates/.test(ccOnlyDiff) &&
    !/LOCALAPPDATA/.test(ccOnlyDiff) &&
    !/RICK_WINDOWS_RUNTIME/.test(ccOnlyDiff);
  const allowedPrefixes = [
    "control-center/lib/runtime-sync-status.js",
    "scripts/rick-canonical-repo-runtime-slice-a3-smoke.ts",
    "scripts/rick-slice-a3-cc-utf8-bom-manifest-reader-live-openai-review.ts",
    "rick/reviews/canonical-repo-runtime-integration/",
    "rick/ACTIVE-PHASE.md",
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
      "canonical-repo-runtime-integration-slice-a3-cc-utf8-bom-manifest-reader",
    canonicalStageGoal:
      "SENSITIVE bounded A3 postmerge repair under APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI: Control Center tryReadJson must strip exactly one leading UTF-8 BOM (U+FEFF / EF BB BF) before JSON.parse so Windows PowerShell-written RICK_RUNTIME_SYNC_MANIFEST.json loads; keep path candidates, auth gate, read-only /runtime-sync, launcher sqlite fix, A2 bootstrapper unchanged. DO NOT MERGE from agent.",
    acceptanceCriteria: [
      "RUNTIME_SYNC_MANIFEST_UTF8_BOM_ACCEPTED = YES (EF BB BF 7B fixture)",
      "RUNTIME_SYNC_MANIFEST_NORMAL_UTF8_ACCEPTED = YES",
      "RUNTIME_SYNC_MANIFEST_MALFORMED_JSON_NOT_ACCEPTED = YES",
      "BOM_MANIFEST_LOADER_FOUND = YES; candidate order unchanged",
      "CONTROL_CENTER_RUNTIME_SYNC read-only + auth gate preserved",
      "A2 bootstrapper transport unchanged; walls held; exact hash bind; HUMAN_MERGE_REQUIRED",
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
      {
        id: "path_order",
        passed: noPathOrderChange,
        detail: noPathOrderChange ? "UNCHANGED" : "CHANGED",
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
      "A3 STATUS+CI merged PR #296; CC launcher sqlite paren repaired PR #298 (3a235ac)",
      "Windows CC live: GET /runtime-sync 200 but MISSING_MANIFEST despite LocalAppData\\hermes manifest",
      "Proven: first bytes EF BB BF 7B; Node JSON.parse fails on BOM; path candidates correct",
    ],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "Bounded to runtime-sync-status.js BOM strip + A3 smoke regression + review binder/docs; no bootstrapper / path-order / Discord / BOG changes",
    },
    securityImpact: [
      "Read-only loader still fails closed on malformed JSON; auth gate unchanged; .env untouched",
    ],
    authorityImpact: ["No BOG / Decision D / Multi-Agent expansion"],
    receipts: [
      `diff ${diffHash}`,
      "ROOT_CAUSE=UTF8_BOM_FROM_WINDOWS_POWERSHELL_MANIFEST_CAUSES_NODE_JSON_PARSE_FAILURE",
    ],
    knownLimitations: [
      "Linux agent did not re-run Windows Control Center; postmerge sync + restart remains Michael after merge",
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
      "UTF8_BOM_FROM_WINDOWS_POWERSHELL_MANIFEST_CAUSES_NODE_JSON_PARSE_FAILURE",
    RUNTIME_SYNC_MANIFEST_UTF8_BOM_ACCEPTED: "YES",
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
