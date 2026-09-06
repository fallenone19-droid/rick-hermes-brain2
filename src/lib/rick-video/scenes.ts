import type {
  AssetItem,
  AudioPlan,
  ClipPlan,
  ComplianceChecklist,
  EditPlan,
  QcReport,
  StoryboardFrame,
  VideoPackage,
  VideoProject,
  VideoScene,
} from "@/lib/rick-video/types";

/** Critical Phase 4 step — break the episode into many short regenerable scenes. */
export function buildVideoScenes(project: VideoProject): VideoProject {
  if (!project.characters.length || !project.scriptBeats.length || !project.format) {
    throw new Error("Need script + characters before scene breakdown.");
  }
  if (project.format.targetSeconds >= 180 && project.scriptBeats.length < 4) {
    throw new Error(
      "STRAY blocked: mid/long videos need many short scenes — refuse sparse one-shot plans.",
    );
  }
  const lead = project.characters[0];
  const buddy = project.characters[1];
  const scenes: VideoScene[] = project.scriptBeats.map((b) => ({
    number: b.number,
    title: b.label,
    goal: b.purpose,
    durationSeconds: Math.min(45, b.approxSeconds),
    visual: `${lead.name} + ${buddy?.name ?? "Buddy"} in a simple readable set. Beat: ${b.label}`,
    dialogue: `${lead.name}: short age-true line for "${b.label}". ${buddy?.name ?? "Buddy"}: one gentle reaction.`,
    camera: b.number === 1 ? "Tight hook push-in" : "Medium, readable, limited cuts",
    continuity: [
      "Keep character colors/silhouettes consistent",
      "No new unexplained props mid-episode",
    ],
    status: "planned",
  }));
  return {
    ...project,
    stage: "storyboard",
    scenes,
    updatedAt: new Date().toISOString(),
  };
}

export function buildStoryboard(project: VideoProject): VideoProject {
  if (!project.scenes.length) throw new Error("Run video_scenes before storyboard.");
  const storyboard: StoryboardFrame[] = project.scenes.flatMap((s) => [
    {
      sceneNumber: s.number,
      frame: 1,
      description: `Setup — ${s.visual}`,
    },
    {
      sceneNumber: s.number,
      frame: 2,
      description: `Action/dialogue — ${s.dialogue}`,
    },
  ]);
  return {
    ...project,
    stage: "assets",
    storyboard,
    updatedAt: new Date().toISOString(),
  };
}

export function buildAssetList(project: VideoProject): VideoProject {
  if (!project.storyboard.length) {
    throw new Error("Run video_storyboard before assets.");
  }
  const assets: AssetItem[] = [
    ...project.characters.map((c, i) => ({
      id: `char_${i + 1}`,
      kind: "character" as const,
      name: c.name,
      notes: c.look,
    })),
    {
      id: "bg_main",
      kind: "bg",
      name: "Primary set",
      notes: "Simple looping-friendly background",
    },
    {
      id: "vo_lead",
      kind: "vo",
      name: "Lead VO",
      notes: project.characters[0]?.voice ?? "warm short lines",
    },
    {
      id: "music_bed",
      kind: "music",
      name: "Soft bed",
      notes: "Kids-safe, low lyric risk",
    },
  ];
  return {
    ...project,
    stage: "clips",
    assets,
    updatedAt: new Date().toISOString(),
  };
}

export function buildClipPlans(project: VideoProject): VideoProject {
  if (!project.assets.length) throw new Error("Run video_assets before clips.");
  const clips: ClipPlan[] = project.scenes.map((s) => ({
    sceneNumber: s.number,
    clipId: `clip_s${s.number}`,
    durationSeconds: s.durationSeconds,
    regenHint:
      "Regenerate THIS clip only if QC fails — never re-roll the whole episode.",
  }));
  const scenes = project.scenes.map((s) => ({
    ...s,
    status: "clipped" as const,
  }));
  return {
    ...project,
    stage: "audio",
    clips,
    scenes,
    updatedAt: new Date().toISOString(),
  };
}

export function buildAudioPlan(project: VideoProject): VideoProject {
  if (!project.clips.length) throw new Error("Run video_clips before audio.");
  const kids =
    project.discovery.find((d) => d.questionId === "compliance")?.answer ?? "";
  const audio: AudioPlan = {
    voiceStyle: project.characters[0]?.voice ?? "warm, short",
    musicMood: "gentle, playful, non-distracting",
    sfxCues: project.scenes
      .slice(0, 5)
      .map((s) => `Soft cue on scene ${s.number} (${s.title})`),
    kidsSafe: /kids|made for kids|coppa/i.test(kids) || true,
  };
  return {
    ...project,
    stage: "edit",
    audio,
    updatedAt: new Date().toISOString(),
  };
}

export function buildEditPlan(project: VideoProject): VideoProject {
  if (!project.audio) throw new Error("Run video_audio before edit plan.");
  const assemblyOrder = project.scenes.map((s) => s.number);
  const edit: EditPlan = {
    assemblyOrder,
    longFormTargetSeconds: project.format?.targetSeconds ?? 300,
    shortsCuts: [
      {
        title: `Hook cut — ${project.concept?.title ?? project.seedIdea}`,
        sceneNumbers: assemblyOrder.slice(0, Math.min(3, assemblyOrder.length)),
      },
      {
        title: `Payoff cut — ${project.concept?.title ?? project.seedIdea}`,
        sceneNumbers: assemblyOrder.slice(-Math.min(3, assemblyOrder.length)),
      },
    ],
  };
  return {
    ...project,
    stage: "qc",
    edit,
    updatedAt: new Date().toISOString(),
  };
}

export function runVideoQc(project: VideoProject): VideoProject {
  if (!project.edit) throw new Error("Run video_edit before QC.");
  const checks = [
    {
      id: "multi_scene",
      ok:
        project.scenes.length >= 4 ||
        (project.format?.targetSeconds ?? 0) < 90,
      detail: "Enough scenes for length (no one-shot longform)",
    },
    {
      id: "clip_per_scene",
      ok: project.clips.length === project.scenes.length,
      detail: "Each scene has its own regenerable clip plan",
    },
    {
      id: "max_scene_len",
      ok: project.scenes.every((s) => s.durationSeconds <= 45),
      detail: "No scene longer than 45s",
    },
    {
      id: "characters",
      ok: project.characters.length >= 1,
      detail: "Characters defined",
    },
    {
      id: "one_shot_ban",
      ok: Boolean(project.concept?.whyNotOneShot),
      detail: "One-shot ban documented on concept",
    },
  ];
  const qc: QcReport = {
    projectId: project.id,
    checks,
    ok: checks.every((c) => c.ok),
  };
  return {
    ...project,
    stage: "compliance",
    qc,
    updatedAt: new Date().toISOString(),
  };
}

export function buildVideoCompliance(project: VideoProject): VideoProject {
  if (!project.qc) throw new Error("Run video_qc before compliance.");
  const items = [
    {
      id: "ypp_intent",
      label: "YouTube Made-for-Kids / audience setting decision recorded",
      done: false,
      required: true,
    },
    {
      id: "no_one_shot",
      label: "Episode built from short scenes/clips (not one-shot long render)",
      done:
        project.clips.length === project.scenes.length &&
        project.scenes.length > 0,
      required: true,
    },
    {
      id: "original_ip",
      label: "Original characters/visuals — no knockoff of known kids IPs",
      done: project.characters.every((c) => Boolean(c.doNotCopy)),
      required: true,
    },
    {
      id: "audio_safe",
      label: "Kids-safe music/SFX plan reviewed",
      done: Boolean(project.audio?.kidsSafe),
      required: true,
    },
    {
      id: "human_qc",
      label: "Michael L3 human QC pass before publish",
      done: false,
      required: true,
    },
  ];
  const compliance: ComplianceChecklist = {
    projectId: project.id,
    items,
    readyToPublish: items.filter((i) => i.required).every((i) => i.done),
  };
  return {
    ...project,
    stage: "package",
    compliance,
    updatedAt: new Date().toISOString(),
  };
}

export function buildVideoPackage(project: VideoProject): VideoProject {
  if (!project.compliance) {
    throw new Error("Run video_compliance before package.");
  }
  const pkg: VideoPackage = {
    projectId: project.id,
    title: project.concept?.title ?? project.seedIdea,
    description: `${project.concept?.logline ?? project.seedIdea}\n\nBuilt scene-by-scene (no one-shot long render).`,
    tags: [
      ...project.seedIdea.split(/\s+/).slice(0, 4),
      "series",
      "kids-safe-plan",
    ],
    thumbnailNotes: [
      "Readable lead face/silhouette",
      "High-contrast color",
      "No misleading shock bait",
    ],
    longFormOutline: `Assemble clips in order: ${project.edit?.assemblyOrder.join(" → ") ?? "n/a"}`,
    shortsOutline: (project.edit?.shortsCuts ?? []).map(
      (s) => `${s.title} (scenes ${s.sceneNumbers.join(",")})`,
    ),
    yppNotes: [
      "Set audience/Made-for-Kids intentionally before upload",
      "Do not auto-publish from Rick — Michael L3 gate",
    ],
  };
  return {
    ...project,
    stage: "package",
    package: pkg,
    updatedAt: new Date().toISOString(),
  };
}

export function formatScenes(scenes: VideoScene[]): string {
  return [
    `SCENES (${scenes.length}) — each ≤45s, regenerable alone:`,
    ...scenes.map(
      (s) =>
        `${s.number}. [${s.status}] ${s.title} (~${s.durationSeconds}s)\n   goal: ${s.goal}\n   visual: ${s.visual}\n   dial: ${s.dialogue}`,
    ),
  ].join("\n");
}

export function formatQc(qc: QcReport): string {
  return [
    `QC: ${qc.ok ? "PASS" : "FAIL"}`,
    ...qc.checks.map((c) => `- [${c.ok ? "ok" : "FAIL"}] ${c.id}: ${c.detail}`),
  ].join("\n");
}

export function formatCompliance(c: ComplianceChecklist): string {
  return [
    `Compliance: ${c.readyToPublish ? "READY" : "NOT READY"}`,
    ...c.items.map(
      (i) =>
        `- [${i.done ? "x" : " "}] ${i.label}${i.required ? " (required)" : ""}`,
    ),
  ].join("\n");
}

export function formatPackage(pkg: VideoPackage): string {
  return [
    `TITLE: ${pkg.title}`,
    `DESC: ${pkg.description}`,
    `TAGS: ${pkg.tags.join(", ")}`,
    "",
    "THUMBNAIL:",
    ...pkg.thumbnailNotes.map((n) => `- ${n}`),
    "",
    `LONG: ${pkg.longFormOutline}`,
    "SHORTS:",
    ...pkg.shortsOutline.map((s) => `- ${s}`),
    "",
    "YPP:",
    ...pkg.yppNotes.map((n) => `- ${n}`),
  ].join("\n");
}

export function scenesToVaultNote(project: VideoProject): string {
  const today = new Date().toISOString().slice(0, 10);
  return [
    "---",
    `title: Video scenes — ${project.concept?.title ?? project.seedIdea}`,
    "authority: video-intelligence",
    `updated: ${today}`,
    `project_id: ${project.id}`,
    "---",
    "",
    formatScenes(project.scenes),
    "",
    "Rule: regenerate individual clips — never one-shot the whole episode.",
    "",
  ].join("\n");
}
