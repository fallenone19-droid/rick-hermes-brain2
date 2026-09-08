import { newBookId } from "./ids";
import type {
  BookStructure,
  EndingPlan,
  ForeshadowPlan,
  PacingPlan,
  StructureKind,
  SubplotPlan,
  ThemePlan,
  TimelinePlan,
  TwistPlan,
} from "./stage2-contracts";

export function recommendStructure(genre: string): StructureKind {
  if (/mystery|thriller/i.test(genre)) return "mystery";
  if (/romance/i.test(genre)) return "romance-arc";
  return "3-act";
}

export function buildStructure(kind: StructureKind): BookStructure {
  const beats =
    kind === "mystery"
      ? [
          { name: "opening_state", description: "Ordinary competence + buried tension" },
          { name: "inciting_incident", description: "Anomaly discovered" },
          { name: "first_commitment", description: "Chooses to dig" },
          { name: "rising_complications", description: "Clues + pushback" },
          { name: "midpoint", description: "False victory / deeper truth" },
          { name: "major_reversal", description: "Ally fails or evidence destroyed" },
          { name: "lowest_point", description: "Credibility/safety collapses" },
          { name: "final_escalation", description: "Reconstruction of truth" },
          { name: "climax", description: "Confrontation / reveal" },
          { name: "resolution", description: "Costly clarity" },
        ]
      : [
          { name: "opening_state", description: "World and want" },
          { name: "inciting_incident", description: "Disruption" },
          { name: "first_commitment", description: "Irreversible choice" },
          { name: "rising_complications", description: "Pressure mounts" },
          { name: "midpoint", description: "Shift in understanding" },
          { name: "major_reversal", description: "Plan fails" },
          { name: "lowest_point", description: "Cost crystallizes" },
          { name: "final_escalation", description: "Last approach" },
          { name: "climax", description: "Decisive conflict" },
          { name: "resolution", description: "New equilibrium" },
        ];

  return {
    id: newBookId("bstr"),
    kind,
    rationale: `Recommended for genre/concept: ${kind}`,
    acts: [
      {
        id: newBookId("bact"),
        number: 1,
        name: "Setup",
        purpose: "Establish want, world, anomaly",
        startState: "Stable enough",
        endState: "Committed to investigation/change",
        keyBeats: beats.slice(0, 3).map((b) => b.name),
      },
      {
        id: newBookId("bact"),
        number: 2,
        name: "Confrontation",
        purpose: "Complications through lowest point",
        startState: "Committed",
        endState: "Broken plan",
        keyBeats: beats.slice(3, 7).map((b) => b.name),
      },
      {
        id: newBookId("bact"),
        number: 3,
        name: "Resolution",
        purpose: "Escalation, climax, aftertaste",
        startState: "Lowest point",
        endState: "Costly new truth",
        keyBeats: beats.slice(7).map((b) => b.name),
      },
    ],
    majorBeats: beats,
  };
}

export function buildTheme(primary: string): ThemePlan {
  return {
    id: newBookId("bthm"),
    primaryTheme: primary,
    secondaryThemes: ["loyalty vs integrity", "cost of silence"],
    questions: ["What is owed to the truth?", "Who gets protected by silence?"],
    contradictions: ["Protection rhetoric vs harm"],
    howPlotTests: "Each reveal forces a choice between safety and exposure",
    characterEmbodiments: ["Protagonist = costly honesty", "Opposition = justified burial"],
  };
}

export function buildTimeline(): TimelinePlan {
  return {
    id: newBookId("btim"),
    storyStart: "Week 0 — anomaly noticed",
    majorEvents: [
      { id: newBookId("bev"), label: "Inciting discovery", when: "Day 1", notes: "" },
      { id: newBookId("bev"), label: "Midpoint deepening", when: "Week 3", notes: "" },
      { id: newBookId("bev"), label: "Lowest point", when: "Week 5", notes: "" },
      { id: newBookId("bev"), label: "Climax", when: "Week 6", notes: "" },
    ],
    timeGaps: ["Optional weekend ellipsis after midpoint"],
    travelConstraints: ["Primarily single campus/city"],
    ageDateConstraints: [],
    climaxTiming: "Week 6",
    endingTiming: "Days after climax",
    inconsistencies: [],
  };
}

export function buildEnding(opts: {
  emotional?: boolean;
  series?: boolean;
}): EndingPlan {
  return {
    id: newBookId("bend"),
    climaxResult: "Partial exposure of the pattern",
    emotionalResolution: opts.emotional
      ? "Grief + relief; reader may cry"
      : "Hard-won clarity",
    themeResolution: "Truth has a bill; silence has a larger one",
    mainArcResolution: "Protagonist chooses costly honesty",
    subplotResolution: ["Ally trust repaired in part"],
    openThreads: opts.series ? ["Wider network still intact"] : [],
    seriesHooks: opts.series ? ["Larger beneficiary remains"] : [],
    readerAftertaste: "Uneasy satisfaction",
    unresolvedCritical: [],
  };
}

export function buildPacing(fast: boolean): PacingPlan {
  return {
    id: newBookId("bpac"),
    overallPace: fast ? "fast" : "moderate with spikes",
    slowZones: ["early competence baseline", "brief recovery after midpoint"],
    fastZones: ["post-inciting dig", "final escalation"],
    tensionCurve: "stair-step rises with two drops",
    revealCadence: "clue every 1–2 chapters after commitment",
    chapterLengthTendency: "2.5k–4k",
    breatherPlacement: "after major reversals only",
    climaxAcceleration: "short chapters, stacked reveals",
  };
}

export function buildSubplots(noRomance: boolean): SubplotPlan[] {
  const list: SubplotPlan[] = [
    {
      id: newBookId("bsub"),
      purpose: "Ally trust under institutional pressure",
      characters: ["Protagonist", "Ally"],
      start: "Early Act 1",
      development: "Shared risk, then fracture",
      interactionWithMain: "Ally provides access/evidence",
      resolution: "Partial repair at climax",
      fillerRisk: false,
    },
  ];
  if (!noRomance) {
    list.push({
      id: newBookId("bsub"),
      purpose: "Optional intimacy subplot (only if allowed)",
      characters: ["Protagonist", "Love interest"],
      start: "Act 1",
      development: "Attraction under stress",
      interactionWithMain: "Conflicting loyalties",
      resolution: "Choice at climax",
      fillerRisk: false,
    });
  }
  return list;
}

export function buildForeshadow(): ForeshadowPlan[] {
  return [
    {
      id: newBookId("bfore"),
      setup: "Odd access log early",
      intendedPayoff: "Identifies who scrubbed records",
      earliestChapter: 2,
      latestPayoffChapter: 18,
      subtlety: "medium",
      riskTooObvious: "low if buried in procedural detail",
    },
  ];
}

export function buildTwist(wantBig: boolean, fair: boolean): TwistPlan[] {
  if (!wantBig) return [];
  return [
    {
      id: newBookId("btw"),
      truth: "Beneficiary is someone the protagonist trusts administratively",
      readerAssumption: "Threat is external/criminal only",
      characterAssumption: "Admin incompetence explains gaps",
      clues: fair
        ? ["access logs", "odd budget line", "ally hesitation"]
        : [],
      misdirection: ["obvious external suspect"],
      revealPoint: "Late Act 2 / climax approach",
      fairnessOk: fair && true,
      fairnessNote: fair
        ? "Clues planted early"
        : "TWIST_FAIRNESS_FAIL — no supporting clues",
    },
  ];
}
