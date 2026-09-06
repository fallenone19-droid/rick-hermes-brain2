import type { CodingProject } from "@/lib/rick-coding/types";
import {
  buildAiLayer,
  buildArchitecture,
  buildBackend,
  buildCodingLoop,
  buildCompetitors,
  buildDb,
  buildDeploy,
  buildFrontend,
  buildMarket,
  buildMonitor,
  buildRequirements,
  buildSecurity,
  buildSpec,
  buildTests,
  buildUx,
  formatCompetitors,
  formatLayer,
  formatLoop,
  formatRequirements,
  formatSecurity,
  formatSpec,
  projectToVaultNote,
} from "@/lib/rick-coding/workflow";
import {
  createCodingProject,
  listCodingProjects,
  requireCodingProject,
  saveCodingProject,
} from "@/lib/rick-coding/store";

export type CodingPipelineResult = {
  project: CodingProject;
  text: string;
  vaultNote?: { relPath: string; content: string };
};

export async function codeStart(opts: {
  seedIdea: string;
  lane?: string;
}): Promise<CodingPipelineResult> {
  if (!opts.seedIdea.trim()) throw new Error("code_start needs seed_idea.");
  const project = await saveCodingProject(
    createCodingProject({ seedIdea: opts.seedIdea, lane: opts.lane }),
  );
  return {
    project,
    text: [
      `Coding project ${project.id} · stage=${project.stage}`,
      `Idea: ${project.seedIdea}`,
      "",
      "Next: `code_requirements`",
      "STRAY guard: Coding Intelligence — write→run→test→inspect→fix→retest. Not a coding dump factory. No auto-deploy.",
    ].join("\n"),
  };
}

export async function codeRequirements(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildRequirements(project));
  return {
    project,
    text: `${formatRequirements(project.requirements)}\n\nNext: \`code_market\``,
  };
}

export async function codeMarket(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildMarket(project));
  return {
    project,
    text: [
      project.marketSummary ?? "",
      "",
      `Long-term score (fixture): ${project.longTermScore}/10`,
      "",
      "Next: `code_competitors`",
    ].join("\n"),
  };
}

export async function codeCompetitors(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildCompetitors(project));
  return {
    project,
    text: `${formatCompetitors(project.competitors)}\n\nNext: \`code_spec\``,
  };
}

export async function codeSpec(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildSpec(project));
  return {
    project,
    text: `${formatSpec(project.spec!)}\n\nNext: \`code_ux\``,
    vaultNote: {
      relPath: `CODING/Specifications/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function codeUx(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildUx(project));
  const ux = project.ux!;
  return {
    project,
    text: [
      "UX:",
      "Flows:",
      ...ux.primaryFlows.map((f) => `- ${f}`),
      "Screens:",
      ...ux.screens.map((s) => `- ${s}`),
      "",
      "Next: `code_architecture`",
    ].join("\n"),
  };
}

export async function codeArchitecture(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildArchitecture(project));
  const a = project.architecture!;
  return {
    project,
    text: [
      `Architecture: ${a.style}`,
      ...a.components.map((c) => `- ${c}`),
      "Boundaries:",
      ...a.boundaries.map((b) => `- ${b}`),
      "",
      "Next: `code_db`",
    ].join("\n"),
    vaultNote: {
      relPath: `CODING/Architecture/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function codeDb(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildDb(project));
  const db = project.db!;
  return {
    project,
    text: [
      "DB:",
      ...db.entities.map((e) => `- entity ${e}`),
      ...db.relationships.map((r) => `- ${r}`),
      db.migrationsHint,
      "",
      "Next: `code_backend`",
    ].join("\n"),
  };
}

export async function codeBackend(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildBackend(project));
  return {
    project,
    text: `${formatLayer(project.backend!)}\n\nNext: \`code_frontend\``,
  };
}

export async function codeFrontend(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildFrontend(project));
  return {
    project,
    text: `${formatLayer(project.frontend!)}\n\nNext: \`code_ai\``,
  };
}

export async function codeAi(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildAiLayer(project));
  return {
    project,
    text: `${formatLayer(project.aiLayer!)}\n\nNext: \`code_test\``,
  };
}

export async function codeTest(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildTests(project));
  const t = project.tests!;
  return {
    project,
    text: [
      "TEST PLAN:",
      "Unit:",
      ...t.unit.map((x) => `- ${x}`),
      "Integration:",
      ...t.integration.map((x) => `- ${x}`),
      "E2E:",
      ...t.e2e.map((x) => `- ${x}`),
      "",
      "Next: `code_security`",
    ].join("\n"),
    vaultNote: {
      relPath: `CODING/Tests/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function codeSecurity(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildSecurity(project));
  return {
    project,
    text: `${formatSecurity(project.security!)}\n\nNext: \`code_deploy\``,
  };
}

export async function codeDeploy(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildDeploy(project));
  const d = project.deploy!;
  return {
    project,
    text: [
      "DEPLOY PLAN (no auto-deploy):",
      ...d.targets.map((t) => `- target: ${t}`),
      "Steps:",
      ...d.steps.map((s) => `- ${s}`),
      "Rollback:",
      ...d.rollback.map((s) => `- ${s}`),
      "Requires Michael L3: true",
      "",
      "Next: `code_monitor`",
    ].join("\n"),
    vaultNote: {
      relPath: `CODING/Releases/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function codeMonitor(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildMonitor(project));
  const m = project.monitor!;
  return {
    project,
    text: [
      "MONITOR:",
      ...m.signals.map((s) => `- signal: ${s}`),
      ...m.alerts.map((a) => `- alert: ${a}`),
      `Cadence: ${m.reviewCadence}`,
      "",
      "Next: `code_loop` (write→run→test→inspect→fix→retest)",
    ].join("\n"),
  };
}

export async function codeLoop(opts: {
  projectId: string;
}): Promise<CodingPipelineResult> {
  let project = await requireCodingProject(opts.projectId);
  project = await saveCodingProject(buildCodingLoop(project));
  return {
    project,
    text: [
      formatLoop(project.loop!),
      "",
      "STRAY guard: this proves the loop — not a coding dump factory / auto-deploy.",
    ].join("\n"),
    vaultNote: {
      relPath: `CODING/Projects/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function codeStatus(opts?: {
  projectId?: string;
}): Promise<string> {
  if (opts?.projectId) {
    const p = await requireCodingProject(opts.projectId);
    return [
      `Project ${p.id}`,
      `Stage: ${p.stage}`,
      `Idea: ${p.seedIdea}`,
      `Requirements: ${p.requirements.length}`,
      `Competitors: ${p.competitors.length}`,
      `Loop OK: ${p.loop?.ok ?? false}`,
      `Ready to ship: ${p.security?.readyToShip ?? false}`,
      "Rule: write→run→test→inspect→fix→retest; never auto-deploy.",
    ].join("\n");
  }
  const all = await listCodingProjects();
  if (!all.length) return "No Coding projects yet. Use code_start.";
  return all
    .map((p) => `- ${p.id} [${p.stage}] ${p.seedIdea.slice(0, 60)}`)
    .join("\n");
}
