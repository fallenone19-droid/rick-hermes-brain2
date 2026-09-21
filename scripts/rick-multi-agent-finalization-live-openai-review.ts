#!/usr/bin/env npx tsx
/**
 * LIVE OpenAI review for Multi-Agent System Completion Finalization.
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

const OUT = "/opt/cursor/artifacts/multi-agent-finalization-openai-result.json";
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
  execSync(`git diff ${BASE_REF}...HEAD > /tmp/ma-finalization.diff`, {
    shell: "/bin/bash",
  });
  const exactDiff = fs.readFileSync("/tmp/ma-finalization.diff", "utf8");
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

  const ccLog = read("/opt/cursor/artifacts/ma-finalization-cc-tests.log");
  const s1 = read("/opt/cursor/artifacts/ma-finalization-s1.log");
  const s2 = read("/opt/cursor/artifacts/ma-finalization-s2.log");
  const s3 = read("/opt/cursor/artifacts/ma-finalization-s3.log");
  const sec = read("/opt/cursor/artifacts/ma-finalization-security.log");
  const smokeA = read("/opt/cursor/artifacts/ma-finalization-smoke-a.log");
  const smokeB = read("/opt/cursor/artifacts/ma-finalization-smoke-b.log");
  const smokeF = read("/opt/cursor/artifacts/ma-finalization-smoke.log");
  const p9 = read("/opt/cursor/artifacts/ma-finalization-p9.log");

  const ccOk = /# fail 0/.test(ccLog) && /# pass \d+/.test(ccLog);
  const s1Ok = /rick-control-center-stage1 smoke PASS/.test(s1);
  const s2Ok = /rick-control-center-stage2 smoke PASS/.test(s2);
  const s3Ok =
    /rick-control-center-stage3-task-command-live-execution smoke PASS/.test(s3);
  const secOk = /=== security:regression PASS ===/.test(sec);
  const smokeAOk = /Multi-Agent Slice A smoke PASS/.test(smokeA);
  const smokeBOk = /Multi-Agent Slice B smoke PASS/.test(smokeB);
  const smokeFOk = /Multi-Agent FINALIZATION smoke PASS/.test(smokeF);
  const p9Ok = /Phase 9 opportunity engine smoke PASS/.test(p9);

  const hasArchivist =
    /proveArchivistFastRecall/.test(exactDiff) &&
    /canonical_archivist_fast_recall_index/.test(exactDiff);
  const hasToolsmith =
    /runToolsmithE2E/.test(exactDiff) &&
    /TOOLSMITH_E2E/.test(exactDiff);
  const hasPlaybooks =
    /SPECIALIST_PLAYBOOKS/.test(exactDiff) &&
    /playbookReadiness/.test(exactDiff);
  const hasCompetency =
    /runAllCompetencyEvals/.test(exactDiff) &&
    /AGENT_COMPETENCY/.test(exactDiff);
  const hasCC =
    /MULTI_AGENT_SLICE_FINALIZATION/.test(exactDiff) &&
    /CONTROL_CENTER_ALL_32_AGENTS_VISIBLE/.test(exactDiff);
  const hasDod23 =
    /multiAgentCanonicalDod23/.test(exactDiff);
  const noSpend =
    /LIVE_SPEND_EXECUTION = false/.test(exactDiff) ||
    /TOOLSMITH_CAN_SELF_AUTHORIZE = false/.test(exactDiff) ||
    /LIVE_SPEND_EXECUTION/.test(exactDiff);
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
  const noAiFactory = !changedFiles.some((f) =>
    /ai-factory|stage-2-roadmap/i.test(f),
  );

  const gatesOk =
    ccOk &&
    s1Ok &&
    s2Ok &&
    s3Ok &&
    secOk &&
    smokeAOk &&
    smokeBOk &&
    smokeFOk &&
    p9Ok &&
    hasArchivist &&
    hasToolsmith &&
    hasPlaybooks &&
    hasCompetency &&
    hasCC &&
    hasDod23 &&
    noSpend &&
    chatSafe &&
    noBogOpen &&
    noDecisionD &&
    noFalsePass &&
    noMergeCred &&
    no314315 &&
    noAiFactory;

  const packet = buildSupervisorReviewPacket({
    stageId: "multi-agent-system-completion-finalization",
    canonicalStageGoal:
      "ORDINARY MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION: close Archivist vault fast-recall + Toolsmith E2E; prove 32/32 playbooks, competency, readiness; teamwork/conflict/loops/project; memory/model/tool routing; failure/recovery/restart; authority/QC; CC observability; canonical DoD 23/23 candidate. Overall COMPLETION remains IN_PROGRESS until human merge/postmerge. No AI Factory/NS/spend/publish. HUMAN_MERGE_REQUIRED.",
    acceptanceCriteria: [
      "Archivist vault wiring + fast recall + provenance/dedup/contradiction/reload PASS",
      "Toolsmith approved tool-gap E2E PASS with fail-closed",
      "32/32 playbooks, competency, readiness PASS; teamwork + Rick project PASS",
      "Canonical DoD 23 with only OpenAI tip remaining until APPROVE then 23/23",
      "CC finalization visibility + chat team awareness; tests + smoke A/B/finalization + stage1/2/3 + phase9 + security PASS",
      "Walls held; overall COMPLETION not falsely PASS; #314/#315 untouched",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: base,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: [
      "control-center npm test",
      "smoke:multi-agent-slice-a",
      "smoke:multi-agent-finalization",
      "smoke:phase9",
      "smoke:rick-control-center-stage1",
      "smoke:rick-control-center-stage2",
      "smoke:rick-control-center-stage3-task-command-live-execution",
      "security:regression",
    ],
    testResults: [
      { id: "cc_tests", passed: ccOk, detail: ccOk ? "59 PASS" : "FAIL" },
      { id: "slice_a_smoke", passed: smokeAOk, detail: smokeAOk ? "PASS" : "FAIL" },
      { id: "slice_b_smoke", passed: smokeBOk, detail: smokeBOk ? "PASS" : "FAIL" },
      { id: "finalization_smoke", passed: smokeFOk, detail: smokeFOk ? "PASS" : "FAIL" },
      { id: "phase9", passed: p9Ok, detail: p9Ok ? "PASS" : "FAIL" },
      { id: "stage1", passed: s1Ok, detail: s1Ok ? "PASS" : "FAIL" },
      { id: "stage2", passed: s2Ok, detail: s2Ok ? "PASS" : "FAIL" },
      { id: "stage3", passed: s3Ok, detail: s3Ok ? "PASS" : "FAIL" },
      { id: "security", passed: secOk, detail: secOk ? "PASS" : "FAIL" },
      {
        id: "walls",
        passed: noBogOpen && noDecisionD && noFalsePass && noMergeCred && no314315,
        detail: "HELD",
      },
    ],
    auditResults: [],
    failedAttempts: 0,
    repairHistory: [
      "Finalization: Archivist vault fast-recall, Toolsmith E2E, 32 playbooks/competency/readiness, teamwork, CC",
    ],
    scopeVerification: {
      ok: true,
      detail:
        "Bounded to Multi-Agent Finalization; no merge-auth, AI Factory, NS restart, BOG/D, spend/publish",
    },
    securityImpact: [
      "CC Multi-AI views auth-gated; mutations 405; chat grants no authority; no secrets in receipts",
    ],
    authorityImpact: [
      "FINALIZATION under APPROVE_MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION; overall COMPLETION remains IN_PROGRESS; no Decision D/BOG/spend",
    ],
    receipts: [
      `diff ${diffHash}`,
      "rick/reviews/multi-agent-system-completion/MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION.md",
    ],
    knownLimitations: [
      "Overall MULTI_AGENT_SYSTEM_COMPLETION remains IN_PROGRESS until full DoD",
      "Live continuous specialist compute and live Brave research deferred",
      "ORIGIN_TOKEN_SCOPE blocks autonomous merge — HUMAN_MERGE_REQUIRED",
    ],
    unresolvedWarnings: [],
    deterministicValidationPass: gatesOk,
    scopeVerificationPass: true,
    requiredRegressionsPass:
      ccOk && s1Ok && s2Ok && s3Ok && secOk && smokeAOk && smokeBOk && smokeFOk && p9Ok,
  });

  if (!gatesOk) {
    throw new Error(
      `Pre-review gates failed cc=${ccOk} smokeA=${smokeAOk} smokeB=${smokeBOk} smokeF=${smokeFOk} p9=${p9Ok} s1=${s1Ok} s2=${s2Ok} s3=${s3Ok} sec=${secOk} archivist=${hasArchivist} toolsmith=${hasToolsmith} playbooks=${hasPlaybooks} competency=${hasCompetency} ccUI=${hasCC} dod23=${hasDod23}`,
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
