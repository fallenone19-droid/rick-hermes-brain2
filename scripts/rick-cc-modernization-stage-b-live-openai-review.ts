#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for Control Center Modernization Stage B.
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

const OUT = "/opt/cursor/artifacts/cc-stage-b-openai-result.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function main() {
  if (openaiSecretStatus() === "ABSENT") throw new Error("OPENAI_API_KEY absent");
  if (
    BUSINESS_OPERATIONS_GATE !== true ||
    BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED"
  ) {
    throw new Error("BOG must be CLOSED");
  }

  execSync("git fetch origin main", { stdio: "inherit" });
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/cc-stage-b.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/cc-stage-b.diff", "utf8");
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

  const ccLog = read("/opt/cursor/artifacts/cc-stage-b-tests.log");
  const s1 = read("/opt/cursor/artifacts/cc-stage1-smoke.log");
  const s2 = read("/opt/cursor/artifacts/cc-stage2-smoke.log");
  const s3 = read("/opt/cursor/artifacts/cc-stage3-smoke.log");
  const sec = read("/opt/cursor/artifacts/cc-stage-b-security.log");

  const ccOk = /# pass 19/.test(ccLog) && /# fail 0/.test(ccLog);
  const s1Ok = /rick-control-center-stage1 smoke PASS/.test(s1);
  const s2Ok = /rick-control-center-stage2 smoke PASS/.test(s2);
  const s3Ok =
    /rick-control-center-stage3-task-command-live-execution smoke PASS/.test(
      s3,
    );
  const secOk = /=== security:regression PASS ===/.test(sec);
  const hasChat =
    /CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY = false/.test(exactDiff) &&
    /RICK_CHAT_PROVIDER = "ollama-cloud"/.test(exactDiff);
  const hasTasks =
    /TASK_DUPLICATE_AUTHORITY_SYSTEM_CREATED = false/.test(exactDiff) &&
    /TASK_STORAGE_DURABLE = true/.test(exactDiff);
  const noFakeMoney =
    /FAKE_FINANCIAL_DATA_USED = false/.test(exactDiff) &&
    /ESTIMATED_COUNTS_AS_ACTUAL = false/.test(exactDiff) &&
    /PENDING_COUNTS_AS_ACTUAL = false/.test(exactDiff);
  const noGoalSpend =
    /GOAL_GRANTS_SPENDING_AUTHORITY = false/.test(exactDiff) &&
    /GOAL_PROGRESS_USES_SETTLED_REVENUE = true/.test(exactDiff);
  const noArbApprove =
    /GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION = false/.test(exactDiff);
  const discordRule =
    /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = "NO"/.test(exactDiff);
  const atomic =
    /CONTROL_CENTER_USER_STATE_ATOMIC_WRITE = true/.test(exactDiff);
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
  const noMergeCred =
    !changedFiles.some((f) => f.includes("origin-merge-auth"));
  const no314315 =
    !changedFiles.some(
      (f) =>
        f.includes("night-shift-merge-capability") ||
        f.includes("ORIGIN_TOKEN_SCOPE_REPAIR"),
    );

  const gatesOk =
    ccOk &&
    s1Ok &&
    s2Ok &&
    s3Ok &&
    secOk &&
    hasChat &&
    hasTasks &&
    noFakeMoney &&
    noGoalSpend &&
    noArbApprove &&
    discordRule &&
    atomic &&
    noBogOpen &&
    noDecisionD &&
    noMulti &&
    noMergeCred &&
    no314315;

  const packet = buildSupervisorReviewPacket({
    stageId: "control-center-modernization-stage-b",
    canonicalStageGoal:
      "ORDINARY CONTROL_CENTER_MODERNIZATION_STAGE_B: real Chat (Ollama Cloud glm-5.3; chat≠authority), durable task create/manage on existing SQLite (no second authority), income adapters + MANUAL (settled≠pending≠estimated; no fake data), Money Goals CRUD + settled-only progress + Goal Strategy (no spend/publish/BOG), Approvals human-attention inbox (no arbitrary execute), Activity + Home real/unknown states, Sync Check Again read-only. Preserve Stage A/System routes. Walls held. HUMAN_MERGE_REQUIRED (ORIGIN_TOKEN_SCOPE).",
    acceptanceCriteria: [
      "Chat backend wired; UNAVAILABLE when no key; no fabricated reply; CHAT_MESSAGE_GRANTS_SENSITIVE_AUTHORITY=NO",
      "Tasks create/persist/validate; TASK_DUPLICATE_AUTHORITY_SYSTEM_CREATED=NO",
      "Income adapters NOT_CONNECTED + MANUAL; ESTIMATED/PENDING not counted as actual",
      "Money Goals CRUD; GOAL_PROGRESS_USES_SETTLED_REVENUE=YES; goal≠spend/publish/BOG",
      "Approvals aggregate real attention; GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION=NO",
      "Home real/unknown; Sync Check Again GET-only; Discord CURRENT not from sync alone",
      "New mutations: auth + CSRF; atomic user-state writes",
      "CC tests 19 PASS + stage1/2/3 smokes + security:regression PASS",
      "No Multi-Agent; no merge-credential; #314/#315 untouched",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "control-center npm test",
      "smoke:rick-control-center-stage1",
      "smoke:rick-control-center-stage2",
      "smoke:rick-control-center-stage3-task-command-live-execution",
      "security:regression",
    ],
    testResults: [
      { id: "cc_tests", passed: ccOk, detail: ccOk ? "19 PASS" : "FAIL" },
      { id: "stage1", passed: s1Ok, detail: s1Ok ? "PASS" : "FAIL" },
      { id: "stage2", passed: s2Ok, detail: s2Ok ? "PASS" : "FAIL" },
      { id: "stage3", passed: s3Ok, detail: s3Ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "chat", passed: hasChat, detail: hasChat ? "YES" : "NO" },
      { id: "tasks", passed: hasTasks, detail: hasTasks ? "YES" : "NO" },
      {
        id: "no_fake_money",
        passed: noFakeMoney,
        detail: noFakeMoney ? "YES" : "NO",
      },
      {
        id: "goal_settled_only",
        passed: noGoalSpend,
        detail: noGoalSpend ? "YES" : "NO",
      },
      {
        id: "approvals_safe",
        passed: noArbApprove,
        detail: noArbApprove ? "YES" : "NO",
      },
      {
        id: "walls",
        passed: noBogOpen && noDecisionD && noMulti && noMergeCred && no314315,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "Stage B chat/tasks/income/goals/approvals/home",
      "Tenant column gate useTenantBindingWrites for v4-without-v3",
      "Stage A money-goals constant string preserved in UI",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to control-center Stage B UX + durable local state + docs/smoke/review; no merge-auth, no Multi-Agent, no BOG/D, no #314/#315",
    },
    securityImpact: [
      "New POST /chat /tasks /income/manual /money-goals require auth+CSRF; Sync remains GET-only",
    ],
    authorityImpact: [
      "Chat/task/goal/income never grant spend/publish/BOG/Decision D/Multi-Agent",
    ],
    receipts: [
      `diff ${diffHash}`,
      "rick/reviews/control-center/CONTROL_CENTER_MODERNIZATION_STAGE_B.md",
    ],
    knownLimitations: [
      "External income OAuth not implemented — Connect = COMING NEXT",
      "Ollama key required for live chat replies",
      "ORIGIN_TOKEN_SCOPE blocks autonomous merge — HUMAN_MERGE_REQUIRED",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: ccOk && s1Ok && s2Ok && s3Ok && secOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed cc=${ccOk} s1=${s1Ok} s2=${s2Ok} s3=${s3Ok} sec=${secOk} chat=${hasChat} tasks=${hasTasks} money=${noFakeMoney} goal=${noGoalSpend} appr=${noArbApprove} discord=${discordRule} atomic=${atomic}`,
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
      authorityClass: "DEVELOPMENT",
    },
    review,
    humanRequired: true,
    mergeEligibility: "HUMAN",
  });

  const out = {
    OPENAI_DECISION: review.decision,
    OPENAI_REVIEW_ID: review.reviewId,
    OPENAI_PROVIDER: review.provider,
    OPENAI_MODEL: review.model,
    REVIEWED_DIFF_HASH: review.reviewedDiffHash || packet.diffHash,
    CURRENT_TIP_DIFF_HASH: diffHash,
    HASH_MATCH:
      (review.reviewedDiffHash || packet.diffHash) === diffHash
        ? "PASS"
        : "FAIL",
    EXTERNAL_PASS: external.ok,
    PR_HEAD: head,
    HUMAN_MERGE_REQUIRED: true,
    STAGE: packet.stageId,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
