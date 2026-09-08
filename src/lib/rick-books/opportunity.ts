import type { BookConceptScore, BookProject } from "@/lib/rick-books/legacy-types";
import { runResearch } from "@/lib/rick-research/pipeline";
import { formatOpportunityCard } from "@/lib/rick-research/recommend";

function clamp(n: number): number {
  return Math.max(0, Math.min(10, Math.round(n * 10) / 10));
}

export async function runBookMarket(
  project: BookProject,
  opts?: { mode?: "fixture" | "live" | "mixed"; manualNotes?: string },
): Promise<BookProject> {
  if (project.discovery.length < 3) {
    throw new Error(
      "Discovery incomplete — answer at least 3 discovery questions before market research.",
    );
  }
  const audience =
    project.discovery.find((d) => d.questionId === "audience")?.answer ?? "";
  const promise =
    project.discovery.find((d) => d.questionId === "promise")?.answer ?? "";
  const question = [
    `Book niche viability: ${project.seedIdea}`,
    audience ? `Audience: ${audience}` : "",
    promise ? `Promise: ${promise}` : "",
  ]
    .filter(Boolean)
    .join(" — ");

  const run = await runResearch({
    question,
    lane: project.lane ?? "books",
    mode: opts?.mode ?? "fixture",
    manualNotes: opts?.manualNotes,
  });

  return {
    ...project,
    stage: "opportunity",
    marketSummary: formatOpportunityCard(run.card),
    longTermScore: run.card.longTermScore,
    updatedAt: new Date().toISOString(),
  };
}

export function scoreBookOpportunities(project: BookProject): BookProject {
  if (!project.marketSummary) {
    throw new Error("Run book_market before opportunity scoring.");
  }
  const base = project.longTermScore ?? 5;
  const diff =
    project.discovery.find((d) => d.questionId === "differentiator")?.answer ??
    "";
  const series =
    project.discovery.find((d) => d.questionId === "series")?.answer ?? "";
  const format =
    project.discovery.find((d) => d.questionId === "format")?.answer ?? "";

  const concepts: BookConceptScore[] = [
    {
      concept: `${project.seedIdea} (core)`,
      demand: clamp(base),
      competition: clamp(10 - base * 0.6),
      ipPotential: clamp(
        base +
          (/character|series|robot|creature/i.test(project.seedIdea) ? 1 : 0),
      ),
      seriesPotential: clamp(
        /series|engine|repeat/i.test(series) ? base + 1.5 : base - 1,
      ),
      merchPotential: clamp(base - 0.5),
      productionCost: clamp(/picture|illustrated/i.test(format) ? 7 : 4.5),
      overall: clamp(base),
      rationale:
        "Scored from Research Engine long-term card + discovery. Not invented RPM.",
      confidence: "medium",
    },
    {
      concept: diff
        ? `${project.seedIdea} + twist: ${diff.slice(0, 80)}`
        : `${project.seedIdea} (narrower audience wedge)`,
      demand: clamp(base - 0.5),
      competition: clamp(10 - base * 0.75),
      ipPotential: clamp(base + 1),
      seriesPotential: clamp(base + (/series/i.test(series) ? 1 : 0)),
      merchPotential: clamp(base),
      productionCost: clamp(/picture|illustrated/i.test(format) ? 6.5 : 4),
      overall: clamp(base + 0.4),
      rationale:
        "Differentiation usually beats generic demand. Prefer if twist is real.",
      confidence: diff ? "medium" : "low",
    },
    {
      concept: `Companion nonfiction / parent guide for: ${project.seedIdea}`,
      demand: clamp(base - 1),
      competition: clamp(5),
      ipPotential: clamp(base - 1),
      seriesPotential: clamp(4),
      merchPotential: clamp(3),
      productionCost: clamp(3.5),
      overall: clamp(base - 0.8),
      rationale: "Secondary lane — not a substitute for strong fiction IP.",
      confidence: "low",
    },
  ];
  concepts.sort((a, b) => b.overall - a.overall);

  return {
    ...project,
    stage: "challenge",
    concepts,
    updatedAt: new Date().toISOString(),
  };
}

export function formatConcepts(concepts: BookConceptScore[]): string {
  return concepts
    .map(
      (c, i) =>
        [
          `### Concept ${i + 1}: ${c.concept}`,
          `OVERALL: ${c.overall}/10 (${c.confidence})`,
          `Demand ${c.demand} · Competition ${c.competition} · IP ${c.ipPotential}`,
          `Series ${c.seriesPotential} · Merch ${c.merchPotential} · ProdCost ${c.productionCost}`,
          c.rationale,
        ].join("\n"),
    )
    .join("\n\n");
}
