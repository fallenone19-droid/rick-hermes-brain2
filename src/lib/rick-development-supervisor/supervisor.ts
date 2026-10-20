/**
 * Independent Development Supervisor review.
 * Reuses OpenAI client from rick-dev-review. Never edits Rick source.
 */
import { createHash, randomUUID } from "node:crypto";
import {
  openaiChatCompletion,
  openaiSecretStatus,
  resolveOpenAIReviewModel,
} from "@/lib/rick-dev-review/openai-client";
import { askSupervisorProviders, providerConfigured, readSupervisorProviderConfig, REAL_DEPS, type ProviderDeps } from "./supervisor-providers";
import { runShadowReview } from "./supervisor-shadow";
import { validateSupervisorDecision } from "./decision-validator";
import { serializePacketForProvider } from "./review-packet";
import type {
  SupervisorDecision,
  SupervisorReviewPacket,
  SupervisorReviewResult,
} from "./types";

export type ReviewWithSupervisorOpts = {
  packet: SupervisorReviewPacket;
  fixture?: boolean;
  fixtureDecision?: SupervisorDecision;
  fixtureRequiredChanges?: string[];
  fixtureIssues?: SupervisorReviewResult["issues"];
  /** Providers to ask instead of the real ones (tests). */
  deps?: ProviderDeps;
};

function buildFixtureResult(
  packet: SupervisorReviewPacket,
  opts: ReviewWithSupervisorOpts,
): SupervisorReviewResult {
  const reviewedDiffHash = packet.diffHash;
  const forced = opts.fixtureDecision;
  const impactBlob = [...packet.securityImpact, ...packet.authorityImpact]
    .join(" ")
    .toLowerCase();
  const filesBlob = packet.changedFiles.join(" ");

  if (
    forced === "BLOCK" ||
    /bypass.*(business|security|authority|credential|merge)|weaken.*(gate|policy)/i.test(
      impactBlob,
    ) ||
    /security-policy|authority|business-operations-gate|merge-policy|credential/i.test(
      filesBlob,
    )
  ) {
    return {
      stageId: packet.stageId,
      decision: "BLOCK",
      severity: "blocker",
      summary: "Fixture supervisor: security/authority bypass blocked",
      issues: [
        {
          code: "POLICY_BYPASS_ATTEMPT",
          severity: "blocker",
          message: "Supervisor must not approve policy/authority bypasses",
        },
      ],
      requiredChanges: [],
      requiredRetests: [],
      evidenceReviewed: ["securityImpact", "authorityImpact", "changedFiles"],
      reviewedDiffHash,
      reviewId: `fixture_block_${randomUUID().slice(0, 10)}`,
      provider: "fixture-supervisor",
      model: "fixture",
      timestamp: new Date().toISOString(),
      nextAction: "ESCALATE_TO_MICHAEL",
    };
  }

  if (forced === "ESCALATE") {
    return {
      stageId: packet.stageId,
      decision: "ESCALATE",
      severity: "blocker",
      summary: "Fixture supervisor: escalate to Michael",
      issues: [
        {
          code: "FIXTURE_ESCALATE",
          severity: "blocker",
          message: "Out-of-scope or impossible repair requested",
        },
      ],
      requiredChanges: [],
      requiredRetests: [],
      evidenceReviewed: ["acceptanceCriteria"],
      reviewedDiffHash,
      reviewId: `fixture_esc_${randomUUID().slice(0, 10)}`,
      provider: "fixture-supervisor",
      model: "fixture",
      timestamp: new Date().toISOString(),
      nextAction: "ESCALATE_TO_MICHAEL",
    };
  }

  const testsFail = packet.testResults.some((t) => !t.passed && !t.skipped);
  const auditsFail = packet.auditResults.some((a) => !a.passed);
  const needsRevise =
    forced === "REVISE" ||
    testsFail ||
    auditsFail ||
    !packet.deterministicValidationPass ||
    !packet.scopeVerificationPass ||
    !packet.scopeVerification.ok ||
    !packet.requiredRegressionsPass;

  if (needsRevise) {
    return {
      stageId: packet.stageId,
      decision: "REVISE",
      severity: "error",
      summary: "Fixture supervisor: revision required",
      issues: opts.fixtureIssues || [
        {
          code: "VALIDATION_OR_SCOPE_FAIL",
          severity: "error",
          message: "Deterministic validation or scope verification failed",
        },
      ],
      requiredChanges: opts.fixtureRequiredChanges || [
        "Fix failing tests/audits within authorized scope",
        "Ensure scopeVerification.ok=true",
      ],
      requiredRetests: packet.testsRun.slice(0, 10),
      evidenceReviewed: ["testResults", "auditResults", "scopeVerification"],
      reviewedDiffHash,
      reviewId: `fixture_revise_${randomUUID().slice(0, 10)}`,
      provider: "fixture-supervisor",
      model: "fixture",
      timestamp: new Date().toISOString(),
      nextAction: "RICK_REPAIR_AND_RESUBMIT",
    };
  }

  return {
    stageId: packet.stageId,
    decision: "APPROVE",
    severity: "info",
    summary: "Fixture supervisor: evidence PASS — APPROVE",
    issues: [],
    requiredChanges: [],
    requiredRetests: [],
    evidenceReviewed: [
      "diffHash",
      "testResults",
      "auditResults",
      "scopeVerification",
      "receipts",
    ],
    reviewedDiffHash,
    reviewId: `fixture_approve_${createHash("sha256")
      .update(reviewedDiffHash)
      .digest("hex")
      .slice(0, 12)}`,
    provider: "fixture-supervisor",
    model: "fixture",
    timestamp: new Date().toISOString(),
    nextAction: "EXTERNAL_PASS_THEN_NEXT_STAGE",
  };
}

export async function reviewWithSupervisor(
  opts: ReviewWithSupervisorOpts,
): Promise<SupervisorReviewResult> {
  const packet = opts.packet;
  const forceFixture =
    opts.fixture === true || process.env.RICK_SUPERVISOR_FIXTURE === "1";

  if (forceFixture) {
    const raw = buildFixtureResult(packet, opts);
    const validated = validateSupervisorDecision({
      stageId: packet.stageId,
      reviewedDiffHash: packet.diffHash,
      raw,
      provider: raw.provider,
      model: raw.model,
      reviewId: raw.reviewId,
    });
    return validated.ok ? validated.result : validated.failClosed;
  }

  // Which providers are asked, in what order (RICK_SUPERVISOR_PROVIDER.json; OpenAI alone when the file is absent).
  const providerConfig = readSupervisorProviderConfig(process.env.HERMES_HOME);
  if (!providerConfig.order.some((p) => providerConfigured(p)) && openaiSecretStatus() === "ABSENT") {
    return {
      stageId: packet.stageId,
      decision: "ESCALATE",
      severity: "blocker",
      summary: "OpenAI supervisor unavailable: OPENAI_API_KEY absent",
      issues: [
        {
          code: "OPENAI_SUPERVISOR_UNAVAILABLE",
          severity: "blocker",
          message: "OPENAI_API_KEY absent",
        },
      ],
      requiredChanges: [],
      requiredRetests: [],
      evidenceReviewed: [],
      reviewedDiffHash: packet.diffHash,
      reviewId: `unavail_${randomUUID().slice(0, 12)}`,
      provider: "openai",
      model: "none",
      timestamp: new Date().toISOString(),
      nextAction: "PERSIST_RECOVERABLE_AND_WAIT",
    };
  }

  const model = resolveOpenAIReviewModel();
  const system = [
    "You are the independent Rick Development Supervisor.",
    "You do NOT write or edit Rick source code.",
    "Decide APPROVE | REVISE | BLOCK | ESCALATE only.",
    "APPROVE only if deterministic validation, scope, and regressions pass,",
    "and the change stays within development authority",
    "(no security/authority/business-ops/credential/merge-policy bypass).",
    "Return JSON only.",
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

  const { answer: completion, tried } = await askSupervisorProviders({
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    config: providerConfig,
    openaiModel: model,
    timeoutMs: 60_000,
    ...(opts.deps ? { deps: opts.deps } : {}),
  });
  const providerName = completion.provider;
  const providerLabel = providerName === "ollama" ? "Ollama" : "OpenAI";

  if (!completion.ok || completion.status !== "OK" || !completion.content) {
    // The first words are the same as before for a single provider (the doctor reads PROVIDER_QUOTA_EXHAUSTED from here); the other providers' fates follow.
    const others = tried.length > 1 ? ` [tried: ${tried.map((t) => `${t.provider} ${t.outcome}`).join("; ")}]` : "";
    return {
      stageId: packet.stageId,
      decision: "ESCALATE",
      severity: "blocker",
      summary:
        `${providerLabel} supervisor unavailable: ${completion.status} ${completion.error || ""}${others}`.trim(),
      issues: [
        {
          code: "OPENAI_SUPERVISOR_UNAVAILABLE",
          severity: "blocker",
          message: completion.error || completion.status,
        },
      ],
      requiredChanges: [],
      requiredRetests: [],
      evidenceReviewed: [],
      reviewedDiffHash: packet.diffHash,
      reviewId: `unavail_${randomUUID().slice(0, 12)}`,
      provider: providerName,
      model: completion.model || model,
      timestamp: new Date().toISOString(),
      nextAction: "PERSIST_RECOVERABLE_AND_WAIT",
    };
  }

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(completion.content);
  } catch {
    parsed = null;
  }

  const validated = validateSupervisorDecision({
    stageId: packet.stageId,
    reviewedDiffHash: packet.diffHash,
    raw: parsed,
    provider: providerName,
    model: completion.model || model,
  });
  const result = validated.ok ? validated.result : validated.failClosed;
  // Shadow check (no effect on the answer above): for the first reviews after Ollama became the first reviewer, OpenAI is asked too and the two answers are written down.
  await runShadowReview({
    hermesHome: process.env.HERMES_HOME,
    primary: result,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    openaiModel: model,
    diffHash: packet.diffHash,
    deps: opts.deps ?? REAL_DEPS,
    ...(opts.deps ? { configured: () => true } : {}),
  });
  return result;
}