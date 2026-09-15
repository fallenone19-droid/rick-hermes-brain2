#!/usr/bin/env npx tsx
/**
 * Development Supervisor — production closeout (live OpenAI + Discord; Linear fail-closed).
 * Never starts Self-Coding Stage 2. Never prints secrets.
 */
import { runProductionSupervisorCloseout } from "../src/lib/rick-development-supervisor/production-closeout";

async function main() {
  console.log("=== Rick Development Supervisor — production closeout ===\n");

  // Ensure fixture Discord mode does not suppress live webhook
  if (process.env.RICK_ORCH_DISCORD_MODE === "fixture") {
    delete process.env.RICK_ORCH_DISCORD_MODE;
  }
  delete process.env.RICK_SUPERVISOR_FIXTURE;
  delete process.env.RICK_SUPERVISOR_LINEAR_FILE;

  const { result } = await runProductionSupervisorCloseout();

  console.log("PRODUCTION SUPERVISOR STATUS:", result.productionSupervisorStatus);
  console.log("LIVE OPENAI STATUS:", result.liveOpenAIStatus);
  console.log("OPENAI REVIEW ID:", result.openAIReviewId ?? "null");
  console.log("LIVE LINEAR STATUS:", result.liveLinearStatus);
  console.log("LINEAR ISSUE ID:", result.linearIssueId ?? "null");
  console.log("LINEAR ISSUE URL:", result.linearIssueUrl ?? "null");
  console.log("LINEAR STATUS:", result.linearStatus ?? "null");
  console.log("DUPLICATE CHECK:", result.duplicateCheck);
  console.log("LIVE DISCORD STATUS:", result.liveDiscordStatus);
  console.log("STAGE2 CANONICAL STATUS:", result.stage2CanonicalStatus ?? "null");
  console.log("STAGE2 STARTED:", result.stage2Started);
  console.log(
    "KNOWN LIMITATIONS:",
    result.knownLimitations.length
      ? result.knownLimitations.join(" | ")
      : "(none)",
  );
  console.log(
    "APPROVAL EVENT PATH VERIFIED:",
    result.approvalEventPathVerified,
  );
  console.log("DETAIL:", result.detail);

  if (result.productionSupervisorStatus === "FAIL") {
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
