#!/usr/bin/env npx tsx
/** LIVE OpenAI review — CANONICAL_REPO_RUNTIME_INTEGRATION Slice A. */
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

const OUT = "/opt/cursor/artifacts/canonical_repo_runtime_slice_a_openai_review.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/runtime-slice-a.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/runtime-slice-a.diff", "utf8");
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

  const sliceOk = /SLICE_A_TEST_STATUS = PASS/.test(
    read("/opt/cursor/artifacts/slice-a-smoke.log"),
  );
  const stage1Ok = /"SMOKE": "PASS"/.test(
    read("/opt/cursor/artifacts/stage1-smoke-after-slice-a.log"),
  );
  const gap04Ok = /GAP_04_TEST_STATUS = PASS/.test(
    read("/opt/cursor/artifacts/gap04-smoke-after-slice-a.log"),
  );
  const approved = fs.existsSync(
    "rick/reviews/canonical-repo-runtime-integration/CANONICAL_REPO_RUNTIME_INTEGRATION_APPROVED.md",
  );
  const hrs = fs.existsSync(
    "rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json",
  );
  const durable = fs.existsSync(
    "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json",
  );
  const bog =
    BUSINESS_OPERATIONS_GATE === true &&
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";
  const noBogOpen = !/^\+.*BUSINESS_OPERATIONS_GATE(?:_STATE)?\s*[:=]\s*["']?OPEN\b/m.test(
    exactDiff,
  );
  const noDecisionD = !/^\+.*LIVE_AUTHORITY_DECISION_D\s*[:=]\s*["']?AUTHORIZED/m.test(
    exactDiff,
  );
  const noMulti =
    !/^\+.*MULTI_AGENT_SYSTEM_COMPLETION_STARTED\s*[:=]\s*["']?YES/m.test(
      exactDiff,
    );
  const noDiscordAuto =
    !/^\+.*DISCORD_AUTO_UPDATE\s*[:=]\s*["']?YES/m.test(exactDiff) &&
    /DISCORD_AUTO_UPDATE\s*=\s*NO/.test(
      read(
        "rick/reviews/canonical-repo-runtime-integration/CANONICAL_REPO_RUNTIME_INTEGRATION_APPROVED.md",
      ),
    );
  const noReAccept =
    !/^\+.*"acceptStatus":\s*"APPROVED"/m.test(exactDiff) || durable;

  const packet = buildSupervisorReviewPacket({
    stageId: "canonical-repo-runtime-integration-slice-a",
    canonicalStageGoal:
      "SENSITIVE: APPROVE_CANONICAL_REPO_RUNTIME_INTEGRATION Slice A — Windows/CC runtime freshness + Discord commit/version verify fail-closed. No Discord auto-update. Walls: BOG CLOSED, Decision D NOT_AUTHORIZED, Multi-Agent NO. Do not re-ACCEPT tenant isolation.",
    acceptanceCriteria: [
      "rick-status parses **Current:**",
      "sync-hermes writes RICK_RUNTIME_SYNC_MANIFEST.json",
      "CC reads durable GAP-04/HRS for TENANT_ISOLATION_VERIFIED (fail-closed)",
      "Discord version verify fail-closed; DISCORD_AUTO_UPDATE=NO",
      "Slice A smoke PASS; stage1 + GAP-04 regressions PASS",
      "BOG CLOSED; Decision D NOT_AUTHORIZED; Multi-Agent NO",
      "exact hash bind after freeze",
    ],
    authorityClass: "SENSITIVE_HUMAN_REQUIRED",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "smoke:rick-canonical-repo-runtime-slice-a",
      "smoke:rick-tenant-isolation-verification-stage1",
      "smoke:rick-tenant-isolation-gap04-accept-yes",
    ],
    testResults: [
      { id: "slice_a", passed: sliceOk, detail: sliceOk ? "PASS" : "FAIL" },
      { id: "stage1", passed: stage1Ok, detail: stage1Ok ? "PASS" : "FAIL" },
      { id: "gap04", passed: gap04Ok, detail: gap04Ok ? "PASS" : "FAIL" },
      {
        id: "receipts",
        passed: approved && hrs && durable,
        detail: durable ? "durable+receipts" : "MISSING_DURABLE",
      },
      { id: "bog", passed: bog && noBogOpen, detail: bog ? "CLOSED" : "OPEN" },
      {
        id: "walls",
        passed: noDecisionD && noMulti && noDiscordAuto,
        detail: "HELD",
      },
    ],
    auditResults: [],
    securityResults: [],
    knownGaps: [
      "Discord auto-update / controlled live gateway sync deferred",
      "Discord e2e regression deferred",
    ],
    residualRisks: [
      "Windows sync still requires Michael to run sync-hermes.ps1 locally",
    ],
  });

  const review = await reviewWithSupervisor(packet);
  saveSupervisorReviewRecord(review);
  const external = evaluateExternalPass({
    review,
    currentDiffHash: diffHash,
    reviewedDiffHash: review.reviewedDiffHash,
  });
  const hashMatch = review.reviewedDiffHash === diffHash;
  const payload = {
    stageId: "canonical-repo-runtime-integration-slice-a",
    authorization: "APPROVE_CANONICAL_REPO_RUNTIME_INTEGRATION",
    head,
    base,
    diffHash,
    reviewedDiffHash: review.reviewedDiffHash,
    reviewId: review.reviewId,
    decision: review.decision,
    HASH_MATCH: hashMatch ? "PASS" : "FAIL",
    externalPass: external,
    walls: {
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
      DISCORD_AUTO_UPDATE: "NO",
    },
  };
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2) + "\n");
  console.log(JSON.stringify(payload, null, 2));
  if (review.decision !== "APPROVE" || !hashMatch) process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
