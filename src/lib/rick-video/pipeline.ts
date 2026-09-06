import type { VideoProject } from "@/lib/rick-video/types";
import {
  VIDEO_DISCOVERY_QUESTIONS,
  answerVideoDiscovery,
  formatVideoDiscoveryStatus,
  nextVideoDiscoveryQuestion,
} from "@/lib/rick-video/discovery";
import {
  chooseVideoFormat,
  formatNiches,
  runVideoResearch,
  scoreVideoNiches,
} from "@/lib/rick-video/research";
import {
  buildVideoCharacters,
  buildVideoConcept,
  buildVideoScript,
  formatCharacters,
  formatConcept,
  formatScript,
} from "@/lib/rick-video/concept";
import {
  buildAssetList,
  buildAudioPlan,
  buildClipPlans,
  buildEditPlan,
  buildStoryboard,
  buildVideoCompliance,
  buildVideoPackage,
  buildVideoScenes,
  formatCompliance,
  formatPackage,
  formatQc,
  formatScenes,
  runVideoQc,
  scenesToVaultNote,
} from "@/lib/rick-video/scenes";
import {
  createVideoProject,
  listVideoProjects,
  requireVideoProject,
  saveVideoProject,
} from "@/lib/rick-video/store";

export type VideoPipelineResult = {
  project: VideoProject;
  text: string;
  vaultNote?: { relPath: string; content: string };
};

export async function videoDiscoverStart(opts: {
  seedIdea: string;
  lane?: string;
}): Promise<VideoPipelineResult> {
  const project = await saveVideoProject(
    createVideoProject({ seedIdea: opts.seedIdea, lane: opts.lane }),
  );
  return { project, text: formatVideoDiscoveryStatus(project) };
}

export async function videoDiscoverAnswer(opts: {
  projectId: string;
  questionId: string;
  answer: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(
    answerVideoDiscovery(project, opts.questionId, opts.answer),
  );
  return { project, text: formatVideoDiscoveryStatus(project) };
}

export async function videoResearch(opts: {
  projectId: string;
  mode?: "fixture" | "live" | "mixed";
  manualNotes?: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(
    await runVideoResearch(project, {
      mode: opts.mode,
      manualNotes: opts.manualNotes,
    }),
  );
  return {
    project,
    text: [
      `Research complete · long-term ${project.longTermScore ?? "?"}/10`,
      "",
      project.researchSummary ?? "",
      "",
      "Next: `video_niche`",
      "STRAY guard: still not a one-shot 30-minute render.",
    ].join("\n"),
  };
}

export async function videoNiche(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(scoreVideoNiches(project));
  return {
    project,
    text: [
      "Niche scores (Video Intelligence):",
      "",
      formatNiches(project.niches),
      "",
      "Next: `video_format`",
    ].join("\n"),
  };
}

export async function videoFormat(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(chooseVideoFormat(project));
  const f = project.format!;
  return {
    project,
    text: [
      `FORMAT: ${f.label}`,
      `Target ~${f.targetSeconds}s via ~${f.sceneCountHint} scenes`,
      f.notes,
      "",
      "Next: `video_concept`",
    ].join("\n"),
  };
}

export async function videoConcept(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildVideoConcept(project));
  return {
    project,
    text: `${formatConcept(project.concept!)}\n\nNext: \`video_script\``,
  };
}

export async function videoScript(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildVideoScript(project));
  return {
    project,
    text: `${formatScript(project.scriptBeats)}\n\nNext: \`video_characters\``,
  };
}

export async function videoCharacters(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildVideoCharacters(project));
  return {
    project,
    text: `${formatCharacters(project.characters)}\n\nNext: \`video_scenes\` (critical breakdown)`,
  };
}

export async function videoScenes(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildVideoScenes(project));
  return {
    project,
    text: [
      formatScenes(project.scenes),
      "",
      "CRITICAL: each scene is regenerable alone — never one-shot the episode.",
      "Next: `video_storyboard`",
    ].join("\n"),
    vaultNote: {
      relPath: `VIDEOS/Scenes/${project.id}.md`,
      content: scenesToVaultNote(project),
    },
  };
}

export async function videoStoryboard(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildStoryboard(project));
  return {
    project,
    text: [
      `Storyboard frames: ${project.storyboard.length}`,
      ...project.storyboard
        .slice(0, 8)
        .map((f) => `- S${f.sceneNumber} F${f.frame}: ${f.description}`),
      project.storyboard.length > 8 ? "…" : "",
      "",
      "Next: `video_assets`",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

export async function videoAssets(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildAssetList(project));
  return {
    project,
    text: [
      "ASSETS:",
      ...project.assets.map((a) => `- [${a.kind}] ${a.name}: ${a.notes}`),
      "",
      "Next: `video_clips`",
    ].join("\n"),
  };
}

export async function videoClips(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildClipPlans(project));
  return {
    project,
    text: [
      `CLIP PLANS (${project.clips.length}) — one regenerable clip per scene:`,
      ...project.clips.map(
        (c) =>
          `- ${c.clipId} scene ${c.sceneNumber} (~${c.durationSeconds}s) — ${c.regenHint}`,
      ),
      "",
      "Next: `video_audio`",
    ].join("\n"),
  };
}

export async function videoAudio(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildAudioPlan(project));
  const a = project.audio!;
  return {
    project,
    text: [
      `VO: ${a.voiceStyle}`,
      `Music: ${a.musicMood}`,
      `Kids-safe: ${a.kidsSafe}`,
      "SFX:",
      ...a.sfxCues.map((s) => `- ${s}`),
      "",
      "Next: `video_edit`",
    ].join("\n"),
  };
}

export async function videoEdit(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildEditPlan(project));
  const e = project.edit!;
  return {
    project,
    text: [
      `Assembly: ${e.assemblyOrder.join(" → ")}`,
      `Long-form target: ~${e.longFormTargetSeconds}s`,
      "Shorts cuts:",
      ...e.shortsCuts.map(
        (s) => `- ${s.title} (scenes ${s.sceneNumbers.join(",")})`,
      ),
      "",
      "Next: `video_qc`",
    ].join("\n"),
  };
}

export async function videoQc(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(runVideoQc(project));
  return {
    project,
    text: `${formatQc(project.qc!)}\n\nNext: \`video_compliance\``,
  };
}

export async function videoCompliance(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildVideoCompliance(project));
  return {
    project,
    text: [
      formatCompliance(project.compliance!),
      "",
      "Publishing still requires Michael L3. Etsy/Coding remain STRAY.",
    ].join("\n"),
  };
}

export async function videoPackage(opts: {
  projectId: string;
}): Promise<VideoPipelineResult> {
  let project = await requireVideoProject(opts.projectId);
  project = await saveVideoProject(buildVideoPackage(project));
  return {
    project,
    text: formatPackage(project.package!),
  };
}

export async function videoStatus(opts?: {
  projectId?: string;
}): Promise<string> {
  if (opts?.projectId) {
    const p = await requireVideoProject(opts.projectId);
    const next = nextVideoDiscoveryQuestion(p);
    return [
      `Project ${p.id}`,
      `Stage: ${p.stage}`,
      `Seed: ${p.seedIdea}`,
      `Discovery answers: ${p.discovery.length}`,
      `Scenes: ${p.scenes.length}`,
      `Clips: ${p.clips.length}`,
      `Format: ${p.format?.label ?? "n/a"}`,
      next ? `Next discovery Q: ${next.id}` : "Discovery complete",
      "Rule: scene-by-scene only — no one-shot long renders.",
    ].join("\n");
  }
  const all = await listVideoProjects();
  if (!all.length) return "No Video Intelligence projects yet. Use video_discover.";
  return all
    .map((p) => `- ${p.id} [${p.stage}] ${p.seedIdea.slice(0, 60)}`)
    .join("\n");
}

export { VIDEO_DISCOVERY_QUESTIONS };
