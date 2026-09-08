import type {
  BookBlueprint,
  BookProject,
  ChapterOutlineItem,
  StoryBible,
} from "@/lib/rick-books/legacy-types";

export function challengeBookIdea(project: BookProject): BookProject {
  if (!project.concepts.length) {
    throw new Error("Run book_opportunity before challenge.");
  }
  const top = project.concepts[0];
  const notes = [
    `Top concept: ${top.concept} (${top.overall}/10).`,
    "Pressure tests:",
    "1. If we remove the cute premise, what remains that kids/parents return for?",
    "2. Can this run as a 12+ episode/chapter engine without repeating the same joke?",
    "3. Where does this lose to the top comps — and how do we refuse that fight?",
    "4. Merch/IP: is there a single silhouette a 5-year-old could draw from memory?",
    "5. STRAY guard: this challenge does not start Video/Etsy factories.",
    "",
    "Rick recommendation: proceed only if the differentiator is concrete enough for Story Bible rules.",
  ].join("\n");

  return {
    ...project,
    stage: "blueprint",
    challengeNotes: notes,
    updatedAt: new Date().toISOString(),
  };
}

export function buildBlueprint(project: BookProject): BookProject {
  if (!project.challengeNotes) {
    throw new Error("Run book_challenge before blueprint.");
  }
  const top = project.concepts[0];
  const audience =
    project.discovery.find((d) => d.questionId === "audience")?.answer ??
    "unspecified audience";
  const promise =
    project.discovery.find((d) => d.questionId === "promise")?.answer ??
    project.seedIdea;
  const format =
    project.discovery.find((d) => d.questionId === "format")?.answer ??
    "chapter book";
  const twist =
    project.discovery.find((d) => d.questionId === "differentiator")?.answer ??
    "constraint twist TBD";

  const chapterCount = /picture/i.test(format)
    ? 1
    : /early reader/i.test(format)
      ? 8
      : 12;

  const chapterOutline: ChapterOutlineItem[] = Array.from(
    { length: chapterCount },
    (_, i) => {
      const n = i + 1;
      if (chapterCount === 1) {
        return {
          number: 1,
          title: "Picture-book arc",
          purpose: "Single illustrated arc delivering the promise",
          beats: ["Setup", "Mistake", "Try", "Twist", "Soft landing"],
        };
      }
      return {
        number: n,
        title: n === 1 ? "Arrival / problem appears" : `Episode engine beat ${n}`,
        purpose:
          n === 1
            ? "Establish character, want, and series rule"
            : "Advance series engine while teaching one micro-lesson",
        beats: [
          "Cold open in character voice",
          "Want collides with rule/constraint",
          "Failed clever try",
          "Second try using the differentiator",
          "Tag that seeds next chapter",
        ],
      };
    },
  );

  const blueprint: BookBlueprint = {
    workingTitle: top.concept.slice(0, 80),
    premise: promise,
    audience,
    promise,
    tone: "Warm, clear, slightly wry — never preachy",
    chapterOutline,
    constraints: [
      twist,
      "Original patterns only — no copying living authors' prose or plots",
      "One job per chapter",
      "No bulk whole-book dump — draft chapter by chapter",
    ],
  };

  return {
    ...project,
    stage: "bible",
    blueprint,
    updatedAt: new Date().toISOString(),
  };
}

export function buildStoryBible(project: BookProject): BookProject {
  if (!project.blueprint) {
    throw new Error("Run book_blueprint before story bible.");
  }
  const bp = project.blueprint;
  const bible: StoryBible = {
    projectId: project.id,
    title: bp.workingTitle,
    logline: bp.premise,
    audience: bp.audience,
    themes: ["courage", "problem-solving", "kindness-without-syrup"],
    characters: [
      {
        name: "Protagonist",
        role: "lead",
        want: "Solve the repeating problem of the series engine",
        flaw: "Overconfidence / rushes the clever fix",
        voice: "Short sentences, concrete verbs, age-true curiosity",
      },
      {
        name: "Foil / friend",
        role: "support",
        want: "Keep the lead honest",
        flaw: "Too cautious",
        voice: "Questions + practical objections",
      },
    ],
    setting: "A small, readable world that supports repeat episodes",
    rules: bp.constraints,
    seriesHooks: [
      "Each chapter ends on a tangible next-problem seed",
      "Catchphrase or visual motif kids can anticipate",
    ],
    doNotCopy: [
      "Do not imitate distinctive prose of known children's authors",
      "Do not paste competitor plot structures beat-for-beat",
    ],
    updatedAt: new Date().toISOString(),
  };

  return {
    ...project,
    stage: "drafting",
    bible,
    updatedAt: new Date().toISOString(),
  };
}

export function formatBlueprint(bp: BookBlueprint): string {
  return [
    `TITLE: ${bp.workingTitle}`,
    `PREMISE: ${bp.premise}`,
    `AUDIENCE: ${bp.audience}`,
    `PROMISE: ${bp.promise}`,
    `TONE: ${bp.tone}`,
    "",
    "CONSTRAINTS:",
    ...bp.constraints.map((c) => `- ${c}`),
    "",
    "CHAPTERS:",
    ...bp.chapterOutline.map(
      (ch) =>
        `${ch.number}. ${ch.title} — ${ch.purpose}\n   beats: ${ch.beats.join(" · ")}`,
    ),
  ].join("\n");
}

export function formatStoryBible(bible: StoryBible): string {
  return [
    `# Story Bible — ${bible.title}`,
    "",
    `Logline: ${bible.logline}`,
    `Audience: ${bible.audience}`,
    `Themes: ${bible.themes.join(", ")}`,
    `Setting: ${bible.setting}`,
    "",
    "## Characters",
    ...bible.characters.map(
      (c) =>
        `- **${c.name}** (${c.role}) want=${c.want}; flaw=${c.flaw}; voice=${c.voice}`,
    ),
    "",
    "## Rules",
    ...bible.rules.map((r) => `- ${r}`),
    "",
    "## Series hooks",
    ...bible.seriesHooks.map((h) => `- ${h}`),
    "",
    "## Do not copy",
    ...bible.doNotCopy.map((d) => `- ${d}`),
  ].join("\n");
}

export function storyBibleToVaultNote(bible: StoryBible): string {
  const today = new Date().toISOString().slice(0, 10);
  return [
    "---",
    `title: Story Bible — ${bible.title}`,
    "authority: book-intelligence",
    `updated: ${today}`,
    `project_id: ${bible.projectId}`,
    "---",
    "",
    formatStoryBible(bible),
    "",
  ].join("\n");
}
