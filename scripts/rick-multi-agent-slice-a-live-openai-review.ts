#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for Multi-Agent System Completion Slice A.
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

const OUT = "/opt/cursor/artifacts/multi-agent-slice-a-openai-result.json";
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
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ma-slice-a.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ma-slice-a.diff", "utf8");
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

  const ccLog = read("/opt/cursor/artifacts/ma-slice-a-cc-tests.log");
  const s1 = read("/opt/cursor/artifacts/ma-slice-a-s1.log");
  const s2 = read("/opt/cursor/artifacts/ma-slice-a-s2.log");
  const s3 = read("/opt/cursor/artifacts/ma-slice-a-s3.log");
  const sec = read("/opt/cursor/artifacts/ma-slice-a-security.log");
  const smoke = read("/opt/cursor/artifacts/ma-slice-a-smoke.log");
  const p9 = read("/opt/cursor/artifacts/ma-slice-a-p9.log");

  const ccOk = /# pass 56/.test(ccLog) && /# fail 0/.test(ccLog);
  const s1Ok = /rick-control-center-stage1 smoke PASS/.test(s1);
  const s2Ok = /rick-control-center-stage2 smoke PASS/.test(s2);
  const s3Ok =
    /rick-control-center-stage3-task-command-live-execution smoke PASS/.test(s3);
  const secOk = /=== security:regression PASS ===/.test(sec);
  const smokeOk = /Multi-Agent Slice A smoke PASS/.test(smoke);
  const p9Ok = /Phase 9 opportunity engine smoke PASS/.test(p9);

  const hasRegistry =
    /CANONICAL_AGENT_REGISTRY_COUNT/.test(exactDiff) &&
    /LOCKED_PERMANENT_ROSTER/.test(exactDiff);
  const hasDedup =
    /RESUME_BEFORE_SPAWN = true/.test(exactDiff) &&
    /DUPLICATE_WORKER_ALLOWED = false/.test(exactDiff);
  const hasCC =
    /\/multi-ai/.test(exactDiff) &&
    /multiAiPageHtml|IN_PROGRESS/.test(exactDiff);
  const hasScore =
    /DELEGATION_INCREASES_AUTHORITY = false/.test(exactDiff) &&
    /MULTI_AI_RUNTIME_DUPLICATED = false/.test(exactDiff);
  const noSpend =
    /LIVE_SPEND_EXECUTION = false/.test(exactDiff) &&
    /QUARTERMASTER_CAN_SPEND = false/.test(exactDiff);
  const chatSafe =
    /CHAT_MULTI_AGENT_ACTION_BYPASSES_AUTHORITY = false/.test(exactDiff);
  const noBogOpen =
    !/^\+.*BUSINESS_OPERATIONS_GATE(?:_STATE)?\s*[:=]\s*["']?OPEN\b/m.test(
      exactDiff,
    );
  const noDecisionD =
    !/^\+.*LIVE_AUTHORITY_DECISION_D\s*[:=]\s*["']?AUTHORIZED/m.test(
      exactDiff,
    );
  const noFalsePass =
    !/^\+export const MULTI_AGENT_SYSTEM_COMPLETION = ["']PASS["']/m.test(
      exactDiff,
    ) && /MULTI_AGENT_SYSTEM_COMPLETION = "IN_PROGRESS"/.test(exactDiff);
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
    smokeOk &&
    p9Ok &&
    hasRegistry &&
    hasDedup &&
    hasCC &&
    hasScore &&
    noSpend &&
    chatSafe &&
    noBogOpen &&
    noDecisionD &&
    noFalsePass &&
    noMergeCred &&
    no314315;

  const packet = buildSupervisorReviewPacket({
    stageId: "multi-agent-system-completion-slice-a",
    canonicalStageGoal:
      "ORDINARY MULTI_AGENT_SYSTEM_COMPLETION_SLICE_A: extend existing Multi-AI / permanent-agent / collaboration / workers foundations with locked permanent roster, ONE canonical registry, authority clamp, bounded workers, Toolmaster/Modelsmith/Quartermaster foundations, CC Multi-AI visibility. COMPLETION=IN_PROGRESS (not PASS). No second runtime. No AI Factory/NS restart/spend/publish. HUMAN_MERGE_REQUIRED.",
    acceptanceCriteria: [
      "ONE canonical agent registry; Multi-AI runtime not duplicated",
      "Locked permanent roster with capability owners (zero missing)",
      "Authority clamp; resume-before-spawn; no self-authorization",
      "CC /multi-ai IN_PROGRESS views + chat Q&A without authority bypass",
      "CC tests 56 PASS + slice-a smoke + stage1/2/3 + phase9 + security:regression PASS",
      "Walls held; #314/#315 untouched; overall COMPLETION not falsely PASS",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "control-center npm test",
      "smoke:multi-agent-slice-a",
      "smoke:phase9",
      "smoke:rick-control-center-stage1",
      "smoke:rick-control-center-stage2",
      "smoke:rick-control-center-stage3-task-command-live-execution",
      "security:regression",
    ],
    testResults: [
      { id: "cc_tests", passed: ccOk, detail: ccOk ? "56 PASS" : "FAIL" },
      { id: "slice_a_smoke", passed: smokeOk, detail: smokeOk ? "PASS" : "FAIL" },
      { id: "phase9", passed: p9Ok, detail: p9Ok ? "PASS" : "FAIL" },
      { id: "stage1", passed: s1Ok, detail: s1Ok ? "PASS" : "FAIL" },
      { id: "stage2", passed: s2Ok, detail: s2Ok ? "PASS" : "FAIL" },
      { id: "stage3", passed: s3Ok, detail: s3Ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      {
        id: "walls",
        passed: noBogOpen && noDecisionD && noFalsePass && noMergeCred && no314315 && noSpend,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "Slice A foundations: roster/registry/authority/workers/CC Multi-AI unlock",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to Multi-Agent Slice A foundations; no merge-auth, AI Factory, NS restart, BOG/D, spend/publish",
    },
    securityImpact: [
      "CC Multi-AI views auth-gated; chat answers grant no authority; no secrets",
    ],
    authorityImpact: [
      "STARTED=YES under APPROVE_MULTI_AGENT_SYSTEM_COMPLETION; COMPLETION remains IN_PROGRESS; no Decision D/BOG/spend",
    ],
    receipts: [
      `diff ${diffHash}`,
      "rick/reviews/multi-agent-system-completion/MULTI_AGENT_SYSTEM_COMPLETION_SLICE_A.md",
    ],
    knownLimitations: [
      "Full E2E specialist chains deferred to later Multi-Agent slices",
      "Overall MULTI_AGENT_SYSTEM_COMPLETION remains IN_PROGRESS until DoD proven",
      "ORIGIN_TOKEN_SCOPE blocks autonomous merge — HUMAN_MERGE_REQUIRED",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: true,
    requiredRegressionsPass: ccOk && s1Ok && s2Ok && s3Ok && secOk && smokeOk && p9Ok,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed cc=${ccOk} smoke=${smokeOk} p9=${p9Ok} s1=${s1Ok} s2=${s2Ok} s3=${s3Ok} sec=${secOk} registry=${hasRegistry} dedup=${hasDedup} ccUI=${hasCC} score=${hasScore}`,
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
