#!/usr/bin/env npx tsx
/**
 * Development Supervisor Stage 1 — status CLI.
 */
import {
  DEVELOPMENT_SUPERVISOR_POLICY_VERSION,
  DEVELOPMENT_SUPERVISOR_STAGE,
  loadSupervisorState,
  listLinearStageIssues,
  CANONICAL_NEXT_STAGE_ID,
} from "../src/lib/rick-development-supervisor";
import { openaiSecretStatus } from "../src/lib/rick-dev-review/openai-client";
import { isManagedStatePath } from "../src/lib/rick-dev-orchestrator/managed-state";

async function main() {
  const state = await loadSupervisorState();
  const issues = await listLinearStageIssues();
  const selfCoding = issues.find((i) => i.stageId === CANONICAL_NEXT_STAGE_ID);

  const lines = [
    "RICK DEVELOPMENT SUPERVISOR STATUS",
    "",
    `Stage: ${DEVELOPMENT_SUPERVISOR_STAGE}`,
    `Policy: ${DEVELOPMENT_SUPERVISOR_POLICY_VERSION}`,
    `OpenAI secret: ${openaiSecretStatus()}`,
    "",
    `currentStageId: ${state.currentStageId}`,
    `executionStatus: ${state.executionStatus}`,
    `supervisorStatus: ${state.supervisorStatus}`,
    `externalStageStatus: ${state.externalStageStatus}`,
    `reviewCycle: ${state.reviewCycle}/${state.maxRevisionCycles}`,
    `latestReviewId: ${state.latestReviewId}`,
    `latestDecision: ${state.latestDecision}`,
    `latestReviewedDiffHash: ${state.latestReviewedDiffHash}`,
    `nextStage: ${state.nextStage?.nextStageId || "null"} (${state.nextStage?.outcome || "n/a"})`,
    `linearIssueId: ${state.linearIssueId}`,
    `approvalState: ${state.approvalState.status} / ${state.approvalState.stageId}`,
    "",
    `Linear issues: ${issues.length}`,
    selfCoding
      ? `self-coding-stage2: ${selfCoding.status} (${selfCoding.issueId})`
      : "self-coding-stage2: (no Linear issue yet)",
    "",
    `Managed state prefix ok: ${isManagedStatePath(".hermes/development/supervisor/STATE.json")}`,
    `updatedAt: ${state.updatedAt}`,
    "",
    "Stage 2 started: NO (supervisor Stage 1 never auto-starts Stage 2)",
  ];
  console.log(lines.join("\n"));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
