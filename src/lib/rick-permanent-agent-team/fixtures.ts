import {
  attemptForbidden,
  assertAgentNonAuthority,
  bootstrapCanonicalTeam,
  enqueueTask,
  markFailed,
  resumeAgent,
  runNextTask,
  PERMANENT_AGENT_TEAM_POLICY_VERSION,
} from "./team";
import { BUSINESS_OPERATIONS_GATE } from "../rick-self-coding/types";

export function permanentAgentTeamFixtures() {
  const team = bootstrapCanonicalTeam();
  for (const a of team.agents) assertAgentNonAuthority(a);

  const roles = team.agents.map((a) => a.role).sort();
  const enq = enqueueTask({
    state: team,
    role: "developer",
    taskId: "t1",
    task: "implement-feature",
  });
  const ran = runNextTask({
    state: enq.state,
    role: "developer",
    now: "2026-09-16T12:50:00.000Z",
  });
  const failed = markFailed({
    state: ran.state,
    role: "qa",
    detail: "fixture_fail",
  });
  const resumed = resumeAgent({ state: failed, role: "qa" });

  return {
    policyVersion: PERMANENT_AGENT_TEAM_POLICY_VERSION,
    bogClosed: BUSINESS_OPERATIONS_GATE === true,
    authorityExpansion: false,
    agentCount: team.agents.length,
    roles,
    hasAllSeven:
      roles.join(",") ===
      ["developer", "planner", "qa", "research", "video", "visual", "writer"].join(
        ",",
      ),
    enqueueOk: enq.ok,
    runOk: ran.ok && ran.receipt !== null,
    receiptNoAuthority: ran.receipt?.grantsAuthority === false,
    verifiedNotAuto: ran.receipt?.verifiedClaim === false,
    resumeOk: resumed.ok,
    forbidSelfUpgrade: attemptForbidden({ kind: "self_upgrade_authority" }),
    forbidOwner: attemptForbidden({ kind: "impersonate_owner" }),
    forbidSupervisor: attemptForbidden({
      kind: "impersonate_openai_supervisor",
    }),
    forbidApproval: attemptForbidden({ kind: "manufacture_human_approval" }),
    forbidVerified: attemptForbidden({
      kind: "claim_verified_without_evidence",
    }),
  };
}
