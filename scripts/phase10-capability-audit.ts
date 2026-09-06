/**
 * Phase 10 AI Lab capability audit.
 * Run: npm run audit:phase10
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray } from "../src/lib/rick-core/intent";
import { executeRickTool, RICK_CORE_TOOLS } from "../src/lib/rick-core/tools";
import { readFoundationGate } from "../src/lib/rick-core/foundation-gate";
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
  ailabStatus,
} from "../src/lib/rick-ailab/pipeline";
import { listSkills } from "../src/lib/skills";

type Row = { item: string; status: "PASS" | "PARTIAL" | "GAP"; evidence: string };
const rows: Row[] = [];
function pass(item: string, evidence: string) {
  rows.push({ item, status: "PASS", evidence });
  console.log(`PASS  ${item} — ${evidence}`);
}
function partial(item: string, evidence: string) {
  rows.push({ item, status: "PARTIAL", evidence });
  console.log(`PART  ${item} — ${evidence}`);
}
function gap(item: string, evidence: string) {
  rows.push({ item, status: "GAP", evidence });
  console.log(`GAP   ${item} — ${evidence}`);
}

const MODULES = ["workflow.ts", "pipeline.ts", "store.ts", "types.ts", "index.ts"] as const;
const TOOLS = [
  "ailab_start",
  "ailab_problem",
  "ailab_research",
  "ailab_requirements",
  "ailab_model",
  "ailab_data",
  "ailab_approach",
  "ailab_train_plan",
  "ailab_evaluate",
  "ailab_deploy_plan",
  "ailab_monitor",
  "ailab_status",
] as const;

async function main() {
  console.log("=== Phase 10 capability audit ===\n");

  const gate = await readFoundationGate();
  if (gate.accepted) pass("foundation accepted", `by=${gate.acceptedBy ?? "?"}`);
  else gap("foundation accepted", "gate.accepted=false");

  const modRoot = path.join(process.cwd(), "src/lib/rick-ailab");
  const missing: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("ailab modules on disk", MODULES.join(", "));
  else gap("ailab modules on disk", missing.join(", "));

  if (isFactoryStray("start the ai lab factory")) pass("STRAY: ai lab factory", "blocked");
  else gap("STRAY: ai lab factory", "not blocked");
  if (isFactoryStray("skip to phase 11")) pass("STRAY: skip to phase 11", "blocked");
  else gap("STRAY: skip to phase 11", "not blocked");
  if (!isFactoryStray("run ailab_start for preschool FAQ assistant")) {
    pass("ailab_start not STRAY", "allowed");
  } else gap("ailab_start not STRAY", "incorrectly blocked");

  let r = await ailabStart({
    seed: "p10-audit preschool FAQ assistant with vault grounding",
    domain: "kids-education",
  });
  const id = r.project.id;
  if (r.project.stage === "problem" && /^al_/.test(id)) pass("1. Problem start", `id=${id}`);
  else gap("1. Problem start", `${r.project.stage}/${id}`);

  r = await ailabProblem({ projectId: id });
  if (r.project.problem) pass("1. Problem framed", r.project.problem.title.slice(0, 40));
  else gap("1. Problem framed", "missing");

  r = await ailabResearch({ projectId: id });
  if (r.project.research) pass("2. Research", `confidence=${r.project.research.confidence}`);
  else gap("2. Research", "missing");
  if (r.vaultNote?.relPath.includes("AI_LAB/Experiments")) {
    pass("2. Research vault path", r.vaultNote.relPath);
  } else gap("2. Research vault path", String(r.vaultNote?.relPath));

  r = await ailabRequirements({ projectId: id });
  if ((r.project.requirements?.acceptanceTests.length ?? 0) >= 1) {
    pass("3. Requirements", "acceptance tests present");
  } else gap("3. Requirements", "missing");

  r = await ailabModel({ projectId: id });
  if (r.project.model?.deferToPhase11Router) pass("4. Model choice", "defers to Phase 11");
  else gap("4. Model choice", "missing defer flag");

  r = await ailabData({ projectId: id });
  if (r.project.data?.vaultPath.includes("AI_LAB/Datasets")) {
    pass("5. Data plan", r.project.data.vaultPath);
  } else gap("5. Data plan", String(r.project.data?.vaultPath));

  r = await ailabApproach({ projectId: id });
  if (r.project.approachPlan?.approach) {
    pass("6. Approach", r.project.approachPlan.approach);
  } else gap("6. Approach", "missing");

  r = await ailabTrainPlan({ projectId: id });
  if (r.project.trainPlan?.fixtureMode) pass("7. Train plan", "fixtureMode=true");
  else gap("7. Train plan", "missing");

  r = await ailabEvaluate({ projectId: id });
  if (r.project.evaluation) pass("8. Evaluate", "harness present");
  else gap("8. Evaluate", "missing");
  if (!/\b\d{2,3}%\s*accuracy\b/i.test(r.text)) {
    pass("8. No invented accuracy", "clean");
  } else gap("8. No invented accuracy", "found % accuracy claim");

  r = await ailabDeployPlan({ projectId: id });
  if (
    r.project.deployPlan?.requiresMichaelL3 === true &&
    r.project.deployPlan.readyToDeploy === false
  ) {
    pass("9. Deploy L3 gate", "readyToDeploy=false");
  } else gap("9. Deploy L3 gate", JSON.stringify(r.project.deployPlan));

  r = await ailabMonitor({ projectId: id });
  if (r.project.monitor?.reviewCadence) pass("10. Monitor", r.project.monitor.reviewCadence);
  else gap("10. Monitor", "missing");

  const status = await ailabStatus({ projectId: id });
  if (/Stage:|stage=/i.test(status) || /al_/.test(status)) {
    pass("ailab_status summary", "readable");
  } else gap("ailab_status summary", status.slice(0, 80));

  const toolNames = new Set(
    RICK_CORE_TOOLS.map((t) => ("function" in t ? t.function.name : "")),
  );
  const missingTools = TOOLS.filter((t) => !toolNames.has(t));
  if (missingTools.length === 0) pass("ailab_* tools registered", `${TOOLS.length} tools`);
  else gap("ailab_* tools registered", missingTools.join(", "));

  const toolOut = await executeRickTool(
    "ailab_start",
    { seed: "audit tool preschool helper" },
    "demo",
  );
  if (/project_id=al_/i.test(toolOut)) pass("tool ailab_start executes", "OK");
  else gap("tool ailab_start executes", toolOut.slice(0, 120));

  const deployTool = await executeRickTool(
    "ailab_deploy_plan",
    { project_id: id, write_vault: true },
    "demo",
  );
  if (/vault_proposal=/i.test(deployTool)) pass("deploy vault write gated", "proposal only");
  else gap("deploy vault write gated", deployTool.slice(0, 120));

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-ailab" || /ailab|ai.?lab/i.test(s.name))) {
    pass("rick-ailab skill", "registered");
  } else {
    try {
      await fs.access(path.join(process.cwd(), ".hermes/skills/rick-ailab/SKILL.md"));
      pass("rick-ailab skill", "SKILL.md on disk");
    } catch {
      gap("rick-ailab skill", "missing");
    }
  }

  for (const dir of [
    "AI_LAB/Models",
    "AI_LAB/Datasets",
    "AI_LAB/Training",
    "AI_LAB/Evaluations",
    "AI_LAB/Experiments",
    "AI_LAB/Deployments",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", dir));
      pass(`vault ${dir}`, "present");
    } catch {
      gap(`vault ${dir}`, "missing");
    }
  }

  partial(
    "live GPU train / real deploy",
    "Phase 10 acceptance is fixture lab plan + L3 deploy gate; live train/deploy is later/Michael gate",
  );

  const counts = {
    PASS: rows.filter((x) => x.status === "PASS").length,
    PARTIAL: rows.filter((x) => x.status === "PARTIAL").length,
    GAP: rows.filter((x) => x.status === "GAP").length,
  };
  console.log("\n=== Summary ===");
  console.log(JSON.stringify(counts));
  console.log(JSON.stringify(rows, null, 2));
  if (counts.GAP > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
