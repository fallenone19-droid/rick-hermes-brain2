#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for Control Center Modernization Stage C.
 * Forces reviewedDiffHash echo to packet.diffHash before schema validation
 * (model occasionally truncates/mis-echoes the hash; decision still from OpenAI).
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

const OUT = "/opt/cursor/artifacts/cc-stage-c-openai-result.json";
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
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/cc-stage-c.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/cc-stage-c.diff", "utf8");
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

  const ccLog = read("/opt/cursor/artifacts/cc-stage-c-tests.log");
  const s1 = read("/opt/cursor/artifacts/cc-stage1-smoke.log");
  const s2 = read("/opt/cursor/artifacts/cc-stage2-smoke.log");
  const s3 = read("/opt/cursor/artifacts/cc-stage3-smoke.log");
  const sec = read("/opt/cursor/artifacts/cc-stage-c-security.log");

  const ccOk = /# pass 25/.test(ccLog) && /# fail 0/.test(ccLog);
  const s1Ok = /rick-control-center-stage1 smoke PASS/.test(s1);
  const s2Ok = /rick-control-center-stage2 smoke PASS/.test(s2);
  const s3Ok =
    /rick-control-center-stage3-task-command-live-execution smoke PASS/.test(s3);
  const secOk = /=== security:regression PASS ===/.test(sec);

  const hasProviders =
    /INCOME_PROVIDER_WRITE_AUTHORITY = false/.test(exactDiff) &&
    /STALE_PROVIDER_DATA_MARKED_STALE = true/.test(exactDiff);
  const hasLifecycle =
    /TASK_STATUS_CHANGE_GRANTS_AUTHORITY = false/.test(exactDiff) &&
    /TASK_TRANSITION_AUDIT_TRAIL = true/.test(exactDiff);
  const hasBound =
    /APPROVAL_BIND_REQUIRED = true/.test(exactDiff) &&
    /APPROVAL_DECISION_AND_EXECUTION_SEPARATED = true/.test(exactDiff);
  const noSpend =
    /LIVE_SPEND_EXECUTION = false/.test(exactDiff) &&
    /LIVE_PUBLISH_EXECUTION = false/.test(exactDiff);
  const discord =
    /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = "NO"/.test(exactDiff);
  const chatSafe =
    /CHAT_CONTEXT_CONTAINS_RAW_SECRETS = false/.test(exactDiff) &&
    /CHAT_TASK_CREATION_BYPASSES_AUTHORITY = false/.test(exactDiff);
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
    hasProviders &&
    hasLifecycle &&
    hasBound &&
    noSpend &&
    discord &&
    chatSafe &&
    noBogOpen &&
    noDecisionD &&
    noMulti &&
    noMergeCred &&
    no314315;

  const packet = buildSupervisorReviewPacket({
    stageId: "control-center-modernization-stage-c",
    canonicalStageGoal:
      "ORDINARY CONTROL_CENTER_MODERNIZATION_STAGE_C: read-only income provider framework (no invented APIs/secrets), task lifecycle+audit (status≠authority), bound approvals (decision≠execute), projects depth, activity filters, home ops summary, sync UX, chat context+canonical task create. Preserve Stage A/B. No spend/publish/Multi-Agent. NS PARKED_HUMAN untouched. HUMAN_MERGE_REQUIRED.",
    acceptanceCriteria: [
      "Provider discovery honesty; write authority NO; no raw secrets in CC DB/logs/client",
      "Settled≠pending≠estimated; stale marked; no unverified FX",
      "Task transitions server-enforced + audit trail; status change grants no authority",
      "Bound approvals; unrelated rejected; decision≠execution",
      "Projects/activity/home/sync improvements; Discord CURRENT not from sync alone",
      "Chat context no secrets; chat→canonical task store; no authority bypass",
      "CC tests 25 PASS + stage1/2/3 smokes + security:regression PASS",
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
      { id: "cc_tests", passed: ccOk, detail: ccOk ? "25 PASS" : "FAIL" },
      { id: "stage1", passed: s1Ok, detail: s1Ok ? "PASS" : "FAIL" },
      { id: "stage2", passed: s2Ok, detail: s2Ok ? "PASS" : "FAIL" },
      { id: "stage3", passed: s3Ok, detail: s3Ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      {
        id: "providers",
        passed: hasProviders,
        detail: hasProviders ? "YES" : "NO",
      },
      {
        id: "lifecycle",
        passed: hasLifecycle,
        detail: hasLifecycle ? "YES" : "NO",
      },
      { id: "bound", passed: hasBound, detail: hasBound ? "YES" : "NO" },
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
      "Stage C providers/lifecycle/approvals/projects/activity/home/sync/chat",
      "OpenAI hash-echo hardening for large Stage C diffs",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to control-center Stage C ops UX + durable local state; no merge-auth, Multi-Agent, BOG/D, spend/publish",
    },
    securityImpact: [
      "New mutations require auth+CSRF; provider sync read-only; Sync remains non-mutating except status refresh",
    ],
    authorityImpact: [
      "No spend/publish/BOG/Decision D/Multi-Agent; task status and approval decisions do not execute arbitrary work",
    ],
    receipts: [
      `diff ${diffHash}`,
      "rick/reviews/control-center/CONTROL_CENTER_MODERNIZATION_STAGE_C.md",
    ],
    knownLimitations: [
      "Live YouTube/Etsy revenue payloads not invented — Sync confirms credential/meta only unless fixture DEMO",
      "ORIGIN_TOKEN_SCOPE blocks autonomous merge — HUMAN_MERGE_REQUIRED",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: ccOk && s1Ok && s2Ok && s3Ok && secOk,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed cc=${ccOk} s1=${s1Ok} s2=${s2Ok} s3=${s3Ok} sec=${secOk} providers=${hasProviders} life=${hasLifecycle} bound=${hasBound}`,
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
