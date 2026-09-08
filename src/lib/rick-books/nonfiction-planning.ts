import { newBookId } from "./ids";
import type {
  ChapterPromise,
  NonfictionFramework,
  ResearchRequirement,
} from "./stage2-contracts";
import { buildResearchPlan } from "./research-plan";

export function buildNonfictionFramework(opts: {
  highStakes?: boolean;
}): {
  framework: NonfictionFramework;
  promises: ChapterPromise[];
  research: ResearchRequirement[];
} {
  const framework: NonfictionFramework = {
    id: newBookId("bnff"),
    name: "Audit → Constraint → Practice → Review",
    components: ["Audit", "Constraint", "Practice", "Review"],
    sequence: ["see reality", "limit inputs", "repeat small", "measure"],
    logic: "Operational over motivational",
    readerJourney: "From overwhelm to boring systems that stick",
    evidenceBurden: opts.highStakes ? "HIGH" : "MEDIUM",
    novelty: "Anti-hype framing — not invented science brand",
    risks: opts.highStakes
      ? ["HIGH_STAKES_RESEARCH_REQUIRED"]
      : ["Overclaiming"],
    inventedScience: false,
  };

  const promises: ChapterPromise[] = framework.components.map((c, i) => ({
    id: newBookId("bcp"),
    chapterNumber: i + 1,
    readerQuestion: `How do I ${c.toLowerCase()} without hustle theater?`,
    chapterPromise: `A usable ${c.toLowerCase()} step`,
    coreIdea: c,
    support: ["one example", "one anti-pattern"],
    example: "Shift-work / knowledge-work vignette",
    action: `Try ${c} for 7 days`,
    transition: "Next component",
    targetLength: "3k–5k",
    researchRequirements: opts.highStakes ? ["evidence for claims"] : [],
  }));

  const research = buildResearchPlan({
    highStakes: opts.highStakes,
    nonfiction: true,
  });

  return { framework, promises, research };
}
