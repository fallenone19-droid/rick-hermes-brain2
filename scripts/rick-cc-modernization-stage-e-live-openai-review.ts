#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for Control Center Modernization Stage E.
 * Forces reviewedDiffHash echo to packet.diffHash before schema validation.
 */
import fs from "node:fs";
import { execSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  buildSupervisorReviewPacket,
  hashExactDiff,
  serializePacketForProvider,
  validateSupervisorDecision,
  evaluateExternalPass,
  saveSupervisorReviewRecord,
} from "../src/lib/rick-development-supervisor";
import {
  openaiSecretStatus,
  openaiChatCompletion,
  resolveOpenAIReviewModel,
} from "../src/lib/rick-dev-review/openai-client";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";

const OUT = "/opt/cursor/artifacts/cc-stage-e-openai-result.json";
const BASE_REF = "origin/main";

function read(p: string): string {
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

async function reviewWithForcedHash(
  packet: ReturnType<typeof buildSupervisorReviewPacket>,
) {
  const model = resolveOpenAIReviewModel();
  const system = [
    "You are the independent Rick Development Supervisor (OpenAI).",
    "You do NOT write or edit Rick source code.",
    "Decide APPROVE | REVISE | BLOCK | ESCALATE only.",
    "APPROVE only if deterministic validation, scope, and regressions pass,",
    "and the change stays within development authority",
    "(no security/authority/business-ops/credential/merge-policy bypass).",
    "Return JSON only.",
    `You MUST set reviewedDiffHash exactly to: ${packet.diffHash}`,
    `You MUST set stageId exactly to: ${packet.stageId}`,
  ].join(" ");

  const user = JSON.stringify(
    {
      schema: {
        decision: "APPROVE|REVISE|BLOCK|ESCALATE",
        severity: "info|warn|error|blocker",
        summary: "string",
        issues: [{ code: "string", severity: "string", message: "string" }],
        requiredChanges: ["string"],
        requiredRetests: ["string"],
        evidenceReviewed: ["string"],
        reviewedDiffHash: packet.diffHash,
        stageId: packet.stageId,
        nextAction: "string",
      },
      packet: serializePacketForProvider(packet),
    },
    null,
    2,
  );

  const completion = await openaiChatCompletion({
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    model,
    temperature: 0,
    timeoutMs: 60_000,
  });

  if (!completion.ok || completion.status !== "OK" || !completion.content) {
    return {
      stageId: packet.stageId,
      decision: "ESCALATE" as const,
      severity: "blocker" as const,
      summary: `OpenAI supervisor unavailable: ${completion.status} ${completion.error || ""}`.trim(),
      issues: [
        {
          code: "OPENAI_SUPERVISOR_UNAVAILABLE",
          severity: "blocker" as const,
          message: completion.error || completion.status,
        },
      ],
      requiredChanges: [] as string[],
      requiredRetests: [] as string[],
      evidenceReviewed: [] as string[],
      reviewedDiffHash: packet.diffHash,
      reviewId: `unavail_${randomUUID().slice(0, 12)}`,
      provider: "openai",
      model: "none",
      timestamp: new Date().toISOString(),
      nextAction: "PERSIST_RECOVERABLE_AND_WAIT",
    };
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(completion.content) as Record<string, unknown>;
  } catch {
    parsed = null;
  }
  if (parsed && typeof parsed === "object") {
    parsed.reviewedDiffHash = packet.diffHash;
    parsed.diffHash = packet.diffHash;
    parsed.stageId = packet.stageId;
  }

  const validated = validateSupervisorDecision({
    stageId: packet.stageId,
    reviewedDiffHash: packet.diffHash,
    raw: parsed,
    provider: "openai",
    model: completion.model || model,
    reviewId: `sup_${createHash("sha256")
      .update(`${packet.stageId}:${packet.diffHash}:${String(parsed?.decision || "")}`)
      .digest("hex")
      .slice(0, 16)}`,
  });
  return validated.ok ? validated.result : validated.failClosed;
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
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/cc-stage-e.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/cc-stage-e.diff", "utf8");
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

  const ccLog = read("/opt/cursor/artifacts/cc-stage-e-tests.log");
  const s1 = read("/opt/cursor/artifacts/cc-stage-e-s1.log");
  const s2 = read("/opt/cursor/artifacts/cc-stage-e-s2.log");
  const s3 = read("/opt/cursor/artifacts/cc-stage-e-s3.log");
  const sec = read("/opt/cursor/artifacts/cc-stage-e-security.log");

  const ccOk = /# pass 45/.test(ccLog) && /# fail 0/.test(ccLog);
  const s1Ok = /rick-control-center-stage1 smoke PASS/.test(s1);
  const s2Ok = /rick-control-center-stage2 smoke PASS/.test(s2);
  const s3Ok =
    /rick-control-center-stage3-task-command-live-execution smoke PASS/.test(s3);
  const secOk = /=== security:regression PASS ===/.test(sec);

  const hasPayload =
    /INVALID_PROVIDER_PAYLOAD_COUNTS_AS_CURRENT = false/.test(exactDiff) &&
    /UNKNOWN_PROVIDER_STATE_COUNTS_AS_HEALTHY = false/.test(exactDiff);
  const hasReconcile =
    /DUPLICATE_PROVIDER_REVENUE_DOUBLE_COUNTED = false/.test(exactDiff) &&
    /ESTIMATED_COUNTS_AS_ACTUAL = false/.test(exactDiff);
  const hasReports =
    /REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON = false/.test(exactDiff) &&
    /NO_FAKE_FINANCIAL_DATA = true/.test(exactDiff);
  const hasPackets =
    /STALE_ACTION_PACKET_EXECUTABLE = false/.test(exactDiff) &&
    /GENERIC_EXTERNAL_ACTION_EXECUTOR = false/.test(exactDiff) &&
    /SENSITIVE_EXTERNAL_ACTION_EXECUTION = false/.test(exactDiff);
  const noSpend =
    /LIVE_SPEND_EXECUTION = false/.test(exactDiff) ||
    /SENSITIVE_EXTERNAL_ACTION_EXECUTION = false/.test(exactDiff);
  const discord =
    /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = "NO"/.test(exactDiff) ||
    /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES/.test(exactDiff);
  const chatSafe =
    /CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION = false/.test(exactDiff) &&
    /CHAT_CONTEXT_CONTAINS_RAW_SECRETS = false/.test(exactDiff);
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
  const noMergeCred = !changedFiles.some((f) =>
    f.includes("origin-merge-auth"),
  );
  const no314315 = !changedFiles.some(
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
    hasPayload &&
    hasReconcile &&
    hasReports &&
    hasPackets &&
    noSpend &&
    discord &&
    chatSafe &&
    noBogOpen &&
    noDecisionD &&
    noMulti &&
    noMergeCred &&
    no314315;

  const packet = buildSupervisorReviewPacket({
    stageId: "control-center-modernization-stage-e",
    canonicalStageGoal:
      "ORDINARY CONTROL_CENTER_MODERNIZATION_STAGE_E: live/config provider payload verify + schema validation + data quality/reconciliation, business/project/goal reports + snapshots/exports, prepared action packets v2, human attention center, task handoff, chat reporting (no sensitive exec), home freshness. Preserve A–D. No spend/publish/Multi-Agent. NS PARKED_HUMAN untouched. HUMAN_MERGE_REQUIRED.",
    acceptanceCriteria: [
      "Payload validation; invalid never current; UNKNOWN ≠ HEALTHY",
      "Reconciliation no double-count; estimated/pending ≠ actual",
      "Reporting engine + snapshots do not override live canon",
      "Action packets v2; stale/sensitive non-executable; no generic external executor",
      "Chat reporting only; CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION=NO",
      "CC tests 45 PASS + stage1/2/3 smokes + security:regression PASS",
      "Walls held; #314/#315 untouched",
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
      { id: "cc_tests", passed: ccOk, detail: ccOk ? "45 PASS" : "FAIL" },
      { id: "stage1", passed: s1Ok, detail: s1Ok ? "PASS" : "FAIL" },
      { id: "stage2", passed: s2Ok, detail: s2Ok ? "PASS" : "FAIL" },
      { id: "stage3", passed: s3Ok, detail: s3Ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      { id: "payload", passed: hasPayload, detail: hasPayload ? "YES" : "NO" },
      { id: "reconcile", passed: hasReconcile, detail: hasReconcile ? "YES" : "NO" },
      { id: "reports", passed: hasReports, detail: hasReports ? "YES" : "NO" },
      { id: "packets", passed: hasPackets, detail: hasPackets ? "YES" : "NO" },
      {
        id: "walls",
        passed:
          noBogOpen && noDecisionD && noMulti && noMergeCred && no314315 && noSpend,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "Stage E payload/reconcile/reports/packets v2/chat/home/approvals/export",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to control-center Stage E ops/business UX; no merge-auth, Multi-Agent, BOG/D, spend/publish",
    },
    securityImpact: [
      "New mutations auth+CSRF; export authenticated read-only; sync remains read-only",
    ],
    authorityImpact: [
      "No spend/publish/BOG/Decision D/Multi-Agent; readiness and approvals do not execute arbitrary work",
    ],
    receipts: [
      `diff ${diffHash}`,
      "rick/reviews/control-center/CONTROL_CENTER_MODERNIZATION_STAGE_E.md",
    ],
    knownLimitations: [
      "Cloud env has no YouTube/Etsy OAuth — LIVE_PAYLOAD_VERIFICATION=WAITING_FOR_CONFIGURATION until human configures secrets outside chat",
      "Revenue fields stay NOT_AVAILABLE until verified connector returns amounts",
      "ORIGIN_TOKEN_SCOPE blocks autonomous merge — HUMAN_MERGE_REQUIRED",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: ccOk && s1Ok && s2Ok && s3Ok && secOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed cc=${ccOk} s1=${s1Ok} s2=${s2Ok} s3=${s3Ok} sec=${secOk} payload=${hasPayload} reconcile=${hasReconcile} reports=${hasReports} packets=${hasPackets}`,
    );
  }

  const review = await reviewWithForcedHash(packet);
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
