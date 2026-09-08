/**
 * Standardized STOP packet for Michael → ChatGPT paste.
 */
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import type { StopPacket } from "./contracts";
import { writeReport } from "./persistence";

export function formatStopPacket(p: StopPacket): string {
  const lines = [
    "RICK DEVELOPMENT ORCHESTRATOR STOP PACKET",
    "",
    "STAGE:",
    p.stage,
    "",
    "LANE:",
    p.lane,
    "",
    "RUN ID:",
    p.runId,
    "",
    "STATUS:",
    p.status,
    "",
    "STAGE RESULT:",
    p.stageResult || "n/a",
    "",
    "STOP REASON:",
    p.stopReason,
    "",
    "WHAT CHANGED:",
    ...(p.whatChanged.length ? p.whatChanged.map((x) => `- ${x}`) : ["- (none)"]),
    "",
    "FILES CREATED/CHANGED:",
    ...(p.filesChanged.length
      ? p.filesChanged.slice(0, 40).map((x) => `- ${x}`)
      : ["- (none listed)"]),
    "",
    "SMOKE RESULTS:",
    ...(p.smokeResults.length
      ? p.smokeResults.map(
          (r) => `- command: ${r.command}\n  result: ${r.result}`,
        )
      : ["- none"]),
    "",
    "AUDIT RESULTS:",
    ...(p.auditResults.length
      ? p.auditResults.map(
          (r) => `- command: ${r.command}\n  result: ${r.result}`,
        )
      : ["- none"]),
    "",
    "REGRESSION RESULTS:",
    `- security: ${p.regressionResults.security}`,
    `- autonomy: ${p.regressionResults.autonomy}`,
    `- relevant prior stages: ${p.regressionResults.relevantPriorStages}`,
    "",
    "SAFETY STATE:",
    `PLATFORM WRITES: ${p.safetyState.platformWrites}`,
    `AUTONOMOUS SPENDING: ${p.safetyState.autonomousSpending}`,
    `AUTONOMOUS PUBLISHING: ${p.safetyState.autonomousPublishing}`,
    `PRODUCTION DEPLOYMENT: ${p.safetyState.productionDeployment}`,
    `MONEY GATE: ${p.safetyState.moneyGate}`,
    "",
    "EXTERNAL LIVE ACCEPTANCE:",
    ...(p.externalLiveAcceptance.length
      ? p.externalLiveAcceptance.map((x) => `- ${x}`)
      : ["- n/a"]),
    "",
    "SCORES BEFORE:",
    JSON.stringify(p.scoresBefore),
    "",
    "SCORES AFTER:",
    JSON.stringify(p.scoresAfter),
    "",
    "SCORE CHANGES:",
    ...(p.scoreChanges.length ? p.scoreChanges.map((x) => `- ${x}`) : ["- none"]),
    "",
    "BIGGEST REMAINING GAP:",
    p.biggestRemainingGap,
    "",
    "KNOWN BLOCKERS:",
    ...(p.knownBlockers.length
      ? p.knownBlockers.map((x) => `- ${x}`)
      : ["- none"]),
    "",
    "MICHAEL ACTION REQUIRED:",
    ...(p.michaelActionRequired.length
      ? p.michaelActionRequired.map((x) => `- ${x}`)
      : ["- NONE"]),
    "",
    "CHATGPT REVIEW NEEDED:",
    p.chatgptReviewNeeded,
    "",
    "NEXT STAGE PROPOSED:",
    p.nextStageProposed || "(none)",
    "",
    "AUTO-CONTINUE ELIGIBLE:",
    p.autoContinueEligible,
    "",
    "EVIDENCE SUMMARY:",
    ...(p.evidenceSummary.length
      ? p.evidenceSummary.map((x) => `- ${x}`)
      : ["- none"]),
  ];

  if (p.status === "FAIL") {
    lines.push(
      "",
      "FAILED COMMAND:",
      p.failedCommand || "(unknown)",
      "",
      "ERROR SUMMARY:",
      p.errorSummary || "(none)",
      "",
      "REPAIR ATTEMPTS:",
      String(p.repairAttempts ?? 0),
      "",
      "ROLLBACK RECOMMENDATION:",
      p.rollbackRecommendation ||
        "Inspect git diff on branch; do not force-push. Revert stage commit if needed.",
    );
  }

  return redactSecretsInText(lines.join("\n"));
}

export async function persistStopPacket(
  runId: string,
  packet: StopPacket,
): Promise<{ text: string; path: string }> {
  const text = formatStopPacket(packet);
  const path = await writeReport(runId, text);
  return { text, path };
}
