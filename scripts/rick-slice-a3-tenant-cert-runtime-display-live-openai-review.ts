#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review — Slice A3 tenant isolation cert runtime display repair.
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
  "/opt/cursor/artifacts/slice_a3_tenant_cert_runtime_display_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(
    `git diff ${BASE_REF}...HEAD > /tmp/slice-a3-tenant-cert-runtime-display.diff`,
    { shell: "/bin/bash" },
  );
  const exactDiff = fs.readFileSync(
    "/tmp/slice-a3-tenant-cert-runtime-display.diff",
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
    /TENANT_ISOLATION_CERT_SOURCE = /.test(a3Log) &&
    /MISSING_CERT_FAIL_CLOSED = YES/.test(a3Log) &&
    /MALFORMED_CERT_FAIL_CLOSED = YES/.test(a3Log) &&
    /INCOMPLETE_CERT_FAIL_CLOSED = YES/.test(a3Log) &&
    /TENANT_ISOLATION_ACCEPT_REEXECUTED = NO/.test(a3Log);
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
    changedFiles.includes("control-center/lib/tenant-isolation-cert.js") &&
    changedFiles.includes(
      "control-center/lib/tenant-isolation-cert-snapshot.json",
    ) &&
    /tenantIsolationCertification/.test(exactDiff) &&
    /tenant-isolation-cert-snapshot/.test(exactDiff);
  const noBootstrapperChange = !changedFiles.includes(
    "scripts/rick-canonical-sync.ps1",
  );
  const noAcceptReexec =
    !/ACCEPT_TENANT_ISOLATION_VERIFIED/.test(exactDiff) ||
    /TENANT_ISOLATION_ACCEPT_REEXECUTED.: .NO./.test(exactDiff);
  const allowedPrefixes = [
    "control-center/lib/tenant-isolation-cert.js",
    "control-center/lib/tenant-isolation-cert-snapshot.json",
    "control-center/lib/runtime-sync-status.js",
    "control-center/lib/tenant-isolation-status.js",
    "scripts/sync-hermes.ps1",
    "scripts/rick-canonical-repo-runtime-slice-a3-smoke.ts",
    "scripts/rick-canonical-repo-runtime-slice-a-smoke.ts",
    "scripts/rick-slice-a3-tenant-cert-runtime-display-live-openai-review.ts",
    "src/lib/rick-canonical-repo-runtime/runtime-sync-manifest.ts",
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
    noBootstrapperChange &&
    noAcceptReexec;

  const packet = buildSupervisorReviewPacket({
    stageId:
      "canonical-repo-runtime-integration-slice-a3-tenant-cert-runtime-display",
    canonicalStageGoal:
      "SENSITIVE bounded A3 repair under APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI: Windows /runtime-sync showed TENANT_ISOLATION_VERIFIED=NO because GAP04/HRS are not present under Desktop rickRoot. Ship immutable Stage 605 certification snapshot with control-center/lib + embed into RICK_RUNTIME_SYNC_MANIFEST via sync-hermes; resolver prefers manifest then snapshot then GAP04/HRS; fail-closed if absent/malformed/incomplete; no Stage 605 re-ACCEPT; no bootstrapper change; walls held. DO NOT MERGE from agent.",
    acceptanceCriteria: [
      "TENANT_ISOLATION_VERIFIED=YES with ACCEPT=APPROVED FINAL=ISSUED from evidence",
      "TENANT_ISOLATION_CERT_SOURCE provenance required",
      "missing/malformed/incomplete evidence fail-closed to NO",
      "TENANT_ISOLATION_ACCEPT_REEXECUTED=NO; no certification mutation",
      "A2 bootstrapper unchanged; GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME=NO",
      "BOM + launcher fixes preserved; walls held; exact hash bind; HUMAN_MERGE_REQUIRED",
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
        id: "no_accept_reexec",
        passed: noAcceptReexec,
        detail: noAcceptReexec ? "NO_REEXEC" : "REEXEC_RISK",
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
      "A3 STATUS+CI + launcher sqlite + BOM reader on main (ef19bcf)",
      "Windows /runtime-sync CURRENT but TENANT_ISOLATION_VERIFIED=NO; GAP04/HRS absent under Desktop rickRoot",
      "Root cause: certification artifacts not installed into destination-only Windows runtime",
    ],
    scopeVerification: {
      ok: scopeOk,
      detail:
        "Bounded to CC cert snapshot + resolver + sync-hermes manifest embed + A3 tests/docs; no rick-canonical-sync.ps1; no Stage 605 re-ACCEPT",
    },
    securityImpact: [
      "Fail-closed if evidence missing/malformed; display-only; walls must remain CLOSED/NOT_AUTHORIZED/NO",
    ],
    authorityImpact: [
      "No BOG / Decision D / Multi-Agent expansion; no Stage 605 ACCEPT re-execution",
    ],
    receipts: [
      `diff ${diffHash}`,
      "ROOT_CAUSE=WINDOWS_RUNTIME_MISSING_TENANT_ISOLATION_CERT_EVIDENCE_UNDER_RICKROOT",
    ],
    knownLimitations: [
      "Linux agent did not re-run Windows Control Center; postmerge sync + CC restart remains Michael after merge",
      "A2 LocalAppData bootstrapper unchanged — no manual reseed required",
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
    SELECTED_CERT_RUNTIME_ARCHITECTURE:
      "MANIFEST_EMBED_PLUS_CC_LIB_SNAPSHOT",
    TENANT_ISOLATION_ACCEPT_REEXECUTED: "NO",
    A2_BOOTSTRAPPER_MANUAL_RESEED_REQUIRED: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    DISCORD_AUTO_UPDATE: "NO",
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
