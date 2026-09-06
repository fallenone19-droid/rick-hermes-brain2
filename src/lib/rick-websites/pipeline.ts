import type { WebsiteProject } from "@/lib/rick-websites/types";
import {
  buildAdmin,
  buildApi,
  buildAuth,
  buildBrief,
  buildBuildPlan,
  buildContent,
  buildDesign,
  buildIa,
  buildLaunch,
  buildMaintain,
  buildPayments,
  buildStack,
  buildTests,
  buildType,
  buildUx,
  formatBrief,
  formatLaunch,
  formatType,
  projectToVaultNote,
} from "@/lib/rick-websites/workflow";
import {
  createWebsiteProject,
  listWebsiteProjects,
  requireWebsiteProject,
  saveWebsiteProject,
} from "@/lib/rick-websites/store";

export type WebsitePipelineResult = {
  project: WebsiteProject;
  text: string;
  vaultNote?: { relPath: string; content: string };
};

export async function siteStart(opts: {
  seedIdea: string;
  lane?: string;
}): Promise<WebsitePipelineResult> {
  if (!opts.seedIdea.trim()) throw new Error("site_start needs seed_idea.");
  const project = await saveWebsiteProject(
    createWebsiteProject({ seedIdea: opts.seedIdea, lane: opts.lane }),
  );
  return {
    project,
    text: [
      `Website project ${project.id} · stage=${project.stage}`,
      `Idea: ${project.seedIdea}`,
      "",
      "Next: `site_brief`",
      "STRAY guard: Website Intelligence — typed site workflows + maintain. Not a website dump factory. No auto-publish.",
    ].join("\n"),
  };
}

export async function siteBrief(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildBrief(project));
  return {
    project,
    text: `${formatBrief(project.brief!)}\n\nNext: \`site_type\``,
  };
}

export async function siteType(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildType(project));
  return {
    project,
    text: `${formatType(project.typeChoice!)}\n\nNext: \`site_ia\``,
  };
}

export async function siteIa(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildIa(project));
  const ia = project.ia!;
  return {
    project,
    text: [
      "IA pages:",
      ...ia.pages.map((p) => `- ${p}`),
      "Nav:",
      ...ia.nav.map((n) => `- ${n}`),
      "",
      "Next: `site_ux`",
    ].join("\n"),
  };
}

export async function siteUx(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildUx(project));
  const ux = project.ux!;
  return {
    project,
    text: [
      "UX flows:",
      ...ux.primaryFlows.map((f) => `- ${f}`),
      "Screens:",
      ...ux.screens.map((s) => `- ${s}`),
      "",
      "Next: `site_design`",
    ].join("\n"),
  };
}

export async function siteDesign(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildDesign(project));
  const d = project.design!;
  return {
    project,
    text: [
      d.visualDirection,
      "Tokens:",
      ...d.tokens.map((t) => `- ${t}`),
      "Components:",
      ...d.components.map((c) => `- ${c}`),
      "",
      "Next: `site_content`",
    ].join("\n"),
  };
}

export async function siteContent(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildContent(project));
  const c = project.content!;
  return {
    project,
    text: [
      `Headline: ${c.homepageHeadline}`,
      "Sections:",
      ...c.sections.map((s) => `- ${s}`),
      `CTA: ${c.cta}`,
      "",
      "Next: `site_stack`",
    ].join("\n"),
    vaultNote: {
      relPath: `WEBSITES/Content/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function siteStack(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildStack(project));
  const s = project.stack!;
  return {
    project,
    text: [
      `FE: ${s.frontend}`,
      `BE: ${s.backend}`,
      `Data: ${s.data}`,
      `Host: ${s.hosting}`,
      ...s.notes.map((n) => `- ${n}`),
      "",
      "Next: `site_api`",
    ].join("\n"),
  };
}

export async function siteApi(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildApi(project));
  const a = project.api!;
  return {
    project,
    text: [
      "API resources:",
      ...a.resources.map((r) => `- ${r}`),
      "Endpoints:",
      ...a.endpoints.map((e) => `- ${e}`),
      "",
      "Next: `site_auth`",
    ].join("\n"),
  };
}

export async function siteAuth(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildAuth(project));
  const a = project.auth!;
  return {
    project,
    text: [
      "Auth providers:",
      ...a.providers.map((p) => `- ${p}`),
      "Roles:",
      ...a.roles.map((r) => `- ${r}`),
      "",
      "Next: `site_payments`",
    ].join("\n"),
  };
}

export async function sitePayments(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildPayments(project));
  const p = project.payments!;
  return {
    project,
    text: [
      `Payments: ${p.provider}`,
      ...p.flows.map((f) => `- ${f}`),
      "",
      "Next: `site_admin`",
    ].join("\n"),
  };
}

export async function siteAdmin(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildAdmin(project));
  const a = project.admin!;
  return {
    project,
    text: [
      "Admin panels:",
      ...a.panels.map((p) => `- ${p}`),
      "",
      "Next: `site_build`",
    ].join("\n"),
  };
}

export async function siteBuild(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildBuildPlan(project));
  const b = project.build!;
  return {
    project,
    text: [
      "Build milestones:",
      ...b.milestones.map((m) => `- ${m}`),
      b.loopNote,
      "",
      "Next: `site_test`",
    ].join("\n"),
    vaultNote: {
      relPath: `WEBSITES/Projects/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function siteTest(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildTests(project));
  const t = project.tests!;
  return {
    project,
    text: [
      "Tests:",
      ...t.unit.map((u) => `- unit: ${u}`),
      ...t.e2e.map((e) => `- e2e: ${e}`),
      ...t.a11y.map((a) => `- a11y: ${a}`),
      "",
      "Next: `site_launch`",
    ].join("\n"),
  };
}

export async function siteLaunch(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildLaunch(project));
  return {
    project,
    text: [
      formatLaunch(project.launch!),
      "",
      "Next: `site_maintain`",
      "No auto-publish — Michael L3 required.",
    ].join("\n"),
    vaultNote: {
      relPath: `WEBSITES/Launches/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function siteMaintain(opts: {
  projectId: string;
}): Promise<WebsitePipelineResult> {
  let project = await requireWebsiteProject(opts.projectId);
  project = await saveWebsiteProject(buildMaintain(project));
  const m = project.maintain!;
  return {
    project,
    text: [
      `Maintain cadence: ${m.cadence}`,
      ...m.tasks.map((t) => `- ${t}`),
      "Monitors:",
      ...m.monitors.map((x) => `- ${x}`),
      "",
      "STRAY guard: maintain continuously — never dump a site and walk away.",
    ].join("\n"),
    vaultNote: {
      relPath: `WEBSITES/Maintenance/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function siteStatus(opts?: {
  projectId?: string;
}): Promise<string> {
  if (opts?.projectId) {
    const p = await requireWebsiteProject(opts.projectId);
    return [
      `Project ${p.id}`,
      `Stage: ${p.stage}`,
      `Idea: ${p.seedIdea}`,
      `Kind: ${p.typeChoice?.kind ?? "n/a"}`,
      `Ready to launch: ${p.launch?.readyToLaunch ?? false}`,
      "Rule: typed website workflows + maintain; never auto-publish.",
    ].join("\n");
  }
  const all = await listWebsiteProjects();
  if (!all.length) return "No Website projects yet. Use site_start.";
  return all
    .map((p) => `- ${p.id} [${p.stage}] ${p.seedIdea.slice(0, 60)}`)
    .join("\n");
}
