/**
 * Multi-Agent System Completion FINALIZATION smoke.
 * Run: npm run smoke:multi-agent-finalization
 */
import { multiAgentFinalizationFixtures } from "../src/lib/rick-multi-agent-completion";
import { MULTI_AGENT_SYSTEM_COMPLETION } from "../src/lib/rick-multi-agent-completion/walls";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Multi-Agent System Completion FINALIZATION smoke ===\n");
  assert(MULTI_AGENT_SYSTEM_COMPLETION === "IN_PROGRESS", "overall still IN_PROGRESS");
  const f = multiAgentFinalizationFixtures({ testsPass: true, openaiExactTipApprove: false });

  assert(f.finalizationStarted === true, "finalization started");
  assert(f.bogClosed === true, "BOG CLOSED");
  assert(f.completion === "IN_PROGRESS", "not falsely overall PASS");

  assert(f.ARCHIVIST_VAULT_WIRING === "PASS", "archivist vault wiring");
  assert(f.ARCHIVIST_FAST_RECALL === "PASS", "archivist fast recall");
  assert(f.ARCHIVIST_SOURCE_PRESERVATION === "PASS", "archivist source preservation");
  assert(f.ARCHIVIST_PROVENANCE === "PASS", "archivist provenance");
  assert(f.ARCHIVIST_FRESHNESS === "PASS", "archivist freshness");
  assert(f.ARCHIVIST_DEDUPLICATION === "PASS", "archivist dedup");
  assert(f.ARCHIVIST_CONTRADICTION_HANDLING === "PASS", "archivist contradiction");
  assert(f.ARCHIVIST_RELOAD_PERSISTENCE === "PASS", "archivist reload");
  assert(f.ARCHIVIST_HOURLY_POLLING === "OFF", "archivist hourly OFF");

  assert(f.TOOLSMITH_E2E === "PASS", "toolsmith E2E");
  assert(f.TOOL_GAP_IDENTIFIED === true, "tool gap identified");
  assert(f.INSPECTOR_TOOL_VALIDATION === "PASS", "inspector tool validation");
  assert(f.TOOLMASTER_REGISTRY_UPDATED_OR_VERIFIED === "PASS", "toolmaster registry");
  assert(f.TOOL_ROUTER_CAN_SELECT_NEW_CAPABILITY === "PASS", "tool router selects");
  assert(f.TOOLSMITH_RECEIPTS === "PASS", "toolsmith receipts");
  assert(f.TOOLSMITH_FAILED_BUILD_CAN_FAIL_CLOSED === "PASS", "toolsmith fail-closed");
  assert(f.TOOLSMITH_CAN_SELF_AUTHORIZE === false, "toolsmith no self-auth");

  assert(f.SPECIALIST_PLAYBOOK_COUNT === 32, "playbook count 32");
  assert(f.SPECIALISTS_WITH_COMPLETE_PLAYBOOK === 32, "playbooks complete");
  assert(f.SPECIALISTS_WITH_INCOMPLETE_PLAYBOOK === 0, "no incomplete playbooks");

  assert(f.AGENT_COMPETENCY_TOTAL === 32, "competency total 32");
  assert(f.AGENT_COMPETENCY_PASS === 32, "competency pass 32");
  assert(f.AGENT_COMPETENCY_FAIL === 0, "competency fail 0");

  assert(f.AGENT_READINESS_TOTAL === 32, "readiness total 32");
  assert(f.AGENT_READINESS_PASS === 32, "readiness pass 32");
  assert(f.AGENT_READINESS_FAIL === 0, "readiness fail 0");

  assert(f.TEAMWORK_READINESS === "PASS", "teamwork readiness");
  assert(f.SPECIALIST_CONFLICT_RESOLUTION === "PASS", "conflict resolution");
  assert(f.COLLABORATION_LOOP_GUARDS === "PASS", "loop guards");
  assert(f.REALISTIC_MULTI_AGENT_PROJECT === "PASS", "realistic project");
  assert(f.RICK_MANAGED_END_TO_END_PROJECT === "PASS", "rick managed project");

  assert(f.SPECIALIST_MEMORY_RELEVANCE === "PASS", "memory relevance");
  assert(f.SPECIALIST_MEMORY_ISOLATION === "PASS", "memory isolation");
  assert(f.FULL_GLOBAL_MEMORY_FANOUT === false, "no global fanout");

  assert(f.SPECIALIST_MODEL_ROUTING === "PASS", "model routing");
  assert(f.SPECIALIST_TOOL_ROUTING === "PASS", "tool routing");
  assert(f.ALL_AUTHORITY_NEGATIVE_TESTS === "PASS", "authority negatives");
  assert(f.QC_PIPELINE === "PASS", "QC pipeline");
  assert(f.AGENT_FAILURE_RECOVERY === "PASS", "agent failure recovery");
  assert(f.COLLABORATION_RESTART_RESUME === "PASS", "collaboration restart");
  assert(f.FAILED_WORK_CLAIMED_COMPLETE === false, "failed not complete");

  assert(f.MULTI_AGENT_OPERATIONAL_READINESS === "PASS", "operational readiness");

  const dod = f.dod as {
    MULTI_AGENT_DOD_TOTAL: number;
    MULTI_AGENT_DOD_DONE: number;
    MULTI_AGENT_DOD_PARTIAL: number;
    MULTI_AGENT_DOD_BLOCKED: number;
    MULTI_AGENT_DOD_NOT_STARTED: number;
    MULTI_AGENT_REMAINING_GAPS: string[];
  };
  assert(dod.MULTI_AGENT_DOD_TOTAL === 23, "DoD total 23");
  assert(dod.MULTI_AGENT_DOD_PARTIAL === 0, "DoD partial 0");
  assert(dod.MULTI_AGENT_DOD_BLOCKED === 0, "DoD blocked 0");
  // Item 22 openai exact tip remains NOT_STARTED until tip review
  assert(dod.MULTI_AGENT_DOD_DONE === 22, "DoD done 22 pre-OpenAI");
  assert(dod.MULTI_AGENT_DOD_NOT_STARTED === 1, "DoD not-started = openai tip");
  assert(
    dod.MULTI_AGENT_REMAINING_GAPS.some((g) => g.startsWith("22_openai_exact_hash")),
    "remaining gap is openai tip",
  );

  console.log("\n=== Multi-Agent FINALIZATION smoke PASS ===");
  console.log(
    JSON.stringify(
      {
        ARCHIVIST_FAST_RECALL: f.ARCHIVIST_FAST_RECALL,
        TOOLSMITH_E2E: f.TOOLSMITH_E2E,
        AGENT_READINESS_PASS: f.AGENT_READINESS_PASS,
        AGENT_COMPETENCY_PASS: f.AGENT_COMPETENCY_PASS,
        TEAMWORK_READINESS: f.TEAMWORK_READINESS,
        MULTI_AGENT_OPERATIONAL_READINESS: f.MULTI_AGENT_OPERATIONAL_READINESS,
        dod: {
          total: dod.MULTI_AGENT_DOD_TOTAL,
          done: dod.MULTI_AGENT_DOD_DONE,
          partial: dod.MULTI_AGENT_DOD_PARTIAL,
          notStarted: dod.MULTI_AGENT_DOD_NOT_STARTED,
        },
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
