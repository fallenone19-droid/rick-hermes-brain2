/**
 * Concept generation, comparison, refinement, selection — Stage 1 only.
 */
import { buildAudienceProfile } from "./audience";
import { makeComparable } from "./comparables";
import { assessCompetition } from "./competition";
import type {
  AssessmentBand,
  BookConcept,
  BookConceptDecision,
  BookType,
  LengthFeasibility,
  MichaelBookPreferences,
  SelectedBookConcept,
  SignalStrength,
} from "./contracts";
import { newBookId, nowIso } from "./ids";
import { buildPositioning } from "./positioning";
import {
  commercialAssessment,
  creativeAssessment,
  demandSignal,
  differentiation,
  makeProvenance,
  scoreConcept,
} from "./scoring";
import { assessOriginality, verifyConcept } from "./verification";
import {
  getConcept,
  listConcepts,
  listDecisions,
  saveConcept,
  saveDecision,
  setSelected,
  wasRejectedWithoutNewEvidence,
} from "./persistence";

function lengthForPremise(pitch: string, desired?: LengthFeasibility): {
  feasible: LengthFeasibility[];
  warning?: string;
} {
  const thin =
    pitch.length < 80 ||
    /one scene|vignette|short sketch|thin premise/i.test(pitch);
  if (thin) {
    return {
      feasible: ["short", "30k"],
      warning:
        desired === "80k" || desired === "100k+"
          ? "Concept may not support 80k+ without padding — recommend short/30k or deepen premise"
          : "Thin premise — short/30k more honest than 80k",
    };
  }
  return { feasible: ["50k", "80k"], warning: undefined };
}

function baseConcept(opts: {
  workingTitle: string;
  bookType: BookType;
  genre: string;
  subgenre?: string;
  hook: string;
  pitch: string;
  audience: string;
  promise: string;
  conflict: string;
  freshAngle: string;
  whyNow: string;
  demand: SignalStrength;
  saturated?: boolean;
  competitionMissing?: boolean;
  creativeBand: AssessmentBand;
  tradeoffNote?: string;
  fiction?: BookConcept["fiction"];
  nonfiction?: BookConcept["nonfiction"];
  childrens?: BookConcept["childrens"];
  trendShape?: BookConcept["trendShape"];
  highStakes?: boolean;
  sourceText?: string;
  prefs?: MichaelBookPreferences;
  runId?: string;
}): BookConcept {
  const now = nowIso();
  const comp = assessCompetition({
    saturated: opts.saturated,
    evidenceMissing: opts.competitionMissing,
    competingTitlesHint: opts.saturated ? 12 : 4,
  });
  const diff = differentiation({
    whyThisBook: opts.freshAngle,
    whyThisAudience: opts.audience,
    whyNow: opts.whyNow,
    whyThisAngle: opts.freshAngle,
    howDifferent: opts.freshAngle,
  });
  const score = scoreConcept({
    demand: opts.demand,
    competition: comp.level,
    differentiation: diff.strength,
    audienceClarity: "STRONG",
    creativeDepth: opts.creativeBand,
    evidenceQuality: "MEDIUM",
    tradeoffNote: opts.tradeoffNote,
  });
  const length = lengthForPremise(opts.pitch, opts.prefs?.desiredLength);
  const originality = assessOriginality(
    `${opts.hook} ${opts.pitch} ${opts.sourceText || ""}`,
  );
  const commercial = commercialAssessment({
    demand: opts.demand,
    competition: comp.level,
    differentiation: diff.strength,
    band: score.overall,
  });
  const creative = creativeAssessment({
    band: opts.creativeBand,
    hook: opts.creativeBand,
  });

  const concept: BookConcept = {
    id: newBookId("bcon"),
    createdAt: now,
    updatedAt: now,
    version: 1,
    status: "DRAFT_CONCEPT",
    workingTitle: opts.workingTitle,
    titleStatus: "WORKING_TITLE",
    titleCollision: "NOT_CHECKED",
    bookType: opts.bookType,
    genre: opts.genre,
    subgenre: opts.subgenre,
    oneSentenceHook: opts.hook,
    shortPitch: opts.pitch,
    targetAudience: opts.audience,
    corePromise: opts.promise,
    centralConflictOrProblem: opts.conflict,
    freshAngle: opts.freshAngle,
    whyNow: opts.whyNow,
    marketEvidence: [
      makeProvenance("concept-market", "HEURISTIC", "PUBLIC MARKET EVIDENCE"),
    ],
    competitionEvidence: comp.evidence,
    differentiation: diff,
    audience: buildAudienceProfile({
      primary: opts.audience,
      need: opts.conflict,
      whyChoose: opts.promise,
      payoff: opts.promise,
    }),
    positioning: buildPositioning({
      category: `${opts.genre}/${opts.subgenre || "general"}`,
      promise: opts.promise,
      againstComps: "Positioned via wedge, not clone",
      uniqueWedge: opts.freshAngle,
    }),
    comparables: [
      makeComparable({
        title: "Category peer (generic)",
        whyComparable: "Audience/tone peer — not a copy template",
        similarityType: "AUDIENCE_COMP",
        differences: opts.freshAngle,
        genreCategory: opts.genre,
      }),
    ],
    demandSignals: [
      demandSignal({
        label: `${opts.genre} demand signal`,
        strength: opts.demand,
      }),
    ],
    competitionSignal: comp,
    commercial,
    creative,
    score,
    seriesPotential: opts.fiction?.seriesOrStandalone === "SERIES"
      ? "STRONG"
      : "POSSIBLE",
    crossMediaPotential: "UNKNOWN — no adaptation evidence claimed",
    marketTiming:
      opts.trendShape === "SHORT_TERM_SPIKE"
        ? "TREND_DEPENDENT"
        : opts.trendShape === "EVERGREEN"
          ? "EVERGREEN"
          : "UNKNOWN",
    trendShape: opts.trendShape || "UNKNOWN",
    lengthFeasibility: length.feasible,
    lengthWarning: length.warning,
    productionComplexity: opts.highStakes ? "HIGH" : "MEDIUM",
    originality,
    primaryRisks: [
      ...(opts.highStakes ? ["HIGH_STAKES_RESEARCH_REQUIRED"] : []),
      ...(originality !== "CLEAR"
        ? ["Originality caution — differentiate further"]
        : []),
      ...(opts.trendShape === "SHORT_TERM_SPIKE"
        ? ["Dependent on fleeting hype"]
        : []),
    ],
    unknowns: [
      "Native retailer sales UNKNOWN",
      "Title trademark clearance NOT_CHECKED",
      ...(length.warning ? [length.warning] : []),
    ],
    assumptions: ["Stage 1 concept — not a blueprint or manuscript"],
    fiction: opts.fiction,
    nonfiction: opts.nonfiction
      ? {
          ...opts.nonfiction,
          highStakesResearchRequired: opts.highStakes,
        }
      : undefined,
    childrens: opts.childrens,
    michaelPreferencesApplied: opts.prefs
      ? Object.entries(opts.prefs)
          .filter(([, v]) => v != null && v !== false)
          .map(([k]) => k)
      : [],
    source: "HEURISTIC",
    provenance: [makeProvenance("concept-engine", "HEURISTIC")],
    confidence: "MEDIUM",
    runId: opts.runId,
  };
  concept.verification = verifyConcept(concept);
  if (concept.verification.ok) concept.status = "READY_FOR_REVIEW";
  else concept.status = "NEEDS_INPUT";
  return concept;
}

export async function generateConcepts(opts: {
  intent: string;
  seedIdea?: string;
  count?: number;
  prefs?: MichaelBookPreferences;
  runId?: string;
  trendShape?: BookConcept["trendShape"];
  forceSpike?: boolean;
  highCompetitionDemo?: boolean;
  creativeOverCommercial?: boolean;
  thinPremise?: boolean;
  originalityRiskText?: string;
  competitionMissing?: boolean;
}): Promise<BookConcept[]> {
  const n = Math.min(7, Math.max(3, opts.count ?? 5));
  const seed = (opts.seedIdea || "").trim();
  const wantsFiction =
    opts.prefs?.fictionOrNonfiction === "FICTION" ||
    /fiction|thriller|fantasy|romance|mystery|horror/i.test(opts.intent + seed);
  const wantsNonfiction =
    opts.prefs?.fictionOrNonfiction === "NONFICTION" ||
    /nonfiction|self-help|business|how-to|memoir/i.test(opts.intent + seed);

  const concepts: BookConcept[] = [];

  if (seed) {
    // Existing idea — validate/position; do not discard for higher-scoring categories
    concepts.push(
      baseConcept({
        workingTitle: seed.slice(0, 60) || "Untitled Seed",
        bookType: wantsNonfiction && !wantsFiction ? "NONFICTION" : "FICTION",
        genre: wantsFiction ? "thriller" : wantsNonfiction ? "self-help" : "thriller",
        subgenre: "other",
        hook: seed,
        pitch: `Positioned development of Michael's idea: ${seed}`,
        audience: opts.prefs?.genrePreference
          ? `${opts.prefs.genrePreference} readers`
          : "Readers drawn to this premise",
        promise: "Deliver on the stated premise with a clear wedge",
        conflict: seed,
        freshAngle: "Author-owned premise — market used for positioning, not replacement",
        whyNow: "Michael preference primary; market secondary",
        demand: "MODERATE",
        creativeBand: "STRONG",
        tradeoffNote:
          "Michael's idea retained even if another category scores higher commercially",
        fiction: wantsFiction
          ? {
              protagonistConcept: "From seed",
              goal: "Resolve the central discovery/conflict",
              stakes: "Personal + professional cost",
              opposition: "Antagonistic force + internal doubt",
              setting: "Contemporary",
              coreConflict: seed,
              seriesOrStandalone:
                opts.prefs?.seriesOrStandalone === "SERIES"
                  ? "SERIES"
                  : "STANDALONE",
            }
          : undefined,
        nonfiction: wantsNonfiction
          ? {
              readerProblem: seed,
              promisedTransformation: "Clarity on the stated problem",
              credibilityBurden: "Must match Michael's real expertise",
            }
          : undefined,
        prefs: opts.prefs,
        runId: opts.runId,
        trendShape: opts.trendShape,
        sourceText: opts.originalityRiskText,
      }),
    );
  }

  const catalog: Array<Parameters<typeof baseConcept>[0]> = [
    {
      workingTitle: "The Quiet Algorithm",
      bookType: "FICTION",
      genre: "thriller",
      subgenre: "tech thriller",
      hook: "A professor finds a pattern in student data that someone will kill to bury.",
      pitch:
        "Campus thriller with a research-integrity spine — readers who enjoy smart thrillers may like the academic pressure cooker, not a rewrite of any living author's plot.",
      audience: "Adult thriller readers who like campus / research settings",
      promise: "Moral discovery + escalating personal risk",
      conflict: "Truth vs institutional survival",
      freshAngle: "Academic integrity thriller with constrained POV",
      whyNow: "Ongoing public interest in data ethics (PUBLIC MARKET EVIDENCE heuristic)",
      demand: opts.highCompetitionDemo ? "STRONG" : "MODERATE",
      saturated: opts.highCompetitionDemo,
      creativeBand: "STRONG",
      fiction: {
        protagonistConcept: "Mid-career professor",
        goal: "Verify the anomaly",
        stakes: "Career, family safety",
        opposition: "Admin + unknown actor",
        setting: "Research university",
        coreConflict: "Publish vs protect",
        emotionalArc: "Certainty → doubt → costly clarity",
        centralMystery: "Who benefits from the buried pattern?",
        possibleEndingDirection: "Partial exposure, personal cost",
        seriesOrStandalone: "STANDALONE",
      },
    },
    {
      workingTitle: "Underserved Shelf: Practical Focus Without Hype",
      bookType: "NONFICTION",
      genre: "productivity",
      subgenre: "focus",
      hook: "A focus system for people tired of hustle aesthetics.",
      pitch:
        "Evergreen productivity pain + underserved anti-hype angle; high competition overall so differentiation must stay sharp.",
      audience: "Burned-out knowledge workers",
      promise: "Fewer systems, more finish rate",
      conflict: "Noise vs sustainable attention",
      freshAngle: "Anti-hustle, evidence-humble framing",
      whyNow: "Evergreen demand + reader fatigue with generic advice",
      demand: "STRONG",
      saturated: true,
      creativeBand: "PROMISING",
      tradeoffNote:
        "High demand + HIGH competition — not automatically STRONG overall",
      nonfiction: {
        readerProblem: "Can't finish meaningful work",
        promisedTransformation: "A boring system that sticks",
        whyExistingInsufficient: "Many titles overpromise / under-operationalize",
        credibilityBurden: "Must avoid fake productivity science",
        chapterDomainPossibilities: ["Audit", "Constraints", "Recovery", "Review"],
        riskAreas: ["Overclaiming science"],
      },
    },
    {
      workingTitle: "Ashgrove Protocol",
      bookType: "FICTION",
      genre: "mystery",
      subgenre: "small-town",
      hook: "A closed archive opens — and every family in town has a page missing.",
      pitch: "Mystery with communal secret engine; series-possible.",
      audience: "Mystery readers who like ensemble casts",
      promise: "Puzzle + emotional reckoning",
      conflict: "Past crimes vs present loyalty",
      freshAngle: "Archive-as-antagonist structure",
      whyNow: "Sustained mystery category interest (heuristic)",
      demand: "MODERATE",
      creativeBand: opts.creativeOverCommercial ? "VERY_STRONG" : "STRONG",
      tradeoffNote: opts.creativeOverCommercial
        ? "Creative assessment high; commercial evidence weaker — explicit tradeoff"
        : undefined,
      fiction: {
        protagonistConcept: "New archivist",
        goal: "Restore the record",
        stakes: "Town identity",
        opposition: "Families protecting myths",
        setting: "Ashgrove",
        coreConflict: "Truth vs belonging",
        seriesOrStandalone: "SERIES",
      },
    },
    {
      workingTitle: "Sleep Science for Shift Workers",
      bookType: "NONFICTION",
      genre: "health/wellness",
      subgenre: "sleep",
      hook: "Practical sleep recovery for nights and rotating shifts.",
      pitch: "Clear audience pain; HIGH_STAKES_RESEARCH_REQUIRED for health claims.",
      audience: "Nurses, warehouse, emergency workers",
      promise: "Safer sleep strategies without miracle claims",
      conflict: "Body clock vs schedule",
      freshAngle: "Shift-specific, non-general sleep book",
      whyNow: "Evergreen occupational need",
      demand: "MODERATE",
      creativeBand: "PROMISING",
      highStakes: true,
      nonfiction: {
        readerProblem: "Shift work wrecks sleep",
        promisedTransformation: "Workable recovery routines",
        credibilityBurden: "Medical-adjacent — cite carefully",
        evidenceBurden: "HIGH",
        riskAreas: ["Medical advice overreach"],
        highStakesResearchRequired: true,
      },
    },
    {
      workingTitle: "The Week the Meme Ruled",
      bookType: "NONFICTION",
      genre: "business",
      subgenre: "culture",
      hook: "What a one-week cultural spike teaches about attention markets.",
      pitch: "Explicitly TREND_DEPENDENT — confidence limited.",
      audience: "Marketers / curious generalists",
      promise: "Case study of spike vs durability",
      conflict: "Hype vs lasting value",
      freshAngle: "Teaches spike literacy rather than riding the spike",
      whyNow: "Short spike only",
      demand: "WEAK",
      creativeBand: "MIXED",
      trendShape: "SHORT_TERM_SPIKE",
      nonfiction: {
        readerProblem: "Mistaking spikes for markets",
        promisedTransformation: "Better trend judgment",
      },
    },
    {
      workingTitle: "Riverbend Ages 6–8",
      bookType: "FICTION",
      genre: "children",
      subgenre: "early chapter",
      hook: "A shy mapmaker learns the town by drawing other kids' shortcuts.",
      pitch: "Children's book is not 'easy' — illustration + age-band constraints.",
      audience: "Ages 6–8; parent/buyer adults",
      promise: "Belonging through noticing",
      conflict: "Fear of getting lost vs curiosity",
      freshAngle: "Cartography as social courage",
      whyNow: "Evergreen early-reader demand (heuristic)",
      demand: "MODERATE",
      creativeBand: "PROMISING",
      fiction: {
        protagonistConcept: "Shy child cartographer",
        goal: "Finish the neighborhood map",
        stakes: "Friendship",
        opposition: "Embarrassment + a rival",
        setting: "Riverbend",
        coreConflict: "Visibility vs safety",
        seriesOrStandalone: "SERIES",
      },
      childrens: {
        ageBand: "6–8",
        readingLevel: "early chapter",
        parentBuyerAudience: "Parents seeking gentle adventure",
        educationalEmotionalGoal: "Courage + observation",
        illustrationDependency: "HIGH",
        formatRequirements: ["age-appropriate length", "illustration plan"],
      },
    },
  ];

  if (opts.forceSpike) {
    catalog[0].trendShape = "SHORT_TERM_SPIKE";
    catalog[0].demand = "WEAK";
  }
  if (opts.thinPremise) {
    catalog[0].pitch = "Thin premise vignette.";
    catalog[0].hook = "A short sketch.";
  }
  if (opts.creativeOverCommercial) {
    catalog[2].demand = "WEAK";
    catalog[2].creativeBand = "VERY_STRONG";
    catalog[2].tradeoffNote =
      "Creative assessment high; commercial evidence weak — explicit tradeoff";
  }
  if (opts.competitionMissing) {
    catalog[0].competitionMissing = true;
  }
  if (opts.originalityRiskText) {
    catalog[0].sourceText = opts.originalityRiskText;
  }

  for (const c of catalog) {
    if (concepts.length >= n) break;
    if (wantsFiction && !wantsNonfiction && c.bookType === "NONFICTION") continue;
    if (wantsNonfiction && !wantsFiction && c.bookType === "FICTION") continue;
    concepts.push(
      baseConcept({
        ...c,
        prefs: opts.prefs,
        runId: opts.runId,
        trendShape: c.trendShape || opts.trendShape,
      }),
    );
  }

  // Dedup against rejected hooks
  const kept: BookConcept[] = [];
  for (const c of concepts) {
    const key = c.oneSentenceHook.slice(0, 40);
    if (await wasRejectedWithoutNewEvidence(key)) continue;
    kept.push(c);
  }
  return kept.slice(0, n);
}

export function compareBookConcepts(concepts: BookConcept[]): string {
  if (concepts.length < 2) return "Need at least two concepts to compare.";
  const ranked = [...concepts].sort((a, b) => {
    const order: Record<string, number> = {
      VERY_STRONG: 5,
      STRONG: 4,
      PROMISING: 3,
      MIXED: 2,
      WEAK: 1,
      INSUFFICIENT_EVIDENCE: 0,
    };
    return (order[b.score.overall] ?? 0) - (order[a.score.overall] ?? 0);
  });
  const bestCommercial = [...concepts].sort((a, b) => {
    const d = (x: BookConcept) =>
      x.score.demand === "STRONG" ? 2 : x.score.demand === "MODERATE" ? 1 : 0;
    return d(b) - d(a);
  })[0];
  const bestCreative = [...concepts].sort((a, b) => {
    const order: Record<string, number> = {
      VERY_STRONG: 5,
      STRONG: 4,
      PROMISING: 3,
      MIXED: 2,
      WEAK: 1,
      INSUFFICIENT_EVIDENCE: 0,
    };
    return (
      (order[b.creative.band] ?? 0) - (order[a.creative.band] ?? 0)
    );
  })[0];
  const lines = [
    "Concept comparison (dimensions visible — no fake precision):",
    "",
    ...ranked.map(
      (c, i) =>
        `${i + 1}. ${c.workingTitle} · overall=${c.score.overall} · demand=${c.score.demand} · competition=${c.score.competition} · diff=${c.score.differentiation} · creative=${c.creative.band}${c.score.tradeoffNote ? ` · tradeoff: ${c.score.tradeoffNote}` : ""}`,
    ),
    "",
    `Best commercial evidence: ${bestCommercial.workingTitle}`,
    `Most creatively distinctive: ${bestCreative.workingTitle}`,
    `Best balance (rank #1): ${ranked[0].workingTitle}`,
    "",
    "No bestseller guarantees. Native retailer sales = UNKNOWN.",
  ];
  return lines.join("\n");
}

export async function refineConcept(opts: {
  conceptId: string;
  feedback: string;
}): Promise<BookConcept> {
  const prior = await getConcept(opts.conceptId);
  if (!prior) throw new Error(`Concept not found: ${opts.conceptId}`);
  const now = nowIso();
  const darker = /darker/i.test(opts.feedback);
  const trilogy = /trilogy|three books|series/i.test(opts.feedback);
  const younger = /younger/i.test(opts.feedback);
  const next: BookConcept = {
    ...prior,
    id: prior.id,
    parentConceptId: prior.id,
    version: prior.version + 1,
    createdAt: prior.createdAt,
    updatedAt: now,
    status: "READY_FOR_REVIEW",
    shortPitch: darker
      ? `${prior.shortPitch} (darker tone per Michael)`
      : prior.shortPitch,
    oneSentenceHook: darker
      ? `${prior.oneSentenceHook} — darker stakes`
      : prior.oneSentenceHook,
    seriesPotential: trilogy ? "STRONG" : prior.seriesPotential,
    fiction: prior.fiction
      ? {
          ...prior.fiction,
          seriesOrStandalone: trilogy
            ? "SERIES"
            : prior.fiction.seriesOrStandalone,
          emotionalArc: darker
            ? `${prior.fiction.emotionalArc || ""} (darker)`.trim()
            : prior.fiction.emotionalArc,
        }
      : prior.fiction,
    targetAudience: younger
      ? `${prior.targetAudience} (younger skew)`
      : prior.targetAudience,
    michaelPreferencesApplied: [
      ...(prior.michaelPreferencesApplied || []),
      `refine:${opts.feedback.slice(0, 80)}`,
    ],
    assumptions: [
      ...prior.assumptions,
      `v${prior.version + 1} from Michael feedback`,
    ],
  };
  next.verification = verifyConcept(next);
  await saveConcept(next);
  await saveDecision({
    id: newBookId("bdec"),
    createdAt: now,
    updatedAt: now,
    conceptId: prior.id,
    version: next.version,
    decision: "MODIFIED",
    reason: "Michael refinement",
    userFeedback: opts.feedback,
    executed: false,
    evidence: [makeProvenance("refine", "DERIVED")],
    confidence: "HIGH",
    unknowns: [],
    assumptions: [],
    status: "RECORDED",
    source: "DERIVED",
  });
  return next;
}

export async function decideConcept(opts: {
  conceptId: string;
  decision: "SELECTED" | "REJECTED" | "DEFERRED" | "APPROVED_FOR_AUTHOR_INTERVIEW";
  reason?: string;
  userFeedback?: string;
}): Promise<{ ok: true; text: string; selected?: SelectedBookConcept }> {
  const concept = await getConcept(opts.conceptId);
  if (!concept) throw new Error(`Concept not found: ${opts.conceptId}`);
  const now = nowIso();
  const decision: BookConceptDecision = {
    id: newBookId("bdec"),
    createdAt: now,
    updatedAt: now,
    conceptId: concept.id,
    version: concept.version,
    decision: opts.decision,
    reason: opts.reason || opts.decision,
    userFeedback: opts.userFeedback,
    executed: false,
    evidence: [makeProvenance("decision", "DERIVED")],
    confidence: "HIGH",
    unknowns: [],
    assumptions: [],
    status: "RECORDED",
    source: "DERIVED",
  };
  await saveDecision(decision);

  if (opts.decision === "REJECTED") {
    concept.status = "REJECTED";
    concept.updatedAt = now;
    await saveConcept(concept);
    return {
      ok: true,
      text: `Concept ${concept.id} REJECTED — will not resurface without new evidence.\nNO MANUSCRIPT. NO PUBLISH.`,
    };
  }
  if (opts.decision === "DEFERRED") {
    concept.status = "DEFERRED";
    concept.updatedAt = now;
    await saveConcept(concept);
    return { ok: true, text: `Concept ${concept.id} DEFERRED.` };
  }

  concept.status =
    opts.decision === "APPROVED_FOR_AUTHOR_INTERVIEW"
      ? "READY_FOR_AUTHOR_INTERVIEW"
      : "SELECTED";
  concept.updatedAt = now;
  await saveConcept(concept);

  const selected: SelectedBookConcept = {
    conceptId: concept.id,
    selectedVersion: concept.version,
    marketSummary: concept.score.overall,
    audience: concept.targetAudience,
    positioning: concept.positioning?.uniqueWedge || concept.freshAngle,
    hook: concept.oneSentenceHook,
    genre: concept.genre,
    bookType: concept.bookType,
    risks: concept.primaryRisks,
    unknowns: concept.unknowns,
    michaelDecisions: [...(await listDecisions(concept.id)), decision],
    evidenceRefs: concept.provenance,
    targetLengthRange: concept.lengthFeasibility,
    seriesIntent: concept.seriesPotential,
    status: "READY_FOR_AUTHOR_INTERVIEW",
    createdAt: now,
    updatedAt: now,
    handoff: {
      nextStage: "AUTHOR_INTERVIEW_AND_BOOK_BLUEPRINT",
      manuscript: "DISABLED",
      bookBible: "NOT_YET",
      continuityEngine: "NOT_YET",
    },
  };
  await setSelected(selected);
  return {
    ok: true,
    selected,
    text: [
      `Concept selected → READY_FOR_AUTHOR_INTERVIEW`,
      `Title (WORKING): ${concept.workingTitle}`,
      `Overall band: ${concept.score.overall}`,
      `Risks: ${concept.primaryRisks.join("; ") || "none listed"}`,
      `Unknowns: ${concept.unknowns.join("; ")}`,
      "",
      "MANUSCRIPT DRAFTING: DISABLED",
      "Stage 2 (Author Interview & Blueprint) requires Michael + ChatGPT review.",
      "executed: false",
    ].join("\n"),
  };
}

export async function adaptiveQuestions(opts: {
  intent: string;
  seedIdea?: string;
  prefs?: MichaelBookPreferences;
}): Promise<string[]> {
  const qs: string[] = [];
  const text = `${opts.intent} ${opts.seedIdea || ""}`;
  const knowsType =
    opts.prefs?.fictionOrNonfiction ||
    /fiction|nonfiction|thriller|self-help/i.test(text);
  if (!knowsType) qs.push("Fiction or nonfiction — or should I propose both?");
  if (!opts.prefs?.genrePreference && !/thriller|romance|business/i.test(text))
    qs.push("Any genre you lean toward (or topics to avoid)?");
  if (!opts.prefs?.seriesOrStandalone)
    qs.push("One-off or something that could grow into a series?");
  if (!opts.seedIdea && !opts.prefs?.youPick)
    qs.push("Do you already have a seed idea, or should I research options?");
  if (opts.prefs?.youPick)
    qs.push(
      "I'll recommend one based on evidence — confirm you're OK choosing after you see risks/unknowns?",
    );
  return qs.slice(0, 3);
}

export async function listActiveConcepts() {
  return listConcepts({ excludeRejected: true });
}
