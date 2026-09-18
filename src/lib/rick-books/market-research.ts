/**
 * Book market research runs — Stage 1.
 */
import {
  adaptiveQuestions,
  compareBookConcepts,
  generateConcepts,
} from "./concept-engine";
import type {
  BookConcept,
  BookMarketRun,
  MarketRunType,
  MichaelBookPreferences,
} from "./contracts";
import { newBookId, nowIso } from "./ids";
import { bridgeScoutBookOpportunities } from "./opportunity-bridge";
import { saveConcepts, saveMarketRun } from "./persistence";
import { bridgeBookResearch } from "./research-bridge";
import { demandSignal, makeProvenance } from "./scoring";
import { bridgeBookTrends } from "./trend-bridge";
import { verifyConcept, verifyMarketRun } from "./verification";
import type { BookMarketOpportunity } from "./contracts";

export type BookMarketResearchInput = {
  intent: string;
  seedIdea?: string;
  runType?: MarketRunType;
  mode?: "fixture" | "live" | "mixed";
  count?: number;
  prefs?: MichaelBookPreferences;
  /** Test hooks */
  forceSpike?: boolean;
  highCompetitionDemo?: boolean;
  creativeOverCommercial?: boolean;
  thinPremise?: boolean;
  originalityRiskText?: string;
  competitionMissing?: boolean;
};

export function inferBookIntent(text: string): {
  kind:
    | "NO_IDEA"
    | "HAS_IDEA"
    | "YOU_PICK"
    | "COMPARE"
    | "REFINE"
    | "STATUS"
    | "GENERIC";
  seedIdea?: string;
  prefs: MichaelBookPreferences;
} {
  const t = text.trim();
  const prefs: MichaelBookPreferences = {};
  if (/you pick|pick for me|surprise me/i.test(t)) prefs.youPick = true;
  if (/fiction/i.test(t)) prefs.fictionOrNonfiction = "FICTION";
  if (/non[- ]?fiction/i.test(t)) prefs.fictionOrNonfiction = "NONFICTION";
  if (/thriller/i.test(t)) prefs.genrePreference = "thriller";
  if (/trilogy|series/i.test(t)) prefs.seriesOrStandalone = "SERIES";
  if (/80k|80,000|hundred thousand|100k/i.test(t)) prefs.desiredLength = "80k";

  if (/which (one|concept)|best chance|compare/i.test(t)) {
    return { kind: "COMPARE", prefs };
  }
  if (/make (it|concept)|darker|younger|trilogy/i.test(t)) {
    return { kind: "REFINE", prefs };
  }
  if (/status|where are we/i.test(t)) {
    return { kind: "STATUS", prefs };
  }
  if (prefs.youPick) return { kind: "YOU_PICK", prefs };

  const ideaMatch = t.match(
    /(?:idea about|write (?:a |an )?(?:book )?(?:about )?|thriller about|story about)\s+(.+)$/i,
  );
  if (ideaMatch || /professor who|I have an idea/i.test(t)) {
    return {
      kind: "HAS_IDEA",
      seedIdea: ideaMatch?.[1]?.trim() || t,
      prefs,
    };
  }
  if (
    /don't know what|no idea|what kind of book|find me a good|give me (five|5) book|underserved|that can sell/i.test(
      t,
    )
  ) {
    return { kind: "NO_IDEA", prefs };
  }
  return { kind: "GENERIC", seedIdea: t.length > 20 ? t : undefined, prefs };
}

export async function runBookMarketResearch(
  input: BookMarketResearchInput,
): Promise<{
  run: BookMarketRun;
  concepts: BookConcept[];
  comparison: string;
  questions: string[];
  conversational: string;
}> {
  const started = nowIso();
  const runId = newBookId("brun");
  const mode = input.mode ?? "fixture";
  const hasSeed = !!(input.seedIdea && input.seedIdea.trim());
  const runType: MarketRunType =
    input.runType ||
    (hasSeed ? "CONCEPT_VALIDATION" : "BROAD_DISCOVERY");

  const research = await bridgeBookResearch({
    question: hasSeed
      ? `Book concept positioning research: ${input.seedIdea}`
      : `Book market opportunities for: ${input.intent}`,
    mode,
  });
  const trends = await bridgeBookTrends({
    genreQuestion: input.prefs?.genrePreference || input.intent,
  });
  const scout = await bridgeScoutBookOpportunities();

  const trendShape = input.forceSpike
    ? "SHORT_TERM_SPIKE"
    : trends.trendShape;

  const concepts = await generateConcepts({
    intent: input.intent,
    seedIdea: input.seedIdea,
    count: input.count,
    prefs: input.prefs,
    runId,
    trendShape,
    forceSpike: input.forceSpike,
    highCompetitionDemo: input.highCompetitionDemo,
    creativeOverCommercial: input.creativeOverCommercial,
    thinPremise: input.thinPremise,
    originalityRiskText: input.originalityRiskText,
    competitionMissing: input.competitionMissing,
  });

  for (const c of concepts) {
    c.marketEvidence = [...c.marketEvidence, ...research.provenance];
    c.verification = verifyConcept(c);
    if (c.titleCollision === "NOT_CHECKED") {
      // Practical check stub — do not claim legal clearance
      c.titleCollision = "NOT_CHECKED";
    }
  }
  await saveConcepts(concepts);

  const opportunities: BookMarketOpportunity[] = [
    ...scout.opportunities,
    ...concepts.slice(0, 3).map((c) => ({
      id: newBookId("bopp"),
      createdAt: started,
      updatedAt: started,
      title: c.workingTitle,
      bookType: c.bookType,
      genre: c.genre,
      summary: c.oneSentenceHook,
      demand: c.demandSignals[0] || demandSignal({
        label: "concept",
        strength: "MODERATE",
      }),
      competition: c.competitionSignal,
      differentiationNote: c.freshAngle,
      status: "RESEARCHING" as const,
      evidence: c.provenance,
      confidence: c.confidence,
      unknowns: c.unknowns,
      assumptions: c.assumptions,
      source: c.source,
    })),
  ];

  const conflicts: string[] = [...research.conflicts];
  if (research.ok && trends.trendShape === "SHORT_TERM_SPIKE") {
    conflicts.push(
      "Research may suggest category interest while trend shape is SHORT_TERM_SPIKE — conflict preserved, not silently resolved",
    );
  }

  const insufficientEvidence = [
    ...research.insufficientEvidence,
    ...trends.insufficientEvidence,
    "NATIVE RETAILER SALES DATA unavailable",
  ];

  const freshness: BookMarketRun["freshness"] =
    mode === "fixture" ? "CURRENT" : "CURRENT";

  const run: BookMarketRun = {
    id: runId,
    createdAt: started,
    updatedAt: nowIso(),
    completedAt: nowIso(),
    runType,
    intent: input.intent,
    hasSeedIdea: hasSeed,
    seedIdea: input.seedIdea,
    mode,
    freshness,
    retrievedAt: started,
    opportunities,
    conceptIds: concepts.map((c) => c.id),
    researchRunIds: research.researchRunId ? [research.researchRunId] : [],
    trendNotes: trends.notes,
    scoutNotes: scout.notes,
    conflicts,
    insufficientEvidence,
    notes: [
      ...research.notes,
      ...scout.notes,
      "PUBLIC MARKET EVIDENCE ≠ NATIVE RETAILER SALES DATA",
      "Do not say this will be a bestseller",
      "MANUSCRIPT DRAFTING DISABLED",
    ],
    ok: true,
    verification: {
      id: newBookId("bver"),
      createdAt: started,
      updatedAt: started,
      ok: true,
      checks: [],
      originality: "CLEAR",
      fakeSalesDetected: false,
      manuscriptPathReached: false,
      publishPathReached: false,
      kdpActionAttempted: false,
      evidence: [makeProvenance("run", "DERIVED")],
      confidence: "MEDIUM",
      unknowns: [],
      assumptions: [],
      status: "PENDING",
    },
    source: research.dataKind,
    provenance: [
      ...research.provenance,
      ...trends.provenance,
      ...scout.provenance,
    ],
    confidence: research.ok ? "MEDIUM" : "LOW",
    unknowns: insufficientEvidence,
    assumptions: ["Stage 1 ends at concept selection"],
    status: "COMPLETED",
    safety: {
      manuscriptDrafting: "DISABLED",
      autonomousPublishing: "DISABLED",
      kdpRetailerActions: "DISABLED",
      autonomousSpending: "DISABLED",
      productionDeployment: "DISABLED",
    },
  };
  run.verification = verifyMarketRun(run, concepts);
  run.ok = run.verification.ok;
  await saveMarketRun(run);

  const questions = await adaptiveQuestions({
    intent: input.intent,
    seedIdea: input.seedIdea,
    prefs: input.prefs,
  });
  const comparison = compareBookConcepts(concepts);

  const conversational = [
    hasSeed
      ? "You already have an idea — I researched positioning rather than replacing it."
      : "You asked for sellable directions without a fixed idea — here are researched concept options.",
    "",
    `Market run ${run.id} (${runType}, mode=${mode}, freshness=${freshness})`,
    research.summary,
    "",
    comparison,
    "",
    questions.length
      ? ["Adaptive questions:", ...questions.map((q) => `- ${q}`)].join("\n")
      : "No further mandatory questionnaire — uncertainties addressed.",
    "",
    "Next: brainstorm / refine / select. Stage 1 will not draft chapters.",
    "MANUSCRIPT DRAFTING: DISABLED · KDP ACTIONS: DISABLED",
  ].join("\n");

  return { run, concepts, comparison, questions, conversational };
}
