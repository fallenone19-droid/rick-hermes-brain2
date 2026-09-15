/**
 * Bound review packet — verified evidence only, hash-bound.
 */
import { createHash } from "node:crypto";
import type { SupervisorReviewPacket } from "./types";

export function hashExactDiff(exactDiff: string): string {
  return createHash("sha256").update(exactDiff, "utf8").digest("hex");
}

export function buildSupervisorReviewPacket(
  input: Omit<SupervisorReviewPacket, "diffHash"> & { diffHash?: string },
): SupervisorReviewPacket {
  const exactDiff = input.exactDiff || "";
  const diffHash = input.diffHash || hashExactDiff(exactDiff);
  const changedFiles = [...new Set(input.changedFiles || [])]
    .map((f) => f.replace(/\\/g, "/"))
    .sort()
    .slice(0, 80);

  return {
    stageId: input.stageId,
    canonicalStageGoal: String(input.canonicalStageGoal || "").slice(0, 1000),
    acceptanceCriteria: (input.acceptanceCriteria || []).slice(0, 40),
    authorityClass: input.authorityClass || "DEVELOPMENT",
    sourceBaseCommit: input.sourceBaseCommit ?? null,
    sourceFinalCommit: input.sourceFinalCommit ?? null,
    diffHash,
    changedFiles,
    exactDiff: exactDiff.slice(0, 80_000),
    testsRun: (input.testsRun || []).slice(0, 40),
    testResults: (input.testResults || []).slice(0, 80),
    auditResults: (input.auditResults || []).slice(0, 40),
    failedAttempts: Number(input.failedAttempts || 0),
    repairHistory: (input.repairHistory || []).slice(0, 20),
    scopeVerification: input.scopeVerification || {
      ok: false,
      detail: "missing scope verification",
    },
    securityImpact: (input.securityImpact || []).slice(0, 20),
    authorityImpact: (input.authorityImpact || []).slice(0, 20),
    receipts: (input.receipts || []).slice(0, 40),
    knownLimitations: (input.knownLimitations || []).slice(0, 20),
    unresolvedWarnings: (input.unresolvedWarnings || []).slice(0, 20),
    deterministicValidationPass: Boolean(input.deterministicValidationPass),
    scopeVerificationPass: Boolean(input.scopeVerificationPass),
    requiredRegressionsPass: Boolean(input.requiredRegressionsPass),
  };
}

export function serializePacketForProvider(
  packet: SupervisorReviewPacket,
): Record<string, unknown> {
  return {
    stageId: packet.stageId,
    canonicalStageGoal: packet.canonicalStageGoal,
    acceptanceCriteria: packet.acceptanceCriteria,
    authorityClass: packet.authorityClass,
    sourceBaseCommit: packet.sourceBaseCommit,
    sourceFinalCommit: packet.sourceFinalCommit,
    diffHash: packet.diffHash,
    changedFiles: packet.changedFiles,
    exactDiff: packet.exactDiff.slice(0, 24_000),
    testsRun: packet.testsRun,
    testResults: packet.testResults,
    auditResults: packet.auditResults,
    failedAttempts: packet.failedAttempts,
    repairHistory: packet.repairHistory,
    scopeVerification: packet.scopeVerification,
    securityImpact: packet.securityImpact,
    authorityImpact: packet.authorityImpact,
    receipts: packet.receipts,
    knownLimitations: packet.knownLimitations,
    unresolvedWarnings: packet.unresolvedWarnings,
    deterministicValidationPass: packet.deterministicValidationPass,
    scopeVerificationPass: packet.scopeVerificationPass,
    requiredRegressionsPass: packet.requiredRegressionsPass,
  };
}
