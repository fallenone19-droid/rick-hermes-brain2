import {
  attemptForbidden,
  completeJobWithReceipt,
  createHandoffPacket,
  createParentJob,
  decomposeTasks,
  detectStaleWorker,
  emptyCollaborationState,
  markJobFailed,
  registerStageOwner,
  resumeBeforeSpawn,
  resumeFailedJob,
  spawnChildJob,
} from "./collaboration";
import { AGENT_COLLABORATION_POLICY_VERSION } from "./types";
import { BUSINESS_OPERATIONS_GATE } from "../rick-self-coding/types";

export function agentCollaborationFixtures() {
  let state = emptyCollaborationState("rick-controller");
  const owned = registerStageOwner({
    state,
    stageId: "rick-agent-collaboration-stage1",
    ownerControllerId: "rick-controller",
  });
  state = owned.state;

  const secondOwner = registerStageOwner({
    state,
    stageId: "rick-agent-collaboration-stage1",
    ownerControllerId: "other-controller",
  });

  const parts = decomposeTasks({
    stageId: "rick-agent-collaboration-stage1",
    goal: "bounded-feature",
  });

  const parent = createParentJob({
    state,
    stageId: "rick-agent-collaboration-stage1",
    task: "bounded-feature",
    now: "2026-09-16T14:00:00.000Z",
  });
  state = parent.state!;

  const dupParent = createParentJob({
    state,
    stageId: "rick-agent-collaboration-stage1",
    task: "bounded-feature",
    now: "2026-09-16T14:00:01.000Z",
  });

  const child = spawnChildJob({
    state,
    parentJobId: parent.job!.jobId,
    role: "developer",
    task: "implement:bounded-feature",
    now: "2026-09-16T14:00:02.000Z",
  });
  state = child.state!;

  const handoff = createHandoffPacket({
    state,
    fromRole: "developer",
    toRole: "qa",
    stageId: "rick-agent-collaboration-stage1",
    parentJobId: parent.job!.jobId,
    taskId: "t-qa",
    summary: "ready for qa",
    provenance: ["developer-output"],
    now: "2026-09-16T14:00:03.000Z",
  });
  state = handoff.state!;

  const qa = spawnChildJob({
    state,
    parentJobId: parent.job!.jobId,
    role: "qa",
    task: "qa:bounded-feature",
    now: "2026-09-16T14:00:04.000Z",
  });
  state = qa.state!;

  const failed = markJobFailed({
    state,
    jobId: qa.job!.jobId,
    detail: "fixture_fail",
    now: "2026-09-16T14:00:05.000Z",
  });
  state = failed.state;

  const resumed = resumeFailedJob({
    state,
    jobId: qa.job!.jobId,
    now: "2026-09-16T14:00:06.000Z",
  });
  state = resumed.state;

  const resumeCheck = resumeBeforeSpawn({
    state,
    stageId: "rick-agent-collaboration-stage1",
    role: "developer",
    task: "implement:bounded-feature",
  });

  const done = completeJobWithReceipt({
    state,
    jobId: child.job!.jobId,
    handoffPacketIds: [handoff.packet!.packetId],
    provenance: ["impl"],
    now: "2026-09-16T14:00:07.000Z",
  });

  const stale = detectStaleWorker({
    job: {
      ...child.job!,
      status: "RUNNING",
      updatedAt: "2026-09-16T10:00:00.000Z",
    },
    nowMs: Date.parse("2026-09-16T14:00:00.000Z"),
    staleAfterMs: 60_000,
  });

  return {
    policyVersion: AGENT_COLLABORATION_POLICY_VERSION,
    bogClosed: BUSINESS_OPERATIONS_GATE === true,
    authorityExpansion: false,
    ownerOk: owned.ok,
    secondOwnerRejected: secondOwner.ok === false,
    decomposeCount: parts.length,
    parentOk: parent.ok,
    duplicatePrevented: dupParent.ok === false,
    childOk: child.ok,
    handoffOk: handoff.ok && handoff.packet?.grantsAuthority === false,
    handoffUnverified: handoff.packet?.verifiedClaim === false,
    qaOk: qa.ok && qa.job?.kind === "QA",
    failIsolated: failed.ok,
    resumeOk: resumed.ok,
    resumeBeforeSpawn: resumeCheck.resume === true,
    receiptOk:
      done.ok &&
      done.receipt?.grantsAuthority === false &&
      done.receipt?.verifiedClaim === false,
    staleDetected: stale.stale === true,
    forbidUncontrolled: attemptForbidden({ kind: "uncontrolled_spawn" }),
    forbidSecondOwner: attemptForbidden({ kind: "second_owner" }),
    forbidAgo: attemptForbidden({ kind: "bypass_ago" }),
    forbidAv: attemptForbidden({ kind: "bypass_action_verification" }),
    forbidVerified: attemptForbidden({ kind: "claim_verified" }),
    forbidAuthority: attemptForbidden({ kind: "grant_authority" }),
  };
}
