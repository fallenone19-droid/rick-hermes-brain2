import type {
  ScriptBeat,
  VideoCharacter,
  VideoConcept,
  VideoProject,
} from "@/lib/rick-video/types";

export function buildVideoConcept(project: VideoProject): VideoProject {
  if (!project.format) {
    throw new Error("Run video_format before concept.");
  }
  const top = project.niches[0];
  const diff =
    project.discovery.find((d) => d.questionId === "differentiator")?.answer ??
    "constraint twist TBD";
  const series =
    project.discovery.find((d) => d.questionId === "series")?.answer ??
    "series TBD";
  const concept: VideoConcept = {
    title: top.niche.slice(0, 80),
    logline: `${project.seedIdea} — with twist: ${diff}`,
    hook: "Cold open on the constraint failing in a funny, gentle way.",
    seriesAngle: series,
    whyNotOneShot:
      "Locked rule: long videos are assemblies of short regenerable scenes — never a single 30-minute generation.",
  };
  return {
    ...project,
    stage: "script",
    concept,
    updatedAt: new Date().toISOString(),
  };
}

export function buildVideoScript(project: VideoProject): VideoProject {
  if (!project.concept || !project.format) {
    throw new Error("Run video_concept before script.");
  }
  const n = project.format.sceneCountHint;
  const secondsEach = Math.max(
    8,
    Math.round(project.format.targetSeconds / n),
  );
  const labels = [
    "Cold open / hook",
    "Want appears",
    "Constraint bites",
    "Failed clever try",
    "Friend helps",
    "Second try",
    "Soft win",
    "Tag / series seed",
    "Callback beat",
    "B-plot beat",
    "Quiet reset",
    "End card seed",
  ];
  const scriptBeats: ScriptBeat[] = Array.from({ length: n }, (_, i) => ({
    number: i + 1,
    label: labels[i] ?? `Beat ${i + 1}`,
    purpose:
      i === 0
        ? "Hook viewer in under 3 seconds"
        : i === n - 1
          ? "Land softly + seed next episode"
          : "Advance episode engine one micro-step",
    approxSeconds: secondsEach,
  }));
  return {
    ...project,
    stage: "characters",
    scriptBeats,
    updatedAt: new Date().toISOString(),
  };
}

export function buildVideoCharacters(project: VideoProject): VideoProject {
  if (!project.scriptBeats.length) {
    throw new Error("Run video_script before characters.");
  }
  const characters: VideoCharacter[] = [
    {
      name: "Lead",
      role: "protagonist",
      look: "Simple readable silhouette; one signature color",
      voice: "Warm, short sentences, age-true",
      doNotCopy: "Do not mimic distinctive designs of known kids IPs",
    },
    {
      name: "Buddy",
      role: "foil/friend",
      look: "Contrasting shape; softer palette",
      voice: "Curious questions + gentle objections",
      doNotCopy: "No knockoff sidekick designs from major studios",
    },
  ];
  return {
    ...project,
    stage: "scenes",
    characters,
    updatedAt: new Date().toISOString(),
  };
}

export function formatConcept(c: VideoConcept): string {
  return [
    `TITLE: ${c.title}`,
    `LOGLINE: ${c.logline}`,
    `HOOK: ${c.hook}`,
    `SERIES: ${c.seriesAngle}`,
    `ONE-SHOT BAN: ${c.whyNotOneShot}`,
  ].join("\n");
}

export function formatScript(beats: ScriptBeat[]): string {
  return [
    "SCRIPT BEATS (not a one-shot teleplay dump):",
    ...beats.map(
      (b) =>
        `${b.number}. ${b.label} (~${b.approxSeconds}s) — ${b.purpose}`,
    ),
  ].join("\n");
}

export function formatCharacters(chars: VideoCharacter[]): string {
  return chars
    .map(
      (c) =>
        `- **${c.name}** (${c.role}) look=${c.look}; voice=${c.voice}; doNotCopy=${c.doNotCopy}`,
    )
    .join("\n");
}
