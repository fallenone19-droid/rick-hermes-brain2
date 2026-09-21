/**
 * Multi-Agent System Completion Slice A smoke.
 * Run: npm run smoke:multi-agent-slice-a
 */
import { multiAgentSliceAFixtures } from "../src/lib/rick-multi-agent-completion";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Multi-Agent System Completion Slice A smoke ===\n");
  const f = multiAgentSliceAFixtures();
  assert(f.bogClosed, "BOG CLOSED");
  assert(f.started, "STARTED=YES");
  assert(f.completion === "IN_PROGRESS", "COMPLETION=IN_PROGRESS");
  assert(f.notPassYet, "not falsely PASS");
  assert(f.noDuplicateRuntime, "no Multi-AI runtime duplicate");
  assert(f.noDuplicateAgentRuntime, "no duplicate agent runtime");
  assert(f.registryCount1, "registry count 1");
  assert(f.agentCount, "32 permanent agents");
  assert(f.coverageZeroMissing, "all capabilities have owners");
  assert(f.clampOk, "authority clamp ok");
  assert(f.escalateBlocked, "worker cannot exceed parent grant");
  assert(f.selfAgentDenied, "agent self-auth denied");
  assert(f.selfWorkerDenied, "worker self-auth denied");
  assert(f.resumeBeforeSpawn, "resume-before-spawn");
  assert(f.spawnOk, "first spawn");
  assert(f.resumeOk, "second call resumes");
  assert(f.duplicatesAvoided, "duplicates avoided");
  assert(f.workerReceipt, "worker receipt");
  assert(f.toolsNoAuthority, "toolmaster no authority");
  assert(f.modelNoAuthority, "modelsmith no authority");
  assert(f.qmNoSpend, "quartermaster cannot spend");
  assert(f.guardBlocksSpend, "guardian blocks spend");
  assert(f.guardAllowsRead, "guardian allows ordinary");
  assert(f.auditRejectsUnverified, "auditor rejects unverified claim");
  assert(f.auditAllowsVerified, "auditor allows verified");
  assert(f.contextMinimized, "context minimized+tenant bound");
  assert(f.hourlyPollingOff, "hourly polling OFF");
  console.log("\n=== Multi-Agent Slice A smoke PASS ===");
  console.log(JSON.stringify({ agents: f.boot.PERMANENT_AGENT_COUNT, caps: f.coverageTotal }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
