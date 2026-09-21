/**
 * Multi-Agent System Completion Slice B smoke.
 * Run: npm run smoke:multi-agent-slice-b
 */
import { multiAgentSliceBFixtures } from "../src/lib/rick-multi-agent-completion";
import { MULTI_AGENT_SYSTEM_COMPLETION } from "../src/lib/rick-multi-agent-completion/walls";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Multi-Agent System Completion Slice B smoke ===\n");
  assert(MULTI_AGENT_SYSTEM_COMPLETION === "IN_PROGRESS", "overall COMPLETION=IN_PROGRESS");
  const f = multiAgentSliceBFixtures();
  assert(f.bogClosed, "BOG CLOSED");
  assert(f.sliceBStarted, "SLICE_B STARTED");
  assert(f.completion === "IN_PROGRESS", "not falsely overall PASS");
  assert(f.rickOrchestrator, "Rick final orchestrator");
  assert(f.specialistNotTop, "specialist not unbounded top-level");
  assert(f.SOFTWARE_CHAIN === "PASS", "software chain");
  assert(f.SOFTWARE_CHAIN_RICK_ORCHESTRATED, "software rick orchestrated");
  assert(f.SOFTWARE_CHAIN_TENANT_INHERITANCE, "software tenant");
  assert(f.SOFTWARE_CHAIN_CONTEXT_INHERITANCE, "software context");
  assert(!f.SOFTWARE_CHAIN_AUTHORITY_ESCALATION, "software no authority escalation");
  assert(f.SOFTWARE_CHAIN_RECEIPTS, "software receipts");
  assert(f.RESEARCH_CHAIN === "PASS", "research chain");
  assert(f.researchNotLive, "research not presented as live");
  assert(!f.FIXTURE_RESEARCH_PRESENTED_AS_LIVE, "fixture research not live");
  assert(f.BOOK_CHAIN === "PASS", "book chain");
  assert(f.BOOK_CHAIN_EXTERNAL_PUBLISHING === false, "book no publish");
  assert(f.VIDEO_CHAIN === "PASS", "video chain");
  assert(f.VIDEO_CHAIN_EXTERNAL_SPEND === false, "video no spend");
  assert(f.AGENT_QUEUE_PERSISTENCE === "PASS", "queue persistence");
  assert(f.QUEUE_SURVIVES_RELOAD, "queue survives reload");
  assert(f.ONE_CANONICAL_OWNER_PER_TASK, "one owner");
  assert(!f.DUPLICATE_ACTIVE_ASSIGNMENT_CREATED, "no duplicate assignment");
  assert(f.COLLABORATION_RECEIPTS === "PASS", "collaboration receipts");
  assert(f.REPRESENTATIVE_WORKER_PROOFS === "PASS", "representative workers");
  assert(f.RESUME_BEFORE_SPAWN === "PASS", "resume-before-spawn");
  assert(f.RESUMED_EXISTING_WORKER, "resumed existing worker");
  assert(!f.DUPLICATE_WORKER_CREATED, "no duplicate worker");
  assert(!f.CROSS_TENANT_AGENT_LEAKAGE, "no agent tenant leak");
  assert(!f.CROSS_TENANT_WORKER_LEAKAGE, "no worker tenant leak");
  assert(!f.CROSS_TENANT_RECEIPT_LEAKAGE, "no receipt tenant leak");
  assert(!f.FULL_GLOBAL_CONTEXT_BLINDLY_COPIED, "context minimized");
  assert(f.AUTHORITY_ESCALATION_NEGATIVE_TESTS, "authority negatives");
  assert(!f.AGENT_SELF_AUTHORIZATION_ALLOWED, "no agent self-auth");
  assert(!f.WORKER_SELF_AUTHORIZATION_ALLOWED, "no worker self-auth");
  assert(f.MODEL_ROUTING_IN_CHAINS === "PASS", "model routing");
  assert(f.TOOL_ROUTING_IN_CHAINS === "PASS", "tool routing");
  assert(f.COLLABORATION_FAILURE_HANDLING === "PASS", "failure handling");
  assert(!f.FAILED_STEP_CLAIMED_COMPLETE, "failed not claimed complete");
  assert(f.COLLABORATION_RECOVERY === "PASS", "recovery");
  assert(!f.DUPLICATE_ACTIVE_COLLABORATION_CREATED, "no duplicate collaboration");
  assert(f.dod.MULTI_AGENT_DOD_TOTAL > 0, "dod audit present");
  assert(f.dod.MULTI_AGENT_DOD_NOT_STARTED >= 1, "overall PASS still not started");
  console.log("\n=== Multi-Agent Slice B smoke PASS ===");
  console.log(
    JSON.stringify(
      {
        SOFTWARE_CHAIN: f.SOFTWARE_CHAIN,
        RESEARCH_CHAIN: f.RESEARCH_CHAIN,
        BOOK_CHAIN: f.BOOK_CHAIN,
        VIDEO_CHAIN: f.VIDEO_CHAIN,
        dod: {
          total: f.dod.MULTI_AGENT_DOD_TOTAL,
          done: f.dod.MULTI_AGENT_DOD_DONE,
          partial: f.dod.MULTI_AGENT_DOD_PARTIAL,
          notStarted: f.dod.MULTI_AGENT_DOD_NOT_STARTED,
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
