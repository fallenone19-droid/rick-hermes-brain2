import type { AiLabProject } from "@/lib/rick-ailab/types";
import {
  buildApproach,
  buildData,
  buildDeployPlan,
  buildEvaluate,
  buildModel,
  buildMonitor,
  buildProblem,
  buildRequirements,
  buildResearch,
  buildTrainPlan,
  projectToVaultNote,
} from "@/lib/rick-ailab/workflow";
import {
  createAiLabProject,
  listAiLabProjects,
  requireAiLabProject,
  saveAiLabProject,
} from "@/lib/rick-ailab/store";
import { assertPhaseAllowed } from "@/lib/rick-core/foundation-gate";

export type AiLabPipelineResult = {
  project: AiLabProject;
  text: string;
  vaultNote?: { relPath: string; content: string };
};

async function gate(): Promise<void> {
  await assertPhaseAllowed(10);
}

export async function ailabStart(opts: {
  seed: string;
  domain?: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  if (!opts.seed.trim()) throw new Error("ailab_start needs seed.");
  const project = await saveAiLabProject(
    createAiLabProject({ seed: opts.seed, domain: opts.domain }),
  );
  return {
    project,
    text: [
      `AI Lab project ${project.id} · stage=${project.stage}`,
      `Seed: ${project.seed}`,
      "",
      "Next: `ailab_problem`",
      "STRAY guard: AI Lab — research→…→monitor. Never AI-factory dump / auto-deploy / invented accuracy.",
    ].join("\n"),
  };
}

export async function ailabProblem(opts: {
  projectId: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  let project = await requireAiLabProject(opts.projectId);
  project = await saveAiLabProject(buildProblem(project));
  const p = project.problem!;
  return {
    project,
    text: [
      `Problem: ${p.title}`,
      p.problemStatement,
      "Users:",
      ...p.users.map((u) => `- ${u}`),
      "Success:",
      ...p.successLooksLike.map((s) => `- ${s}`),
      "Non-goals:",
      ...p.nonGoals.map((n) => `- ${n}`),
      "",
      "Next: `ailab_research`",
    ].join("\n"),
  };
}

export async function ailabResearch(opts: {
  projectId: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  let project = await requireAiLabProject(opts.projectId);
  project = await saveAiLabProject(buildResearch(project));
  const r = project.research!;
  return {
    project,
    text: [
      "Research questions:",
      ...r.questions.map((q) => `- ${q}`),
      "Findings (fixture):",
      ...r.findings.map((f) => `- ${f}`),
      `Confidence: ${r.confidence}`,
      "",
      "Next: `ailab_requirements`",
    ].join("\n"),
    vaultNote: {
      relPath: `AI_LAB/Experiments/${project.id}-research.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function ailabRequirements(opts: {
  projectId: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  let project = await requireAiLabProject(opts.projectId);
  project = await saveAiLabProject(buildRequirements(project));
  const r = project.requirements!;
  return {
    project,
    text: [
      "Functional:",
      ...r.functional.map((x) => `- ${x}`),
      "Non-functional:",
      ...r.nonFunctional.map((x) => `- ${x}`),
      "Constraints:",
      ...r.constraints.map((x) => `- ${x}`),
      "Acceptance tests:",
      ...r.acceptanceTests.map((x) => `- ${x}`),
      "",
      "Next: `ailab_model`",
    ].join("\n"),
  };
}

export async function ailabModel(opts: {
  projectId: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  let project = await requireAiLabProject(opts.projectId);
  project = await saveAiLabProject(buildModel(project));
  const m = project.model!;
  return {
    project,
    text: [
      `Primary: ${m.primary}`,
      `Fallbacks: ${m.fallbacks.join(", ")}`,
      `Where: ${m.whereItRuns}`,
      ...m.rationale.map((x) => `- ${x}`),
      "deferToPhase11Router: true",
      "",
      "Next: `ailab_data`",
    ].join("\n"),
    vaultNote: {
      relPath: `AI_LAB/Models/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function ailabData(opts: {
  projectId: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  let project = await requireAiLabProject(opts.projectId);
  project = await saveAiLabProject(buildData(project));
  const d = project.data!;
  return {
    project,
    text: [
      "Sources:",
      ...d.sources.map((x) => `- ${x}`),
      "Privacy:",
      ...d.privacy.map((x) => `- ${x}`),
      `Vault path: ${d.vaultPath}`,
      "",
      "Next: `ailab_approach`",
    ].join("\n"),
    vaultNote: {
      relPath: d.vaultPath,
      content: projectToVaultNote(project),
    },
  };
}

export async function ailabApproach(opts: {
  projectId: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  let project = await requireAiLabProject(opts.projectId);
  project = await saveAiLabProject(buildApproach(project));
  const a = project.approachPlan!;
  return {
    project,
    text: [
      `Approach: ${a.approach}`,
      "Why:",
      ...a.why.map((x) => `- ${x}`),
      "Pipeline:",
      ...a.pipelineSteps.map((x) => `- ${x}`),
      "",
      "Next: `ailab_train_plan`",
    ].join("\n"),
  };
}

export async function ailabTrainPlan(opts: {
  projectId: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  let project = await requireAiLabProject(opts.projectId);
  project = await saveAiLabProject(buildTrainPlan(project));
  const t = project.trainPlan!;
  return {
    project,
    text: [
      `Compute: ${t.compute}`,
      "fixtureMode: true",
      "Steps:",
      ...t.steps.map((x) => `- ${x}`),
      `Vault: ${t.vaultPath}`,
      "",
      "Next: `ailab_evaluate`",
    ].join("\n"),
    vaultNote: {
      relPath: t.vaultPath,
      content: projectToVaultNote(project),
    },
  };
}

export async function ailabEvaluate(opts: {
  projectId: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  let project = await requireAiLabProject(opts.projectId);
  project = await saveAiLabProject(buildEvaluate(project));
  const e = project.evaluation!;
  return {
    project,
    text: [
      "Metrics:",
      ...e.metrics.map((x) => `- ${x}`),
      "Pass bar:",
      ...e.passBar.map((x) => `- ${x}`),
      e.resultsSummary,
      `Vault: ${e.vaultPath}`,
      "",
      "Next: `ailab_deploy_plan`",
    ].join("\n"),
    vaultNote: {
      relPath: e.vaultPath,
      content: projectToVaultNote(project),
    },
  };
}

export async function ailabDeployPlan(opts: {
  projectId: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  let project = await requireAiLabProject(opts.projectId);
  project = await saveAiLabProject(buildDeployPlan(project));
  const d = project.deployPlan!;
  return {
    project,
    text: [
      "Deploy plan (NOT auto-ready):",
      ...d.steps.map((x) => `- ${x}`),
      `requiresMichaelL3=${d.requiresMichaelL3}`,
      `readyToDeploy=${d.readyToDeploy}`,
      "Rollback:",
      ...d.rollback.map((x) => `- ${x}`),
      "",
      "Next: `ailab_monitor`",
    ].join("\n"),
    vaultNote: {
      relPath: d.vaultPath,
      content: projectToVaultNote(project),
    },
  };
}

export async function ailabMonitor(opts: {
  projectId: string;
}): Promise<AiLabPipelineResult> {
  await gate();
  let project = await requireAiLabProject(opts.projectId);
  project = await saveAiLabProject(buildMonitor(project));
  const m = project.monitor!;
  return {
    project,
    text: [
      "Monitor signals:",
      ...m.signals.map((x) => `- ${x}`),
      "Drift checks:",
      ...m.driftChecks.map((x) => `- ${x}`),
      `Cadence: ${m.reviewCadence}`,
      "",
      "STRAY guard: AI Lab complete for this project — never auto-deploy; never invent accuracy/revenue.",
    ].join("\n"),
  };
}

export async function ailabStatus(opts?: {
  projectId?: string;
}): Promise<string> {
  await gate();
  if (opts?.projectId) {
    const p = await requireAiLabProject(opts.projectId);
    return [
      `Project ${p.id}`,
      `Stage: ${p.stage}`,
      `Seed: ${p.seed}`,
      `Approach: ${p.approachPlan?.approach ?? "n/a"}`,
      `Deploy ready: ${p.deployPlan?.readyToDeploy ?? "n/a"} (L3=${p.deployPlan?.requiresMichaelL3 ?? "n/a"})`,
      "Rule: fixture AI Lab — no factory dump, no auto-deploy, no invented metrics.",
    ].join("\n");
  }
  const all = await listAiLabProjects();
  if (!all.length) return "No AI Lab projects yet. Use ailab_start.";
  return all
    .map((p) => `- ${p.id} [${p.stage}] ${p.seed.slice(0, 60)}`)
    .join("\n");
}
