import type { NicheScore, VideoFormat, VideoProject } from "@/lib/rick-video/types";
import { runResearch } from "@/lib/rick-research/pipeline";
import { formatOpportunityCard } from "@/lib/rick-research/recommend";

function clamp(n: number): number {
  return Math.max(0, Math.min(10, Math.round(n * 10) / 10));
}

export async function runVideoResearch(
  project: VideoProject,
  opts?: { mode?: "fixture" | "live" | "mixed"; manualNotes?: string },
): Promise<VideoProject> {
  if (project.discovery.length < 3) {
    throw new Error(
      "Discovery incomplete — answer at least 3 video discovery questions before research.",
    );
  }
  const audience =
    project.discovery.find((d) => d.questionId === "audience")?.answer ?? "";
  const channel =
    project.discovery.find((d) => d.questionId === "channel")?.answer ?? "";
  const question = [
    `YouTube / kids-safe video niche viability: ${project.seedIdea}`,
    audience ? `Audience: ${audience}` : "",
    channel ? `Channel goal: ${channel}` : "",
  ]
    .filter(Boolean)
    .join(" — ");

  const run = await runResearch({
    question,
    lane: project.lane ?? "videos",
    mode: opts?.mode ?? "fixture",
    manualNotes: opts?.manualNotes,
  });

  return {
    ...project,
    stage: "niche",
    researchSummary: formatOpportunityCard(run.card),
    longTermScore: run.card.longTermScore,
    updatedAt: new Date().toISOString(),
  };
}

export function scoreVideoNiches(project: VideoProject): VideoProject {
  if (!project.researchSummary) {
    throw new Error("Run video_research before niche scoring.");
  }
  const base = project.longTermScore ?? 5;
  const kids =
    project.discovery.find((d) => d.questionId === "compliance")?.answer ?? "";
  const series =
    project.discovery.find((d) => d.questionId === "series")?.answer ?? "";
  const diff =
    project.discovery.find((d) => d.questionId === "differentiator")?.answer ??
    "";

  const niches: NicheScore[] = [
    {
      niche: `${project.seedIdea} (core series)`,
      demand: clamp(base),
      competition: clamp(10 - base * 0.55),
      seriesPotential: clamp(
        /series|engine|repeat/i.test(series) ? base + 1.5 : base - 1,
      ),
      kidsPolicyRisk: clamp(/kids|made for kids|coppa|ypp/i.test(kids) ? 7.5 : 4),
      monetization: clamp(/kids|made for kids/i.test(kids) ? base - 1.5 : base),
      overall: clamp(base),
      rationale:
        "Scored from Research Engine card + discovery. Kids policy can cap direct RPM.",
      confidence: "medium" as const,
    },
    {
      niche: diff
        ? `${project.seedIdea} + twist: ${diff.slice(0, 70)}`
        : `${project.seedIdea} (narrower age wedge)`,
      demand: clamp(base - 0.4),
      competition: clamp(10 - base * 0.7),
      seriesPotential: clamp(base + 0.5),
      kidsPolicyRisk: clamp(/kids/i.test(kids) ? 7 : 3.5),
      monetization: clamp(base - 0.5),
      overall: clamp(base + 0.3),
      rationale: "Differentiation usually beats generic kids volume.",
      confidence: (diff ? "medium" : "low") as "medium" | "low",
    },
    {
      niche: `Parent-facing companion shorts for: ${project.seedIdea}`,
      demand: clamp(base - 1),
      competition: clamp(5),
      seriesPotential: clamp(5),
      kidsPolicyRisk: clamp(3),
      monetization: clamp(base),
      overall: clamp(base - 0.7),
      rationale: "Secondary lane — not a substitute for sticky kids IP.",
      confidence: "low" as const,
    },
  ].sort((a, b) => b.overall - a.overall);

  return {
    ...project,
    stage: "format",
    niches,
    updatedAt: new Date().toISOString(),
  };
}

export function formatNiches(niches: NicheScore[]): string {
  return niches
    .map(
      (n, i) =>
        [
          `### Niche ${i + 1}: ${n.niche}`,
          `OVERALL: ${n.overall}/10 (${n.confidence})`,
          `Demand ${n.demand} · Competition ${n.competition} · Series ${n.seriesPotential}`,
          `KidsPolicyRisk ${n.kidsPolicyRisk} · Monetization ${n.monetization}`,
          n.rationale,
        ].join("\n"),
    )
    .join("\n\n");
}

export function chooseVideoFormat(project: VideoProject): VideoProject {
  if (!project.niches.length) {
    throw new Error("Run video_niche before format selection.");
  }
  const length =
    project.discovery.find((d) => d.questionId === "length")?.answer ?? "";
  let format: VideoFormat;
  // Check long before short — answers often say "long … from many short scenes".
  if (/\blong\b|8\s*[–-]\s*15|8\s*[–-]\s*12|episode/i.test(length)) {
    format = {
      id: "long_scene_assembled",
      label: "Long episode (8–15m) assembled from many short scenes",
      targetSeconds: 600,
      sceneCountHint: 12,
      notes:
        "CRITICAL: do not render 10+ minutes in one shot. Plan ≤45s scenes, regenerate individually, assemble.",
    };
  } else if (
    /\bshort-form\b|\bshort\b\s*\(|≤\s*60|<=\s*60|\btiktok\b|\bshorts?\b\b(?!\s+scenes)/i.test(
      length,
    ) ||
    /\b(short|micro)\s*(form|clip|video)s?\b/i.test(length)
  ) {
    format = {
      id: "short_60",
      label: "Short-form (≤60s) built from 4–6 micro-scenes",
      targetSeconds: 60,
      sceneCountHint: 5,
      notes: "Still scene-by-scene — never one continuous dump.",
    };
  } else {
    format = {
      id: "mid_scene_assembled",
      label: "Mid-form (3–8m) from short scenes",
      targetSeconds: 300,
      sceneCountHint: 8,
      notes: "Scene-by-scene assembly required.",
    };
  }
  return {
    ...project,
    stage: "concept",
    format,
    updatedAt: new Date().toISOString(),
  };
}
