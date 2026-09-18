/**
 * Book Blueprint generator — Stage 2.
 * Planning artifact only. No chapter prose / manuscript.
 */
import {
  getInterview,
  getInterviewByConcept,
  listBlueprintVersions,
  saveBlueprint,
  saveBlueprintDecision,
} from "./blueprint-persistence";
import {
  defaultRelationships,
  planOpposition,
  planProtagonist,
} from "./character-planning";
import {
  buildFictionChapterPlan,
  chapterWordSums,
  lengthMathOk,
} from "./chapter-plan";
import { newBookId, nowIso } from "./ids";
import { requireSelectedConcept } from "./interview-state";
import { buildNonfictionFramework } from "./nonfiction-planning";
import { makeProvenance } from "./scoring";
import { buildResearchPlan } from "./research-plan";
import {
  buildBoundaries,
  buildStyleGuide,
  buildVoiceGuide,
} from "./style-plan";
import {
  buildEnding,
  buildForeshadow,
  buildPacing,
  buildStructure,
  buildSubplots,
  buildTheme,
  buildTimeline,
  buildTwist,
  recommendStructure,
} from "./structure";
import { buildSettings, buildWorldRules } from "./world-planning";
import type {
  AuthorInterview,
  BookBlueprint,
  CommercialAlignment,
} from "./stage2-contracts";
import { verifyBlueprint } from "./blueprint-verification";

function wordTargets(interview: AuthorInterview): {
  min: number;
  ideal: number;
  max: number;
  note: string;
} {
  const ranges = interview.selected.targetLengthRange || [];
  if (ranges.includes("80k") || ranges.includes("100k+")) {
    return {
      min: 75000,
      ideal: 80000,
      max: 85000,
      note: "75k–85k band from Stage 1 feasibility",
    };
  }
  if (ranges.includes("50k")) {
    return { min: 45000, ideal: 50000, max: 55000, note: "45k–55k band" };
  }
  if (ranges.includes("30k") || ranges.includes("short")) {
    return {
      min: 20000,
      ideal: 30000,
      max: 35000,
      note: "Short/30k band — do not pad to 80k",
    };
  }
  return {
    min: 70000,
    ideal: 80000,
    max: 90000,
    note: "Default adult novel band — refine if Stage 1 warned thin premise",
  };
}

function decisionsOf(interview: AuthorInterview) {
  const d = interview.decisions.map((x) => x.decision);
  return {
    noRomance: d.some((x) => /NO_ROMANCE/i.test(x)),
    darker: d.some((x) => /TONE_DARKER/i.test(x)),
    fast: d.some((x) => /PACING_FAST/i.test(x)),
    trilogy: d.some((x) => /SERIES_TRILOGY/i.test(x)),
    bigTwist: d.some((x) => /WANT_BIG_TWIST/i.test(x)),
    emotionalEnding: d.some((x) => /ENDING_EMOTIONAL/i.test(x)),
    youDecidePov: d.some((x) => /POV_YOU_DECIDE/i.test(x)),
    povFirst: d.some((x) => x === "POV_FIRST"),
    povThird: d.some((x) => x === "POV_THIRD_ONLY"),
    sympathetic: d.some((x) => /PROTAGONIST_MORE_SYMPATHETIC/i.test(x)),
  };
}

export async function generateBlueprint(opts: {
  interviewId?: string;
  conceptId?: string;
  /** test hooks */
  thinMiddle?: boolean;
  paddingChapter?: boolean;
  unfairTwist?: boolean;
  highStakesNonfiction?: boolean;
  creativeOverride?: boolean;
}): Promise<{ ok: boolean; text: string; blueprint?: BookBlueprint }> {
  const gate = await requireSelectedConcept(opts.conceptId);
  if (!gate.ok || !gate.selected) {
    return { ok: false, text: gate.blockedReason || "BLOCKED" };
  }

  const interview =
    (opts.interviewId ? await getInterview(opts.interviewId) : null) ||
    (await getInterviewByConcept(gate.selected.conceptId));
  if (!interview) {
    return {
      ok: false,
      text: "BLOCKED: Start author interview first (book_author_interview_start).",
    };
  }
  if (interview.conflicts.length) {
    return {
      ok: false,
      text: `NEEDS_INPUT: resolve conflicts before blueprint:\n${interview.conflicts.join("\n")}`,
    };
  }
  if (
    interview.status !== "SUFFICIENT_FOR_BLUEPRINT" &&
    interview.status !== "COMPLETE" &&
    interview.status !== "WAITING_FOR_MICHAEL"
  ) {
    // Allow generate if enough answers OR you-decide recommendations present
    if (interview.answers.length + interview.decisions.length < 1) {
      return {
        ok: false,
        text: `Interview status ${interview.status} — answer high-value questions or say "you decide".`,
      };
    }
  }

  const dec = decisionsOf(interview);
  if (dec.povFirst && dec.povThird) {
    return {
      ok: false,
      text: "NEEDS_INPUT: conflicting POV decisions (FIRST vs THIRD_ONLY).",
    };
  }

  const words = wordTargets(interview);
  const isFiction = !/NONFICTION/i.test(String(interview.selected.bookType));
  // "NONFICTION".includes("FICTION") — never use bare /FICTION/ test
  const now = nowIso();
  const id = newBookId("bblu");

  let commercialAlignment: CommercialAlignment = "ALIGNED";
  if (opts.creativeOverride || dec.noRomance) {
    commercialAlignment = "CREATIVE_OVERRIDE";
  }

  const pov = dec.povFirst
    ? "first-person"
    : dec.povThird
      ? "close third (single)"
      : dec.youDecidePov
        ? "RECOMMENDED: close third (intimate) — not Michael-confirmed"
        : "close third";

  const protagonist = planProtagonist({
    bookConceptId: interview.bookConceptId,
    workingName: "Protagonist",
    fromHook: interview.selected.hook,
    sympathetic: dec.sympathetic,
  });
  const opposition = planOpposition({
    bookConceptId: interview.bookConceptId,
  });

  const chapters = isFiction
    ? buildFictionChapterPlan({
        targetIdeal: words.ideal,
        thinMiddle: opts.thinMiddle,
        paddingChapter: opts.paddingChapter,
      })
    : [];
  const sums = chapterWordSums(
    chapters.length
      ? chapters
      : [
          {
            id: "x",
            chapterNumber: 1,
            pov: "author",
            timePlace: "",
            purpose: "nf",
            openingSituation: "",
            goal: "",
            conflict: "",
            turnChange: "",
            informationRevealed: [],
            characterMovement: "",
            subplotMovement: "",
            setupPayoff: [],
            endingHook: "",
            targetWordMin: words.min,
            targetWordMax: words.max,
            continuityNotes: [],
            functions: ["advance plot"],
            flags: ["OK"],
          },
        ],
  );

  const nf = !isFiction
    ? buildNonfictionFramework({
        highStakes:
          opts.highStakesNonfiction ||
          /health|finance|legal|medical/i.test(interview.selected.genre),
      })
    : null;

  const twists = buildTwist(
    dec.bigTwist || opts.unfairTwist === true,
    opts.unfairTwist ? false : true,
  );

  const blueprint: BookBlueprint = {
    id,
    bookConceptId: interview.bookConceptId,
    version: 1,
    createdAt: now,
    updatedAt: now,
    status: "DRAFT",
    workingTitle: `WORKING: ${interview.selected.hook.slice(0, 48)}`,
    bookType: interview.selected.bookType,
    genre: interview.selected.genre,
    targetAudience: interview.selected.audience,
    targetWordMin: words.min,
    targetWordIdeal: words.ideal,
    targetWordMax: words.max,
    tone: dec.darker ? "darker" : "tense",
    pov,
    tense: "past",
    premise: interview.selected.hook,
    hook: interview.selected.hook,
    centralDramaticQuestion: isFiction
      ? "Can the truth surface before the cost becomes irreversible?"
      : "Can the reader change behavior without hustle theater?",
    emotionalPromise: dec.emotionalEnding
      ? "Catharsis / tears at the end"
      : "Hard-won clarity",
    commercialAlignment,
    structure: buildStructure(recommendStructure(interview.selected.genre)),
    characters: isFiction ? [protagonist, opposition] : [],
    relationships: isFiction
      ? defaultRelationships(protagonist, opposition)
      : [],
    settings: buildSettings(),
    worldRules: buildWorldRules(false),
    theme: buildTheme(
      isFiction ? "Truth vs institutional survival" : "Sustainable practice over hype",
    ),
    timeline: buildTimeline(),
    subplots: isFiction ? buildSubplots(dec.noRomance) : [],
    foreshadow: isFiction ? buildForeshadow() : [],
    twists: isFiction ? twists : [],
    ending: buildEnding({
      emotional: dec.emotionalEnding,
      series: dec.trilogy || interview.selected.seriesIntent === "STRONG",
    }),
    pacing: buildPacing(dec.fast),
    chapters: isFiction ? chapters : [],
    nonfictionFramework: nf?.framework,
    nonfictionChapterPromises: nf?.promises,
    researchRequirements:
      nf?.research ||
      buildResearchPlan({
        highStakes: opts.highStakesNonfiction,
        nonfiction: !isFiction,
      }),
    style: buildStyleGuide({
      darker: dec.darker,
      fast: dec.fast,
      noRomance: dec.noRomance,
    }),
    voice: buildVoiceGuide(),
    contentBoundaries: buildBoundaries(dec.noRomance),
    mystery: isFiction
      ? {
          crimeOrQuestion: interview.selected.hook,
          truth: "Pattern is intentional and protected",
          suspects: ["External actor", "Internal admin"],
          motives: ["Power", "Fear of liability"],
          clues: ["access logs", "budget anomaly"],
          redHerrings: ["obvious outsider"],
          revealSequence: ["suspicion", "partial proof", "confrontation"],
          fairPlayOk: !opts.unfairTwist,
          investigationProgression: "procedural ladder",
        }
      : undefined,
    series:
      dec.trilogy || interview.selected.seriesIntent === "STRONG"
        ? {
            bookLevelArc: "One costly truth revealed",
            seriesLevelArc: "Larger network",
            resolvesNow: ["Immediate pattern"],
            remainsOpen: ["Wider beneficiaries"],
            recurringCast: ["Protagonist", "Ally"],
            storyEngine: "Investigation engine",
            futureHooks: ["Next layer of power"],
            book1FeelsComplete: !dec.trilogy || true,
          }
        : undefined,
    knowledgeState: isFiction
      ? [
          {
            who: "Protagonist",
            knows: ["Anomaly exists"],
            wronglyBelieves: ["Incompetence explains gaps"],
            learnedWhen: "Act 1",
          },
          {
            who: "Reader",
            knows: ["Something is wrong"],
            wronglyBelieves: [],
            learnedWhen: "Ongoing",
          },
        ]
      : [],
    continuityRisks: [
      "Knowledge-state leaks across POV",
      "Timeline travel without justification",
    ],
    interviewId: interview.id,
    michaelDecisions: interview.michaelDecisions,
    source: "DERIVED",
    provenance: [
      makeProvenance("blueprint", "DERIVED", "Stage 2 planning artifact"),
    ],
    unknowns: [
      ...interview.remainingUnknowns,
      "Title trademark NOT_CHECKED",
    ],
    assumptions: [
      "Blueprint is planning-only — no manuscript prose",
      dec.youDecidePov
        ? "POV marked RECOMMENDED until Michael confirms"
        : "POV from interview/decisions",
    ],
    lengthFeasibilityNote: words.note,
    lengthMathOk: lengthMathOk(sums, words.min, words.max),
    chapterWordSumMin: sums.min,
    chapterWordSumMax: sums.max,
    handoff: {
      nextStage: "BOOK_BIBLE_AND_LONG_FORM_CONTINUITY",
      manuscript: "DISABLED",
      chapterDrafting: "DISABLED",
      bookBible: "NOT_YET",
    },
  };

  // Series overwhelm check
  if (
    blueprint.series &&
    blueprint.series.remainsOpen.length > blueprint.series.resolvesNow.length + 1
  ) {
    blueprint.series.book1FeelsComplete = false;
    blueprint.unknowns.push(
      "Series hooks may overwhelm Book 1 resolution — review",
    );
  }

  blueprint.verification = verifyBlueprint(blueprint);
  if (blueprint.verification.ok) blueprint.status = "READY_FOR_REVIEW";
  else blueprint.status = "NEEDS_INPUT";

  await saveBlueprint(blueprint);

  return {
    ok: true,
    blueprint,
    text: formatBlueprintSummary(blueprint),
  };
}

export function formatBlueprintSummary(bp: BookBlueprint): string {
  return [
    `Blueprint ${bp.id} v${bp.version} · ${bp.status}`,
    `Title (WORKING): ${bp.workingTitle}`,
    `${bp.bookType}/${bp.genre} · ${bp.targetWordMin}–${bp.targetWordMax} words`,
    `POV: ${bp.pov} · Tone: ${bp.tone}`,
    `Structure: ${bp.structure.kind}`,
    `Commercial alignment: ${bp.commercialAlignment}`,
    `Chapters: ${bp.chapters.length} · word sum ${bp.chapterWordSumMin}–${bp.chapterWordSumMax} · mathOk=${bp.lengthMathOk}`,
    `Padding flags: ${bp.chapters.filter((c) => c.flags.includes("FLAG_AS_PADDING")).length}`,
    `Research reqs: ${bp.researchRequirements.map((r) => r.status).join(", ")}`,
    `Verification: ${bp.verification?.status || "n/a"}`,
    `Red-team issues: ${bp.verification?.redTeam.length || 0}`,
    "",
    "MANUSCRIPT DRAFTING: DISABLED",
    "CHAPTER DRAFTING: DISABLED",
    "Next after Michael approval: READY_FOR_BOOK_BIBLE (Stage 3 later)",
  ].join("\n");
}

export async function refineBlueprint(opts: {
  blueprintId: string;
  feedback: string;
}): Promise<{ ok: boolean; text: string; blueprint?: BookBlueprint }> {
  const versions = await listBlueprintVersions(opts.blueprintId);
  const prior = versions[versions.length - 1];
  if (!prior) return { ok: false, text: `Blueprint not found: ${opts.blueprintId}` };

  const next: BookBlueprint = {
    ...prior,
    parentBlueprintId: prior.id,
    version: prior.version + 1,
    updatedAt: nowIso(),
    status: "DRAFT",
    tone: /darker/i.test(opts.feedback) ? "darker" : prior.tone,
    assumptions: [
      ...prior.assumptions,
      `v${prior.version + 1} from feedback: ${opts.feedback.slice(0, 80)}`,
    ],
  };
  if (/trilogy|series/i.test(opts.feedback)) {
    next.series = next.series || {
      bookLevelArc: prior.centralDramaticQuestion,
      seriesLevelArc: "Expanded conflict",
      resolvesNow: ["Core question"],
      remainsOpen: ["Larger system"],
      recurringCast: prior.characters.map((c) => c.workingName),
      storyEngine: "Ongoing investigation",
      futureHooks: ["Next layer"],
      book1FeelsComplete: true,
    };
  }
  next.verification = verifyBlueprint(next);
  next.status = next.verification.ok ? "READY_FOR_REVIEW" : "NEEDS_INPUT";
  await saveBlueprint(next);
  await saveBlueprintDecision({
    id: newBookId("bbdec"),
    blueprintId: prior.id,
    version: next.version,
    decision: "REFINED",
    reason: opts.feedback,
    createdAt: nowIso(),
    executed: false,
    authority: "MICHAEL_CONFIRMED",
  });
  return {
    ok: true,
    blueprint: next,
    text: `Refined blueprint → v${next.version} (prior retained)\n${formatBlueprintSummary(next)}`,
  };
}

export async function approveBlueprint(opts: {
  blueprintId: string;
  reason?: string;
}): Promise<{ ok: boolean; text: string }> {
  const versions = await listBlueprintVersions(opts.blueprintId);
  const bp = versions[versions.length - 1];
  if (!bp) return { ok: false, text: "Blueprint not found" };
  if (!bp.verification?.ok) {
    return {
      ok: false,
      text: "Cannot approve — verification FAIL / NEEDS_REVISION. Refine first.",
    };
  }
  bp.status = "READY_FOR_BOOK_BIBLE";
  bp.updatedAt = nowIso();
  await saveBlueprint(bp);
  await saveBlueprintDecision({
    id: newBookId("bbdec"),
    blueprintId: bp.id,
    version: bp.version,
    decision: "APPROVED",
    reason: opts.reason || "Michael approval",
    createdAt: nowIso(),
    executed: false,
    authority: "MICHAEL_CONFIRMED",
  });
  return {
    ok: true,
    text: [
      `Blueprint ${bp.id} v${bp.version} → READY_FOR_BOOK_BIBLE`,
      "Stage 3 (Book Bible & Continuity) is NOT built yet.",
      "MANUSCRIPT DRAFTING: DISABLED",
      "CHAPTER DRAFTING: DISABLED",
      "executed: false",
    ].join("\n"),
  };
}
