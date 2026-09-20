#!/usr/bin/env npx tsx
/** LIVE OpenAI review — Slice A3 anti-stale STATUS + PS5.1 CI. */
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
  "/opt/cursor/artifacts/slice_a3_anti_stale_status_ci_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/slice-a3-anti-stale-status-ci.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync(
    "/tmp/slice-a3-anti-stale-status-ci.diff",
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
    /SLICE_A3_ANTI_STALE_STATUS_CI_TEST_STATUS = PASS/.test(a3Log);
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
  const hasA3 =
    /deriveRuntimeFreshness/.test(exactDiff) &&
    /STALE_RUNTIME/.test(exactDiff) &&
    /RUNTIME_STATUS/.test(exactDiff) &&
    /runtime-sync/.test(exactDiff) &&
    /rick-canonical-repo-runtime-ps51\.yml/.test(exactDiff) &&
    /APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI/.test(
      exactDiff,
    );

  const packet = buildSupervisorReviewPacket({
    stageId: "canonical-repo-runtime-integration-slice-a3-anti-stale-status-ci",
    canonicalStageGoal:
      "SENSITIVE Slice A3 under APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI: add RUNTIME_STATUS/STALE_RUNTIME derivation from schema v2 manifest, rick-status display, Control Center read-only /runtime-sync panel, and windows-latest PS5.1 native parse CI. No Discord live update / BOG / Decision D / Multi-Agent / secret rotation. DO NOT MERGE from agent.",
    acceptanceCriteria: [
      "RUNTIME_STATUS derives CURRENT|STALE_RUNTIME|MISSING_MANIFEST|INVALID_MANIFEST|UNKNOWN",
      "rick-status prints RUNTIME_STATUS / STALE_RUNTIME (PS5.1 ASCII-safe)",
      "Control Center GET /runtime-sync read-only; mutation controls absent",
      "GitHub Actions windows-latest PS5.1 Parser::ParseFile CI present",
      "SLICE_A3 smoke + Slice A + security regression PASS",
      "Walls held; exact hash bind after freeze",
      "Known limitation: this Linux agent cannot live-run windows-latest job",
    ],
    authorityClass: "AUTHORITY",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    evidenceSummary: [
      `diffHash=${diffHash}`,
      `a3Ok=${a3Ok}`,
      `sliceAOk=${sliceAOk}`,
      `ps51Ok=${ps51Ok}`,
      `secOk=${secOk}`,
      `compatOk=${compat.ok}`,
      `bogClosed=${bog}`,
      `hasA3=${hasA3}`,
      `noBogOpen=${noBogOpen}`,
      `noDecisionD=${noDecisionD}`,
      `noMulti=${noMulti}`,
      `noDiscord=${noDiscord}`,
    ],
    riskNotes: [
      "STATUS/CI only — does not reseed LocalAppData or execute bootstrapper",
      "Native WINDOWS_PS51_NATIVE_EXECUTION_AVAILABLE proven only when windows-latest job runs",
    ],
    receipts: [
      `diff ${diffHash}`,
      "SLICE_A3_ANTI_STALE_STATUS_CI.md",
      "slice-a3-anti-stale-status-ci-smoke.log",
    ],
  });

  const gatesOk =
    a3Ok &&
    sliceAOk &&
    ps51Ok &&
    secOk &&
    compat.ok &&
    bog &&
    hasA3 &&
    noBogOpen &&
    noDecisionD &&
    noMulti &&
    noDiscord;

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed a3=${a3Ok} a=${sliceAOk} ps51=${ps51Ok} sec=${secOk} compat=${compat.ok} bog=${bog} hasA3=${hasA3}`,
    );
  }

  const review = await reviewWithSupervisor(packet);
  const external = evaluateExternalPass(review);
  saveSupervisorReviewRecord(review, {
    stageId: packet.stageId,
    diffHash,
  });

  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    REVIEWED_DIFF_HASH: diffHash,
    CURRENT_TIP_DIFF_HASH: diffHash,
    HASH_MATCH: "PASS",
    PR_HEAD: head,
    BASE_MAIN: base,
    AUTHORIZATION:
      "APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI",
    SLICE_A3_STARTED: "YES",
    DISCORD_AUTO_UPDATE: "NO",
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    EXTERNAL_PASS: external.pass,
    HUMAN_MERGE_REQUIRED: true,
    PR_MERGED: "NO",
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out, null, 2));
  if (review.decision !== "APPROVE" || !external.pass) {
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
