import type { RepurposeProject, SourceRef } from "@/lib/rick-repurpose/types";

export function buildSourceFromManual(opts: {
  title: string;
  summary: string;
  audience?: string;
  kidsSafe?: boolean;
}): SourceRef {
  return {
    kind: "manual",
    title: opts.title.trim(),
    summary: opts.summary.trim(),
    audience: opts.audience?.trim(),
    kidsSafe: opts.kidsSafe ?? true,
  };
}

export function buildSourceFromVideoPackage(opts: {
  videoProjectId: string;
  title: string;
  summary: string;
  audience?: string;
  kidsSafe?: boolean;
}): SourceRef {
  return {
    kind: "video_project",
    videoProjectId: opts.videoProjectId,
    title: opts.title.trim(),
    summary: opts.summary.trim() || opts.title.trim(),
    audience: opts.audience?.trim(),
    kidsSafe: opts.kidsSafe ?? true,
  };
}

export function formatIngestStatus(project: RepurposeProject): string {
  return [
    `Repurpose project ${project.id} · stage=${project.stage}`,
    `Source (${project.source.kind}): ${project.source.title}`,
    project.source.videoProjectId
      ? `Video project: ${project.source.videoProjectId}`
      : null,
    `Kids-safe default: ${project.source.kidsSafe}`,
    "",
    "## Summary",
    project.source.summary,
    "",
    "Next: `repurpose_analyze`",
    "STRAY guard: multi-channel package from one source — not a spam factory, never auto-post.",
  ]
    .filter(Boolean)
    .join("\n");
}
