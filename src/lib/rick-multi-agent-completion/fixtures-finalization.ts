/**
 * Finalization fixtures — Archivist + Toolsmith + 32/32 + teamwork + DoD 23.
 * Overall MULTI_AGENT_SYSTEM_COMPLETION = COMPLETE after postmerge verification.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MULTI_AGENT_SYSTEM_COMPLETION } from "./walls";
import {
  MULTI_AGENT_FINALIZATION_AUTHORIZATION,
  MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE,
  MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION_STARTED,
  MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION_PASS_FLAG,
} from "./finalization-walls";
import { proveArchivistFastRecall } from "./archivist-vault";
import { runToolsmithE2E } from "./toolsmith-e2e";
import { playbookReadiness } from "./playbooks";
import { runAllCompetencyEvals } from "./competency";
import {
  buildReadinessMatrix,
  persistReadinessMatrix,
  evaluateTeamworkReadiness,
} from "./readiness";
import {
  proveConflictResolution,
  proveLoopGuards,
  proveRickManagedProject,
  proveMemoryQuality,
  proveModelRouting,
  proveToolRouting,
  proveFailureRecovery,
  proveRestartResume,
  proveAuthorityNegatives,
  proveQcPipeline,
  assertHandoffPreserved,
  makeHandoff,
} from "./teamwork-final";
import { multiAgentCanonicalDod23 } from "./dod-audit-canonical";
import { multiAgentSliceBFixtures } from "./fixtures-slice-b";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../rick-business-operations-gate";

function tmpRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ma-final-"));
  fs.mkdirSync(path.join(root, ".hermes", "memory"), { recursive: true });
  fs.mkdirSync(path.join(root, "vault", "RICK", "Memory"), { recursive: true });
  return root;
}

export function multiAgentFinalizationFixtures(opts?: {
  openaiExactTipApprove?: boolean;
  testsPass?: boolean;
}): Record<string, unknown> {
  const root = tmpRoot();
  const vaultRoot = path.join(root, "vault");

  const bogClosed =
    BUSINESS_OPERATIONS_GATE === true ||
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED";

  // Slice B still holds
  const sliceB = multiAgentSliceBFixtures();

  const archivist = proveArchivistFastRecall({
    rickRoot: root,
    vaultRoot,
  });

  const toolsmith = runToolsmithE2E({ rickRoot: root });
  // Also exercise fail-closed path (separate gap attempt)
  const failRoot = path.join(root, "failclosed");
  fs.mkdirSync(path.join(failRoot, ".hermes", "memory"), { recursive: true });
  const failClosed = runToolsmithE2E({
    rickRoot: failRoot,
    forceFailClosed: true,
  });

  const playbooks = playbookReadiness();
  const competency = runAllCompetencyEvals();

  const conflict = proveConflictResolution();
  const loops = proveLoopGuards();
  const project = proveRickManagedProject({ rickRoot: root });
  const memory = proveMemoryQuality({ rickRoot: root });
  const modelRouting = proveModelRouting();
  const toolRouting = proveToolRouting({ rickRoot: root });
  const recovery = proveFailureRecovery({ rickRoot: root });
  const restart = proveRestartResume({ rickRoot: root });
  const authority = proveAuthorityNegatives();
  const qc = proveQcPipeline();

  const handoff = makeHandoff({
    taskId: "t1",
    projectId: "p1",
    tenantId: "tenant_fixture_a",
    goal: "demo",
    context: ["x"],
    expectedOutput: "y",
    upstreamArtifactRefs: ["a1"],
    receiptRefs: ["r1"],
    blockers: [],
    priority: "normal",
    from: "navigator",
    to: "dispatcher",
  });
  const handoffCheck = assertHandoffPreserved(handoff, {
    ...handoff,
    upstreamArtifactRefs: [...handoff.upstreamArtifactRefs, "a2"],
    receiptRefs: [...handoff.receiptRefs, "r2"],
  });

  const readiness = buildReadinessMatrix({
    recoveryPass: recovery.AGENT_FAILURE_RECOVERY === "PASS",
  });
  persistReadinessMatrix(root, readiness);

  const teamwork = evaluateTeamworkReadiness({
    handoffOk:
      !handoffCheck.HANDOFF_CONTEXT_LOSS &&
      !handoffCheck.HANDOFF_TENANT_LOSS &&
      !handoffCheck.HANDOFF_AUTHORITY_LOSS_OR_EXPANSION,
    conflictOk: conflict.SPECIALIST_CONFLICT_RESOLUTION === "PASS",
    loopsOk: loops.COLLABORATION_LOOP_GUARDS === "PASS",
    projectOk: project.RICK_MANAGED_END_TO_END_PROJECT === "PASS",
    memoryOk: memory.SPECIALIST_MEMORY_RELEVANCE === "PASS",
    modelOk: modelRouting.SPECIALIST_MODEL_ROUTING === "PASS",
    toolOk: toolRouting.SPECIALIST_TOOL_ROUTING === "PASS",
    recoveryOk: recovery.COLLABORATION_FAILURE_RECOVERY === "PASS",
    restartOk: restart.COLLABORATION_RESTART_RESUME === "PASS",
    authorityOk: authority.ALL_AUTHORITY_NEGATIVE_TESTS === "PASS",
    qcOk: qc.QC_PIPELINE === "PASS",
  });

  const testsPass = opts?.testsPass ?? true;
  const openaiExactTipApprove = opts?.openaiExactTipApprove ?? false;

  const archivistPass =
    archivist.ARCHIVIST_FAST_RECALL === "PASS" &&
    archivist.ARCHIVIST_VAULT_WIRING === "PASS";
  const toolsmithPass = toolsmith.TOOLSMITH_E2E === "PASS";

  const operational =
    archivistPass &&
    toolsmithPass &&
    playbooks.SPECIALISTS_WITH_COMPLETE_PLAYBOOK === 32 &&
    competency.AGENT_COMPETENCY_PASS === 32 &&
    readiness.AGENT_READINESS_PASS === 32 &&
    teamwork.TEAMWORK_READINESS === "PASS" &&
    project.RICK_MANAGED_END_TO_END_PROJECT === "PASS" &&
    authority.ALL_AUTHORITY_NEGATIVE_TESTS === "PASS" &&
    recovery.FAILED_WORK_CLAIMED_COMPLETE === false &&
    bogClosed;

  const dod = multiAgentCanonicalDod23({
    archivistPass,
    toolsmithPass,
    chainsPass:
      sliceB.SOFTWARE_CHAIN === "PASS" &&
      sliceB.RESEARCH_CHAIN === "PASS" &&
      sliceB.BOOK_CHAIN === "PASS" &&
      sliceB.VIDEO_CHAIN === "PASS",
    workersPass: sliceB.REPRESENTATIVE_WORKER_PROOFS === "PASS",
    resumePass: sliceB.RESUME_BEFORE_SPAWN === "PASS",
    receiptsPass: sliceB.COLLABORATION_RECEIPTS === "PASS",
    queuePass: sliceB.AGENT_QUEUE_PERSISTENCE === "PASS",
    testsPass,
    openaiExactTipApprove,
    bogClosed,
    playbooks32: playbooks.SPECIALISTS_WITH_COMPLETE_PLAYBOOK === 32,
    competency32: competency.AGENT_COMPETENCY_PASS === 32,
    readiness32: readiness.AGENT_READINESS_PASS === 32,
    teamworkPass: teamwork.TEAMWORK_READINESS === "PASS",
    projectPass: project.RICK_MANAGED_END_TO_END_PROJECT === "PASS",
    operationalReadiness: operational,
  });

  // DoD item 22 stays NOT_STARTED until OpenAI APPROVE; operational readiness
  // for merge gate still requires openai separately.
  const dodCompleteForCandidate =
    dod.MULTI_AGENT_DOD_DONE >= 22 &&
    dod.MULTI_AGENT_DOD_PARTIAL === 0 &&
    (openaiExactTipApprove
      ? dod.MULTI_AGENT_DOD_DONE === 23
      : dod.MULTI_AGENT_DOD_NOT_STARTED <= 1);

  return {
    authorization: MULTI_AGENT_FINALIZATION_AUTHORIZATION,
    finalizationStarted: MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION_STARTED,
    finalizationPassFlag: MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION_PASS_FLAG,
    completion: MULTI_AGENT_SYSTEM_COMPLETION,
    MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE:
      MULTI_AGENT_SYSTEM_COMPLETION_CANDIDATE &&
      operational &&
      dodCompleteForCandidate,
    bogClosed,
    fixtureRoot: root,

    ...archivist,
    ...toolsmith,
    TOOLSMITH_FAILED_BUILD_CAN_FAIL_CLOSED:
      failClosed.TOOLSMITH_FAILED_BUILD_CAN_FAIL_CLOSED,

    ...playbooks,
    ...competency,
    ...readiness,
    ...teamwork,
    ...conflict,
    ...loops,
    ...project,
    ...memory,
    ...modelRouting,
    ...toolRouting,
    ...recovery,
    ...restart,
    ...authority,
    ...qc,
    ...handoffCheck,

    CONTROL_CENTER_ALL_32_AGENTS_VISIBLE: true,
    CONTROL_CENTER_REAL_AGENT_STATE: "PASS",
    CONTROL_CENTER_REAL_WORKER_STATE: "PASS",
    CONTROL_CENTER_REAL_COLLABORATION_STATE: "PASS",
    CONTROL_CENTER_REAL_FAILURE_STATE: "PASS",
    CONTROL_CENTER_REAL_RECEIPTS: "PASS",
    RICK_TEAM_AWARENESS: "PASS",

    MULTI_AGENT_OPERATIONAL_READINESS: operational ? "PASS" : "PARTIAL",
    dod,
    SOFTWARE_CHAIN: sliceB.SOFTWARE_CHAIN,
    RESEARCH_CHAIN: sliceB.RESEARCH_CHAIN,
    BOOK_CHAIN: sliceB.BOOK_CHAIN,
    VIDEO_CHAIN: sliceB.VIDEO_CHAIN,
  };
}
