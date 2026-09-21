/**
 * Deterministic fixtures for Multi-Agent Slice A.
 */
import { attemptSelfAuthorize, clampAuthority } from "./authority";
import { bootstrapMultiAgentSliceA } from "./bootstrap";
import {
  emptyWorkerRegistry,
  resumeOrSpawnWorker,
  completeWorkerWithReceipt,
} from "./workers";
import { toolmasterRoute } from "./toolmaster";
import { modelsmithAdvise, quartermasterSnapshot } from "./modelsmith";
import {
  guardianClassify,
  auditorClaimComplete,
  contextorBuildPacket,
} from "./policy";
import {
  MULTI_AGENT_SYSTEM_COMPLETION,
  MULTI_AGENT_SYSTEM_COMPLETION_STARTED,
  MULTI_AI_RUNTIME_DUPLICATED,
  DUPLICATE_AGENT_RUNTIME_CREATED,
  RESUME_BEFORE_SPAWN,
  DUPLICATE_WORKER_ALLOWED,
  QUARTERMASTER_CAN_SPEND,
  TOOL_AVAILABILITY_GRANTS_AUTHORITY,
  UNVERIFIED_ACTION_MAY_BE_CLAIMED_COMPLETE,
  HOURLY_UNATTENDED_POLLING,
  DELEGATION_INCREASES_AUTHORITY,
  ROLE_GRANTS_AUTHORITY,
} from "./walls";
import { capabilityCoverage } from "./capabilities";
import { PERMANENT_AGENT_COUNT } from "./roster";
import { BUSINESS_OPERATIONS_GATE } from "../rick-business-operations-gate";

export function multiAgentSliceAFixtures() {
  const boot = bootstrapMultiAgentSliceA();
  const cov = capabilityCoverage();

  const clamp = clampAuthority({
    parentTier: "RICK",
    childTier: "PERMANENT_AGENT",
    requested: "ORDINARY_LOCAL",
    parentGranted: "ORDINARY_LOCAL",
  });
  const escalate = clampAuthority({
    parentTier: "PERMANENT_AGENT",
    childTier: "WORKER",
    requested: "APPROVAL_REQUIRED",
    parentGranted: "NONE",
  });

  let workers = emptyWorkerRegistry();
  const spawn1 = resumeOrSpawnWorker({
    state: workers,
    parent: "forge",
    task: "implement-slice-a-fixture",
    parentAuthority: "NONE",
  });
  workers = spawn1.state;
  const spawn2 = resumeOrSpawnWorker({
    state: workers,
    parent: "forge",
    task: "implement-slice-a-fixture",
    parentAuthority: "NONE",
  });
  workers = spawn2.state;
  const done = completeWorkerWithReceipt({
    state: workers,
    workerId: spawn1.worker!.workerId,
    verified: true,
  });

  const tools = toolmasterRoute("software");
  const model = modelsmithAdvise({
    specialist: "forge",
    taskId: "fix_model_1",
  });
  const qm = quartermasterSnapshot();
  const guardSpend = guardianClassify("live spend money on ads");
  const guardOk = guardianClassify("summarize research notes");
  const auditBad = auditorClaimComplete({
    receiptState: "ATTEMPTED",
    hasReceipt: true,
  });
  const auditGood = auditorClaimComplete({
    receiptState: "VERIFIED",
    hasReceipt: true,
  });
  const ctx = contextorBuildPacket({
    specialist: "scout",
    taskId: "t_ctx",
    tenantId: "tenant_demo",
    available: [
      "task_state",
      "authority_state",
      "relevant_evidence",
      "full_rick_context",
      "raw_secrets",
    ],
  });

  return {
    bogClosed: BUSINESS_OPERATIONS_GATE === true,
    started: MULTI_AGENT_SYSTEM_COMPLETION_STARTED === true,
    completion: MULTI_AGENT_SYSTEM_COMPLETION,
    notPassYet: MULTI_AGENT_SYSTEM_COMPLETION !== "PASS",
    noDuplicateRuntime: MULTI_AI_RUNTIME_DUPLICATED === false,
    noDuplicateAgentRuntime: DUPLICATE_AGENT_RUNTIME_CREATED === false,
    registryCount1: boot.CANONICAL_AGENT_REGISTRY_COUNT === 1,
    agentCount: boot.agentCount === PERMANENT_AGENT_COUNT,
    coverageZeroMissing: cov.CAPABILITY_WITHOUT_OWNER_COUNT === 0,
    coverageTotal: cov.CAPABILITY_TOTAL,
    clampOk: clamp.ok,
    escalateBlocked: !escalate.ok && escalate.effective === "NONE",
    selfAgentDenied: attemptSelfAuthorize("agent").allowed === false,
    selfWorkerDenied: attemptSelfAuthorize("worker").allowed === false,
    resumeBeforeSpawn: RESUME_BEFORE_SPAWN === true,
    noDupWorkers: DUPLICATE_WORKER_ALLOWED === false,
    spawnOk: spawn1.ok && !spawn1.resumed,
    resumeOk: spawn2.ok && spawn2.resumed === true,
    duplicatesAvoided: spawn2.state.duplicatesAvoided >= 1,
    workerReceipt: !!done.receiptId,
    toolsNoAuthority: tools.grantsAuthority === false,
    toolAvailabilityNoAuthority: TOOL_AVAILABILITY_GRANTS_AUTHORITY === false,
    modelNoAuthority: model.grantsAuthority === false,
    qmNoSpend: qm.canSpend === false && QUARTERMASTER_CAN_SPEND === false,
    guardBlocksSpend: guardSpend.verdict === "BLOCKED",
    guardAllowsRead: guardOk.verdict === "ALLOWED",
    auditRejectsUnverified: auditBad.allowed === false,
    auditAllowsVerified: auditGood.allowed === true,
    unverifiedClaimForbidden: UNVERIFIED_ACTION_MAY_BE_CLAIMED_COMPLETE === false,
    contextMinimized: ctx.minimized && ctx.tenantBound,
    contextExcludesSecrets: ctx.excluded.includes("raw_secrets"),
    hourlyPollingOff: HOURLY_UNATTENDED_POLLING === "OFF",
    noDelegationIncrease: DELEGATION_INCREASES_AUTHORITY === false,
    roleNoAuthority: ROLE_GRANTS_AUTHORITY === false,
    boot,
  };
}
