import type { RepurposeProject } from "@/lib/rick-repurpose/types";
import {
  buildSourceFromManual,
  buildSourceFromVideoPackage,
  formatIngestStatus,
} from "@/lib/rick-repurpose/ingest";
import {
  analyzeSource,
  buildBlog,
  buildCompliance,
  buildEmail,
  buildFacebook,
  buildPackage,
  buildPinterest,
  buildQuotes,
  buildShorts,
  buildTikTok,
  formatAnalysis,
  formatCompliance,
  formatPackage,
  formatQuotes,
  formatShorts,
  formatSocial,
  packageToVaultNote,
} from "@/lib/rick-repurpose/channels";
import {
  createRepurposeProject,
  listRepurposeProjects,
  requireRepurposeProject,
  saveRepurposeProject,
} from "@/lib/rick-repurpose/store";
import { getVideoProject } from "@/lib/rick-video/store";

export type RepurposePipelineResult = {
  project: RepurposeProject;
  text: string;
  vaultNote?: { relPath: string; content: string };
};

export async function repurposeStart(opts: {
  title?: string;
  summary?: string;
  videoProjectId?: string;
  audience?: string;
  kidsSafe?: boolean;
}): Promise<RepurposePipelineResult> {
  let source;
  if (opts.videoProjectId) {
    const vp = await getVideoProject(opts.videoProjectId);
    if (!vp) throw new Error(`Video project not found: ${opts.videoProjectId}`);
    const title =
      opts.title?.trim() ||
      vp.package?.title ||
      vp.concept?.title ||
      vp.seedIdea;
    const summary =
      opts.summary?.trim() ||
      vp.package?.description ||
      vp.concept?.logline ||
      vp.seedIdea;
    source = buildSourceFromVideoPackage({
      videoProjectId: opts.videoProjectId,
      title,
      summary,
      audience: opts.audience,
      kidsSafe: opts.kidsSafe,
    });
  } else {
    if (!opts.title?.trim() || !opts.summary?.trim()) {
      throw new Error(
        "repurpose_start needs title+summary, or video_project_id.",
      );
    }
    source = buildSourceFromManual({
      title: opts.title,
      summary: opts.summary,
      audience: opts.audience,
      kidsSafe: opts.kidsSafe,
    });
  }
  const project = await saveRepurposeProject(createRepurposeProject(source));
  return { project, text: formatIngestStatus(project) };
}

export async function repurposeAnalyze(opts: {
  projectId: string;
}): Promise<RepurposePipelineResult> {
  let project = await requireRepurposeProject(opts.projectId);
  project = await saveRepurposeProject(analyzeSource(project));
  return {
    project,
    text: `${formatAnalysis(project.analysis!)}\n\nNext: \`repurpose_shorts\``,
  };
}

export async function repurposeShorts(opts: {
  projectId: string;
}): Promise<RepurposePipelineResult> {
  let project = await requireRepurposeProject(opts.projectId);
  project = await saveRepurposeProject(buildShorts(project));
  return {
    project,
    text: `${formatShorts(project.shorts)}\n\nNext: \`repurpose_tiktok\``,
  };
}

export async function repurposeTiktok(opts: {
  projectId: string;
}): Promise<RepurposePipelineResult> {
  let project = await requireRepurposeProject(opts.projectId);
  project = await saveRepurposeProject(buildTikTok(project));
  return {
    project,
    text: `${formatSocial(project.tiktok)}\n\nNext: \`repurpose_facebook\``,
  };
}

export async function repurposeFacebook(opts: {
  projectId: string;
}): Promise<RepurposePipelineResult> {
  let project = await requireRepurposeProject(opts.projectId);
  project = await saveRepurposeProject(buildFacebook(project));
  return {
    project,
    text: `${formatSocial(project.facebook)}\n\nNext: \`repurpose_quotes\``,
  };
}

export async function repurposeQuotes(opts: {
  projectId: string;
}): Promise<RepurposePipelineResult> {
  let project = await requireRepurposeProject(opts.projectId);
  project = await saveRepurposeProject(buildQuotes(project));
  return {
    project,
    text: `${formatQuotes(project.quotes)}\n\nNext: \`repurpose_blog\``,
  };
}

export async function repurposeBlog(opts: {
  projectId: string;
}): Promise<RepurposePipelineResult> {
  let project = await requireRepurposeProject(opts.projectId);
  project = await saveRepurposeProject(buildBlog(project));
  const b = project.blog!;
  return {
    project,
    text: [
      `BLOG: ${b.title}`,
      `slug: ${b.slug}`,
      ...b.sections.map((s) => `- ${s}`),
      `CTA: ${b.cta}`,
      "",
      "Next: `repurpose_email`",
    ].join("\n"),
  };
}

export async function repurposeEmail(opts: {
  projectId: string;
}): Promise<RepurposePipelineResult> {
  let project = await requireRepurposeProject(opts.projectId);
  project = await saveRepurposeProject(buildEmail(project));
  const e = project.email!;
  return {
    project,
    text: [
      `EMAIL subject: ${e.subject}`,
      `preview: ${e.preview}`,
      ...e.bodyBeats.map((beat) => `- ${beat}`),
      `CTA: ${e.cta}`,
      "",
      "Next: `repurpose_pinterest`",
    ].join("\n"),
  };
}

export async function repurposePinterest(opts: {
  projectId: string;
}): Promise<RepurposePipelineResult> {
  let project = await requireRepurposeProject(opts.projectId);
  project = await saveRepurposeProject(buildPinterest(project));
  return {
    project,
    text: [
      "PINTEREST:",
      ...project.pinterest.map(
        (p) => `- ${p.id}: ${p.title} → ${p.boardHint}`,
      ),
      "",
      "Next: `repurpose_package`",
    ].join("\n"),
  };
}

export async function repurposePackage(opts: {
  projectId: string;
}): Promise<RepurposePipelineResult> {
  let project = await requireRepurposeProject(opts.projectId);
  project = await saveRepurposeProject(buildPackage(project));
  return {
    project,
    text: formatPackage(project.package!),
    vaultNote: {
      relPath: `VIDEOS/Repurpose/${project.id}.md`,
      content: packageToVaultNote(project),
    },
  };
}

export async function repurposeCompliance(opts: {
  projectId: string;
}): Promise<RepurposePipelineResult> {
  let project = await requireRepurposeProject(opts.projectId);
  project = await saveRepurposeProject(buildCompliance(project));
  return {
    project,
    text: [
      formatCompliance(project.compliance!),
      "",
      "Publishing still requires Michael L3. Coding/Etsy remain STRAY.",
    ].join("\n"),
  };
}

export async function repurposeStatus(opts?: {
  projectId?: string;
}): Promise<string> {
  if (opts?.projectId) {
    const p = await requireRepurposeProject(opts.projectId);
    return [
      `Project ${p.id}`,
      `Stage: ${p.stage}`,
      `Source: ${p.source.title} (${p.source.kind})`,
      `Shorts: ${p.shorts.length}`,
      `TikTok: ${p.tiktok.length}`,
      `FB: ${p.facebook.length}`,
      `Quotes: ${p.quotes.length}`,
      `Pins: ${p.pinterest.length}`,
      `Ready to post: ${p.compliance?.readyToPost ?? false}`,
      "Rule: one source → many channels; never auto-post.",
    ].join("\n");
  }
  const all = await listRepurposeProjects();
  if (!all.length) return "No Repurpose projects yet. Use repurpose_start.";
  return all
    .map((p) => `- ${p.id} [${p.stage}] ${p.source.title.slice(0, 60)}`)
    .join("\n");
}
