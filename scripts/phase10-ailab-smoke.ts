/**
 * Phase 10 AI Lab smoke — fixture mode, no GPU.
 * Run: npm run smoke:phase10
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import {
  ailabStart,
  ailabProblem,
  ailabResearch,
  ailabRequirements,
  ailabModel,
  ailabData,
  ailabApproach,
  ailabTrainPlan,
  ailabEvaluate,
  ailabDeployPlan,
  ailabMonitor,
} from "../src/lib/rick-ailab/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 10 AI Lab smoke ===\n");

  assert(isFactoryStray("start the ai lab factory"), "ai lab factory still STRAY");
  assert(isFactoryStray("ai factory dump"), "ai factory dump still STRAY");
  assert(isFactoryStray("skip to phase 12"), "phase 12 skip still STRAY");
  assert(
    !isFactoryStray("run ailab_start for preschool FAQ assistant"),
    "ailab_start ask is not STRAY",
  );
  assert(/PHASE 11|Model Manager|AI Lab/i.test(strayReply("train all the models")), "stray names active phase");

  let r = await ailabStart({
    seed: "preschool FAQ assistant with vault grounding",
    domain: "kids-education",
  });
  const id = r.project.id;
  assert(r.project.stage === "problem", "starts in problem");
  assert(/^al_/.test(id), "id prefix al_");

  r = await ailabProblem({ projectId: id });
  assert(!!r.project.problem, "problem framed");

  r = await ailabResearch({ projectId: id });
  assert(!!r.project.research, "research present");
  assert(
    !!r.vaultNote?.relPath.includes("AI_LAB/Experiments"),
    "research vault path",
  );

  r = await ailabRequirements({ projectId: id });
  assert(
    (r.project.requirements?.acceptanceTests.length ?? 0) >= 1,
    "acceptance tests",
  );

  r = await ailabModel({ projectId: id });
  assert(r.project.model?.deferToPhase11Router === true, "defers to Phase 11 router");

  r = await ailabData({ projectId: id });
  assert(!!r.project.data?.vaultPath.includes("AI_LAB/Datasets"), "data vault path");

  r = await ailabApproach({ projectId: id });
  assert(!!r.project.approachPlan?.approach, "approach chosen");

  r = await ailabTrainPlan({ projectId: id });
  assert(r.project.trainPlan?.fixtureMode === true, "fixture train plan");

  r = await ailabEvaluate({ projectId: id });
  assert(!!r.project.evaluation, "evaluation present");
  assert(!/\d{2,3}%\s*accuracy/i.test(r.text), "no invented accuracy %");

  r = await ailabDeployPlan({ projectId: id });
  assert(r.project.deployPlan?.requiresMichaelL3 === true, "deploy L3 gated");
  assert(r.project.deployPlan?.readyToDeploy === false, "not auto-ready to deploy");

  r = await ailabMonitor({ projectId: id });
  assert(!!r.project.monitor?.reviewCadence, "monitor cadence");

  const toolStart = await executeRickTool(
    "ailab_start",
    { seed: "calm kids bedtime Q&A helper", domain: "kids-education" },
    "demo",
  );
  assert(/project_id=al_/i.test(toolStart), "ailab_start tool works");

  const toolDeploy = await executeRickTool(
    "ailab_deploy_plan",
    { project_id: id, write_vault: true },
    "demo",
  );
  assert(/vault_proposal=/i.test(toolDeploy), "deploy vault write proposed");
  assert(
    !/vault_write=\{"ok":true/i.test(toolDeploy),
    "deploy not written without approval",
  );

  console.log("\n=== Phase 10 AI Lab smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
