import type { EtsyProject } from "@/lib/rick-etsy/types";
import {
  buildCreate,
  buildDesign,
  buildEvaluate,
  buildImprove,
  buildListing,
  buildMarketing,
  buildMockups,
  buildMonitor,
  buildPublish,
  buildResearch,
  buildSeo,
  formatEvaluation,
  formatPublish,
  formatResearch,
  projectToVaultNote,
} from "@/lib/rick-etsy/workflow";
import {
  createEtsyProject,
  listEtsyProjects,
  requireEtsyProject,
  saveEtsyProject,
} from "@/lib/rick-etsy/store";

export type EtsyPipelineResult = {
  project: EtsyProject;
  text: string;
  vaultNote?: { relPath: string; content: string };
};

export async function etsyStart(opts: {
  seedIdea: string;
  lane?: string;
}): Promise<EtsyPipelineResult> {
  if (!opts.seedIdea.trim()) throw new Error("etsy_start needs seed_idea.");
  const project = await saveEtsyProject(
    createEtsyProject({ seedIdea: opts.seedIdea, lane: opts.lane }),
  );
  return {
    project,
    text: [
      `Etsy project ${project.id} · stage=${project.stage}`,
      `Idea: ${project.seedIdea}`,
      "",
      "Next: `etsy_research`",
      "STRAY guard: Etsy Business Engine — research→evaluate→…→publish→monitor→improve. Not an Etsy dump factory. No auto-publish. No invented revenue.",
    ].join("\n"),
  };
}

export async function etsyResearch(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildResearch(project));
  return {
    project,
    text: `${formatResearch(project.research!)}\n\nNext: \`etsy_evaluate\``,
    vaultNote: {
      relPath: `ETSY/Research/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function etsyEvaluate(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildEvaluate(project));
  return {
    project,
    text: `${formatEvaluation(project.evaluation!)}\n\nNext: \`etsy_design\``,
  };
}

export async function etsyDesign(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildDesign(project));
  const d = project.design!;
  return {
    project,
    text: [
      `Product: ${d.productName}`,
      d.concept,
      "Differentiators:",
      ...d.differentiators.map((x) => `- ${x}`),
      "",
      "Next: `etsy_create`",
    ].join("\n"),
    vaultNote: {
      relPath: `ETSY/Products/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function etsyCreate(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildCreate(project));
  const c = project.createPlan!;
  return {
    project,
    text: [
      "Production steps:",
      ...c.productionSteps.map((s) => `- ${s}`),
      "Quality:",
      ...c.qualityChecks.map((q) => `- ${q}`),
      "",
      "Next: `etsy_mockups`",
    ].join("\n"),
  };
}

export async function etsyMockups(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildMockups(project));
  const m = project.mockups!;
  return {
    project,
    text: [
      "Mockup shots:",
      ...m.shots.map((s) => `- ${s}`),
      "",
      "Next: `etsy_listing`",
    ].join("\n"),
  };
}

export async function etsyListing(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildListing(project));
  const l = project.listing!;
  return {
    project,
    text: [
      `Title: ${l.title}`,
      "Description outline:",
      ...l.descriptionOutline.map((d) => `- ${d}`),
      `Tags (${l.tags.length}): ${l.tags.join(", ")}`,
      `Price: ${l.priceBand}`,
      "",
      "Next: `etsy_seo`",
    ].join("\n"),
    vaultNote: {
      relPath: `ETSY/Listings/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function etsySeo(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildSeo(project));
  const s = project.seo!;
  return {
    project,
    text: [
      "Primary keywords:",
      ...s.primaryKeywords.map((k) => `- ${k}`),
      "Secondary:",
      ...s.secondaryKeywords.map((k) => `- ${k}`),
      "",
      "Next: `etsy_marketing`",
    ].join("\n"),
  };
}

export async function etsyMarketing(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildMarketing(project));
  const m = project.marketing!;
  return {
    project,
    text: [
      "Channels:",
      ...m.channels.map((c) => `- ${c}`),
      "First week:",
      ...m.firstWeekPlan.map((f) => `- ${f}`),
      "",
      "Next: `etsy_publish`",
    ].join("\n"),
    vaultNote: {
      relPath: `ETSY/Marketing/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function etsyPublish(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildPublish(project));
  return {
    project,
    text: [
      formatPublish(project.publish!),
      "",
      "Next: `etsy_monitor`",
      "No auto-publish — Michael L3 required.",
    ].join("\n"),
    vaultNote: {
      relPath: `ETSY/Listings/${project.id}-publish.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function etsyMonitor(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildMonitor(project));
  const m = project.monitor!;
  return {
    project,
    text: [
      `Cadence: ${m.cadence}`,
      "Metrics (cite live sources — never invent):",
      ...m.metrics.map((x) => `- ${x}`),
      "",
      "Next: `etsy_improve`",
    ].join("\n"),
    vaultNote: {
      relPath: `ETSY/Analytics/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function etsyImprove(opts: {
  projectId: string;
}): Promise<EtsyPipelineResult> {
  let project = await requireEtsyProject(opts.projectId);
  project = await saveEtsyProject(buildImprove(project));
  const i = project.improve!;
  return {
    project,
    text: [
      "Experiments:",
      ...i.experiments.map((e) => `- ${e}`),
      i.learningsHook,
      "Next actions:",
      ...i.nextActions.map((a) => `- ${a}`),
      "",
      "STRAY guard: improve from measured results — never invent sales figures.",
    ].join("\n"),
  };
}

export async function etsyStatus(opts?: {
  projectId?: string;
}): Promise<string> {
  if (opts?.projectId) {
    const p = await requireEtsyProject(opts.projectId);
    return [
      `Project ${p.id}`,
      `Stage: ${p.stage}`,
      `Idea: ${p.seedIdea}`,
      `Go/No-go: ${p.evaluation?.goNoGo ?? "n/a"}`,
      `Ready to publish: ${p.publish?.readyToPublish ?? false}`,
      "Rule: Etsy Business Engine — never auto-publish; never invent revenue.",
    ].join("\n");
  }
  const all = await listEtsyProjects();
  if (!all.length) return "No Etsy projects yet. Use etsy_start.";
  return all
    .map((p) => `- ${p.id} [${p.stage}] ${p.seedIdea.slice(0, 60)}`)
    .join("\n");
}
