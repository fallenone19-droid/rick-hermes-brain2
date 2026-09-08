import { newBookId } from "./ids";
import type { ChapterPlan } from "./stage2-contracts";

export function buildFictionChapterPlan(opts: {
  targetIdeal: number;
  thinMiddle?: boolean;
  paddingChapter?: boolean;
}): ChapterPlan[] {
  const count = 20;
  const per = Math.round(opts.targetIdeal / count);
  const chapters: ChapterPlan[] = [];
  for (let n = 1; n <= count; n++) {
    const isMid = n >= 9 && n <= 12;
    const purpose =
      n === 1
        ? "Establish competence and buried tension"
        : n === 3
          ? "Inciting discovery"
          : n === 10
            ? "Midpoint deepening"
            : n === 16
              ? "Lowest point"
              : n === 19
                ? "Climax confrontation"
                : n === 20
                  ? "Resolution / aftertaste"
                  : isMid && opts.thinMiddle
                    ? "Atmosphere only"
                    : "Advance investigation and pressure";

    const functions =
      isMid && opts.thinMiddle
        ? []
        : opts.paddingChapter && n === 8
          ? []
          : ["advance plot", "increase stakes", n % 3 === 0 ? "reveal information" : "change character"].filter(
              Boolean,
            ) as string[];

    const flags: ChapterPlan["flags"] = [];
    if (functions.length === 0) flags.push("FLAG_AS_PADDING");
    else flags.push("OK");
    if (isMid && opts.thinMiddle) flags.push("THIN_MIDDLE");

    chapters.push({
      id: newBookId("bchp"),
      chapterNumber: n,
      workingTitle: `Chapter ${n}`,
      pov: "Protagonist",
      timePlace: `Campus / Week ${Math.ceil(n / 3)}`,
      purpose,
      openingSituation: `Continuation from prior beat`,
      goal: `Push the question one step`,
      conflict: `Opposition or doubt`,
      turnChange: functions.length ? `New information or cost` : `None`,
      informationRevealed: functions.includes("reveal information")
        ? ["one procedural clue"]
        : [],
      characterMovement: functions.includes("change character")
        ? "Pressure shifts belief"
        : "Minimal",
      subplotMovement: n % 4 === 0 ? "Ally trust tick" : "none",
      setupPayoff: n === 2 ? ["access log setup"] : n === 18 ? ["access log payoff"] : [],
      endingHook: n < 20 ? "Question unanswered" : "Settled cost",
      targetWordMin: per - 400,
      targetWordMax: per + 400,
      continuityNotes: [],
      functions,
      flags,
    });
  }
  return chapters;
}

export function chapterWordSums(chapters: ChapterPlan[]): {
  min: number;
  max: number;
} {
  return {
    min: chapters.reduce((s, c) => s + c.targetWordMin, 0),
    max: chapters.reduce((s, c) => s + c.targetWordMax, 0),
  };
}

export function lengthMathOk(
  sums: { min: number; max: number },
  targetMin: number,
  targetMax: number,
): boolean {
  // ranges should overlap book target window
  return sums.max >= targetMin * 0.85 && sums.min <= targetMax * 1.15;
}
