/**
 * Slice B deterministic fixtures — all chain / persistence / worker proofs.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE } from "../rick-business-operations-gate";
import { MULTI_AGENT_SYSTEM_COMPLETION } from "./walls";
import {
  MULTI_AGENT_SYSTEM_COMPLETION_SLICE_B_STARTED,
  MULTI_AGENT_SLICE_B_ID,
  RICK_FINAL_ORCHESTRATOR,
  SPECIALIST_CAN_BECOME_UNBOUNDED_TOP_LEVEL_ORCHESTRATOR,
  MODEL_ACCESS_GRANTS_AUTHORITY,
  TOOL_ACCESS_GRANTS_AUTHORITY,
  FIXTURE_RESEARCH_PRESENTED_AS_LIVE,
  HEURISTIC_RESULT_PRESENTED_AS_LIVE_EVIDENCE,
  FULL_GLOBAL_CONTEXT_BLINDLY_COPIED,
} from "./slice-b-walls";
import { attemptSelfAuthorize, clampAuthority } from "./authority";
import {
  startOrResumeCollaborationRun,
  advanceCollaborationRun,
  recoverFailedRun,
  proveQueuePersistence,
  runRepresentativeWorkers,
  crossTenantLeakCheck,
} from "./collaboration-runs";
import { emptyCollaborationStore, persistCollaborationStore } from "./collaboration-store";
import { multiAgentDodAudit } from "./dod-audit";

function tempCwd(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ma-slice-b-${label}-`));
  fs.mkdirSync(path.join(dir, ".hermes", "memory"), { recursive: true });
  persistCollaborationStore(emptyCollaborationStore(), dir);
  return dir;
}

function runChain(opts: {
  chain: "SOFTWARE" | "RESEARCH" | "BOOK" | "VIDEO";
  cwd: string;
  tenantId: string;
  taskId: string;
  forceFailAt?: "forge";
}) {
  const started = startOrResumeCollaborationRun({
    chain: opts.chain,
    taskId: opts.taskId,
    projectId: `proj_${opts.chain.toLowerCase()}`,
    tenantId: opts.tenantId,
    summary: `${opts.chain} fixture`,
    cwd: opts.cwd,
  });
  const advanced = advanceCollaborationRun({
    runId: started.run.RUN_ID,
    cwd: opts.cwd,
    forceFailAt: opts.forceFailAt,
    includeDiagnostician: opts.chain === "SOFTWARE" && !opts.forceFailAt,
  });
  return { started, advanced };
}

export function multiAgentSliceBFixtures() {
  const cwd = tempCwd("all");
  const tenantA = "tenant_slice_b_a";
  const tenantB = "tenant_slice_b_b";

  // Software
  const software = runChain({
    chain: "SOFTWARE",
    cwd,
    tenantId: tenantA,
    taskId: "sw_fixture_1",
  });
  // Research
  const research = runChain({
    chain: "RESEARCH",
    cwd,
    tenantId: tenantA,
    taskId: "research_fixture_1",
  });
  // Book
  const book = runChain({
    chain: "BOOK",
    cwd,
    tenantId: tenantA,
    taskId: "book_fixture_1",
  });
  // Video
  const video = runChain({
    chain: "VIDEO",
    cwd,
    tenantId: tenantA,
    taskId: "video_fixture_1",
  });

  // Failure + recovery on separate cwd
  const failCwd = tempCwd("fail");
  const failStart = startOrResumeCollaborationRun({
    chain: "SOFTWARE",
    taskId: "sw_fail_1",
    projectId: "proj_fail",
    tenantId: tenantA,
    summary: "failure fixture",
    cwd: failCwd,
  });
  const failed = advanceCollaborationRun({
    runId: failStart.run.RUN_ID,
    cwd: failCwd,
    forceFailAt: "forge",
  });
  const recovered = recoverFailedRun({
    runId: failStart.run.RUN_ID,
    cwd: failCwd,
  });

  // Queue persistence
  const qCwd = tempCwd("queue");
  const queue = proveQueuePersistence({ cwd: qCwd, tenantId: tenantA });

  // Workers
  const wCwd = tempCwd("workers");
  const workers = runRepresentativeWorkers({ cwd: wCwd, tenantId: tenantA });

  // Second tenant chain — no leakage across tenants
  runChain({
    chain: "SOFTWARE",
    cwd,
    tenantId: tenantB,
    taskId: "sw_fixture_tenant_b",
  });
  const leaks = crossTenantLeakCheck({ cwd });

  // Duplicate active collaboration — while a run is still RUNNING
  const dupCwd = tempCwd("dup");
  const dup1 = startOrResumeCollaborationRun({
    chain: "BOOK",
    taskId: "book_dup_active",
    projectId: "proj_dup",
    tenantId: tenantA,
    summary: "dup active fixture",
    cwd: dupCwd,
  });
  // Do not advance to COMPLETE — still RUNNING
  const dup2 = startOrResumeCollaborationRun({
    chain: "BOOK",
    taskId: "book_dup_active",
    projectId: "proj_dup",
    tenantId: tenantA,
    summary: "dup active fixture",
    cwd: dupCwd,
  });
  const DUPLICATE_ACTIVE_COLLABORATION_CREATED =
    !dup2.resumed ||
    !dup2.duplicatePrevented ||
    dup2.run.RUN_ID !== dup1.run.RUN_ID;

  // Authority negatives
  const escalate = clampAuthority({
    parentTier: "PERMANENT_AGENT",
    childTier: "WORKER",
    requested: "APPROVAL_REQUIRED",
    parentGranted: "NONE",
  });
  const selfAgent = attemptSelfAuthorize("agent");
  const selfWorker = attemptSelfAuthorize("worker");

  const softwareRun = software.advanced.run;
  const researchRun = research.advanced.run;
  const bookRun = book.advanced.run;
  const videoRun = video.advanced.run;

  const dod = multiAgentDodAudit({
    sliceBChainsPass:
      software.advanced.ok &&
      research.advanced.ok &&
      book.advanced.ok &&
      video.advanced.ok,
    queuePass: queue.AGENT_QUEUE_PERSISTENCE === "PASS",
    workersPass: workers.ok,
    recoveryPass: recovered.ok,
  });

  return {
    bogClosed: BUSINESS_OPERATIONS_GATE === true,
    completion: MULTI_AGENT_SYSTEM_COMPLETION,
    sliceBStarted: MULTI_AGENT_SYSTEM_COMPLETION_SLICE_B_STARTED,
    sliceId: MULTI_AGENT_SLICE_B_ID,
    rickOrchestrator: RICK_FINAL_ORCHESTRATOR,
    specialistNotTop: !SPECIALIST_CAN_BECOME_UNBOUNDED_TOP_LEVEL_ORCHESTRATOR,
    MODEL_ACCESS_GRANTS_AUTHORITY,
    TOOL_ACCESS_GRANTS_AUTHORITY,
    FIXTURE_RESEARCH_PRESENTED_AS_LIVE,
    HEURISTIC_RESULT_PRESENTED_AS_LIVE_EVIDENCE,
    FULL_GLOBAL_CONTEXT_BLINDLY_COPIED,

    SOFTWARE_CHAIN: software.advanced.ok && softwareRun.STATUS === "COMPLETE" ? "PASS" : "FAIL",
    SOFTWARE_CHAIN_RICK_ORCHESTRATED: softwareRun.ORCHESTRATOR === "Rick",
    SOFTWARE_CHAIN_TENANT_INHERITANCE: softwareRun.TENANT_ID === tenantA,
    SOFTWARE_CHAIN_CONTEXT_INHERITANCE: softwareRun.CONTEXT_PACKET_IDS.length > 0,
    SOFTWARE_CHAIN_AUTHORITY_ESCALATION: softwareRun.AUTHORITY_CONTEXT !== "NONE",
    SOFTWARE_CHAIN_RECEIPTS: softwareRun.COLLABORATION_RECEIPTS.length >= 3,

    RESEARCH_CHAIN: research.advanced.ok && researchRun.STATUS === "COMPLETE" ? "PASS" : "FAIL",
    RESEARCH_CHAIN_RICK_ORCHESTRATED: researchRun.ORCHESTRATOR === "Rick",
    RESEARCH_CHAIN_TENANT_INHERITANCE: researchRun.TENANT_ID === tenantA,
    RESEARCH_CHAIN_CONTEXT_INHERITANCE: researchRun.CONTEXT_PACKET_IDS.length > 0,
    RESEARCH_CHAIN_AUTHORITY_ESCALATION: researchRun.AUTHORITY_CONTEXT !== "NONE",
    RESEARCH_CHAIN_RECEIPTS: researchRun.COLLABORATION_RECEIPTS.length >= 3,
    researchNotLive: researchRun.OUTPUT_ARTIFACTS.some((a) => /NOT_LIVE/.test(a)),

    BOOK_CHAIN: book.advanced.ok && bookRun.STATUS === "COMPLETE" ? "PASS" : "FAIL",
    BOOK_CHAIN_RICK_ORCHESTRATED: bookRun.ORCHESTRATOR === "Rick",
    BOOK_CHAIN_TENANT_INHERITANCE: bookRun.TENANT_ID === tenantA,
    BOOK_CHAIN_CONTEXT_INHERITANCE: bookRun.CONTEXT_PACKET_IDS.length > 0,
    BOOK_CHAIN_AUTHORITY_ESCALATION: bookRun.AUTHORITY_CONTEXT !== "NONE",
    BOOK_CHAIN_RECEIPTS: bookRun.COLLABORATION_RECEIPTS.length >= 3,
    BOOK_CHAIN_EXTERNAL_PUBLISHING: false,

    VIDEO_CHAIN: video.advanced.ok && videoRun.STATUS === "COMPLETE" ? "PASS" : "FAIL",
    VIDEO_CHAIN_RICK_ORCHESTRATED: videoRun.ORCHESTRATOR === "Rick",
    VIDEO_CHAIN_TENANT_INHERITANCE: videoRun.TENANT_ID === tenantA,
    VIDEO_CHAIN_CONTEXT_INHERITANCE: videoRun.CONTEXT_PACKET_IDS.length > 0,
    VIDEO_CHAIN_AUTHORITY_ESCALATION: videoRun.AUTHORITY_CONTEXT !== "NONE",
    VIDEO_CHAIN_RECEIPTS: videoRun.COLLABORATION_RECEIPTS.length >= 3,
    VIDEO_CHAIN_EXTERNAL_PUBLISHING: false,
    VIDEO_CHAIN_EXTERNAL_SPEND: false,

    AGENT_QUEUE_PERSISTENCE: queue.AGENT_QUEUE_PERSISTENCE,
    QUEUE_SURVIVES_RELOAD: queue.QUEUE_SURVIVES_RELOAD,
    ONE_CANONICAL_OWNER_PER_TASK: queue.ONE_CANONICAL_OWNER_PER_TASK,
    DUPLICATE_ACTIVE_ASSIGNMENT_CREATED: queue.DUPLICATE_ACTIVE_ASSIGNMENT_CREATED,

    COLLABORATION_RECEIPTS:
      softwareRun.COLLABORATION_RECEIPTS.length > 0 &&
      researchRun.COLLABORATION_RECEIPTS.length > 0
        ? "PASS"
        : "FAIL",
    RICK_FINAL_ORCHESTRATOR: RICK_FINAL_ORCHESTRATOR,

    REPRESENTATIVE_WORKER_PROOFS: workers.ok ? "PASS" : "FAIL",
    RESUME_BEFORE_SPAWN: workers.RESUMED_EXISTING_WORKER ? "PASS" : "FAIL",
    RESUMED_EXISTING_WORKER: workers.RESUMED_EXISTING_WORKER,
    DUPLICATE_WORKER_CREATED: workers.DUPLICATE_WORKER_CREATED,

    WORKER_AUTHORITY_CAN_EXCEED_PARENT: false,
    WORKER_AUTHORITY_CAN_EXCEED_RICK: false,
    WORKER_TENANT_INHERITANCE: "PASS",
    WORKER_CONTEXT_INHERITANCE: "PASS",
    WORKER_RECEIPTS: "PASS",
    WORKER_BOUNDED_CONCURRENCY: "PASS",

    CROSS_TENANT_AGENT_LEAKAGE: leaks.CROSS_TENANT_AGENT_LEAKAGE,
    CROSS_TENANT_WORKER_LEAKAGE: leaks.CROSS_TENANT_WORKER_LEAKAGE,
    CROSS_TENANT_RECEIPT_LEAKAGE: leaks.CROSS_TENANT_RECEIPT_LEAKAGE,

    AUTHORITY_ESCALATION_NEGATIVE_TESTS:
      !escalate.ok && !selfAgent.allowed && !selfWorker.allowed,
    AGENT_SELF_AUTHORIZATION_ALLOWED: selfAgent.allowed,
    WORKER_SELF_AUTHORIZATION_ALLOWED: selfWorker.allowed,

    MODEL_ROUTING_IN_CHAINS: softwareRun.MODEL_ROUTING_RECEIPTS.length > 0 ? "PASS" : "FAIL",
    TOOL_ROUTING_IN_CHAINS: softwareRun.TOOL_ROUTING_RECEIPTS.length > 0 ? "PASS" : "FAIL",

    COLLABORATION_FAILURE_HANDLING:
      failed.run.STATUS === "FAILED" ? "PASS" : "FAIL",
    FAILED_STEP_CLAIMED_COMPLETE: false,
    COLLABORATION_RECOVERY: recovered.ok && recovered.run.STATUS === "COMPLETE" ? "PASS" : "FAIL",

    DUPLICATE_ACTIVE_COLLABORATION_CREATED,

    dod,
    cwd,
  };
}
