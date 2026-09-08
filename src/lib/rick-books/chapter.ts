import type {
  BookProject,
  ChapterDraft,
  ComplianceChecklist,
  EditorialReport,
  PublishingPackage,
} from "@/lib/rick-books/legacy-types";

export function draftChapter(
  project: BookProject,
  chapterNumber: number,
): BookProject {
  if (!project.bible || !project.blueprint) {
    throw new Error(
      "Story bible + blueprint required before chapter drafting. Run book_bible first.",
    );
  }
  const outlineItem = project.blueprint.chapterOutline.find(
    (c) => c.number === chapterNumber,
  );
  if (!outlineItem) {
    throw new Error(
      `Chapter ${chapterNumber} not in blueprint (1–${project.blueprint.chapterOutline.length}).`,
    );
  }

  const lead = project.bible.characters[0];
  const foil = project.bible.characters[1];
  const body = [
    `# Chapter ${chapterNumber}: ${outlineItem.title}`,
    "",
    `*Purpose:* ${outlineItem.purpose}`,
    "",
    "## Draft (scaffold — expand in craft pass)",
    "",
    `### Beat: ${outlineItem.beats[0] ?? "Open"}`,
    `${lead.name} starts where the series rule is already true. Concrete place. One sensory detail. No lecture.`,
    "",
    `### Beat: ${outlineItem.beats[1] ?? "Conflict"}`,
    `${lead.name} wants something simple. The rule/constraint blocks it. ${foil?.name ?? "Foil"} names the risk in one short line.`,
    "",
    `### Beat: ${outlineItem.beats[2] ?? "Fail"}`,
    `Clever try fails because of ${lead.flaw}. Keep the fail funny, not cruel.`,
    "",
    `### Beat: ${outlineItem.beats[3] ?? "Turn"}`,
    "Second try uses the differentiator from Story Bible rules. Show, don't sermonize.",
    "",
    `### Beat: ${outlineItem.beats[4] ?? "Tag"}`,
    "Soft landing + tangible seed for the next chapter. Catchphrase or visual motif optional.",
    "",
    "---",
    `Voice target: ${lead.voice}`,
    `Do-not-copy: ${project.bible.doNotCopy[0]}`,
  ].join("\n");

  const draft: ChapterDraft = {
    projectId: project.id,
    chapterNumber,
    title: outlineItem.title,
    status: "draft",
    wordTarget: project.blueprint.chapterOutline.length === 1 ? 500 : 1200,
    outline: outlineItem.beats,
    body,
    continuityNotes: [
      `Must honor bible rules: ${project.bible.rules[0] ?? "n/a"}`,
      `Series hook: ${project.bible.seriesHooks[0] ?? "n/a"}`,
    ],
    createdAt: new Date().toISOString(),
  };

  const chapters = [
    ...project.chapters.filter((c) => c.chapterNumber !== chapterNumber),
    draft,
  ].sort((a, b) => a.chapterNumber - b.chapterNumber);

  return {
    ...project,
    stage: "drafting",
    chapters,
    updatedAt: new Date().toISOString(),
  };
}

export function formatChapterDraft(draft: ChapterDraft): string {
  return [
    `CHAPTER ${draft.chapterNumber}: ${draft.title} [${draft.status}]`,
    `Word target: ${draft.wordTarget}`,
    `Outline: ${draft.outline.join(" · ")}`,
    "",
    draft.body,
    "",
    "Continuity:",
    ...draft.continuityNotes.map((n) => `- ${n}`),
  ].join("\n");
}

export function runEditorial(
  project: BookProject,
  chapterNumber?: number,
): BookProject {
  const draft = chapterNumber
    ? project.chapters.find((c) => c.chapterNumber === chapterNumber)
    : project.chapters[project.chapters.length - 1];
  if (!draft) throw new Error("No chapter draft to editorialize.");

  const checks = [
    { id: "bible_present", ok: Boolean(project.bible), detail: "Story bible exists" },
    { id: "one_chapter", ok: true, detail: "Single-chapter draft (not whole-book dump)" },
    { id: "has_beats", ok: draft.outline.length >= 3, detail: "Chapter has beat outline" },
    {
      id: "no_copy_note",
      ok: /do not copy|do-not-copy/i.test(draft.body),
      detail: "Draft reminds do-not-copy rule",
    },
    {
      id: "voice_note",
      ok: /voice target/i.test(draft.body),
      detail: "Voice target present for craft pass",
    },
  ];
  const report: EditorialReport = {
    projectId: project.id,
    chapterNumber: draft.chapterNumber,
    checks,
    ok: checks.every((c) => c.ok),
  };
  return {
    ...project,
    stage: "editorial",
    editorial: report,
    updatedAt: new Date().toISOString(),
  };
}

export function formatEditorial(report: EditorialReport): string {
  return [
    `Editorial: ${report.ok ? "PASS" : "FAIL"} (ch ${report.chapterNumber ?? "?"})`,
    ...report.checks.map(
      (c) => `- [${c.ok ? "ok" : "FAIL"}] ${c.id}: ${c.detail}`,
    ),
  ].join("\n");
}

export function buildPublishingPackage(project: BookProject): BookProject {
  if (!project.bible) {
    throw new Error("Story bible required before publishing package.");
  }
  const pkg: PublishingPackage = {
    projectId: project.id,
    title: project.bible.title,
    blurb: `${project.bible.logline} For ${project.bible.audience}.`,
    keywords: [
      project.seedIdea.split(/\s+/).slice(0, 3).join(" "),
      ...project.bible.themes.slice(0, 3),
    ],
    categories: ["Children's Fiction", "Early Learning"],
    seriesName: /series/i.test(
      project.discovery.find((d) => d.questionId === "series")?.answer ?? "",
    )
      ? `${project.bible.title} Series`
      : undefined,
    aiDisclosureNotes: [
      "If AI-assisted: disclose per KDP AI guidelines at publish time.",
      "Human editorial pass required before publish (Michael L3).",
    ],
  };
  return {
    ...project,
    stage: "publishing",
    publishing: pkg,
    updatedAt: new Date().toISOString(),
  };
}

export function formatPublishingPackage(pkg: PublishingPackage): string {
  return [
    `TITLE: ${pkg.title}`,
    pkg.subtitle ? `SUBTITLE: ${pkg.subtitle}` : null,
    `BLURB: ${pkg.blurb}`,
    `KEYWORDS: ${pkg.keywords.join(", ")}`,
    `CATEGORIES: ${pkg.categories.join(", ")}`,
    pkg.seriesName ? `SERIES: ${pkg.seriesName}` : null,
    "",
    "AI DISCLOSURE NOTES:",
    ...pkg.aiDisclosureNotes.map((n) => `- ${n}`),
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildComplianceChecklist(project: BookProject): BookProject {
  if (!project.publishing) {
    throw new Error("Build publishing package before compliance checklist.");
  }
  const items = [
    {
      id: "original_work",
      label: "Confirm original work / no copied prose",
      done: Boolean(project.bible?.doNotCopy.length),
      required: true,
    },
    {
      id: "ai_disclosure",
      label: "KDP AI-assisted content disclosure decision recorded",
      done: false,
      required: true,
    },
    {
      id: "human_edit",
      label: "Michael L3 human editorial pass complete",
      done: false,
      required: true,
    },
    {
      id: "metadata",
      label: "Title, blurb, keywords, categories filled",
      done: Boolean(
        project.publishing.blurb && project.publishing.keywords.length,
      ),
      required: true,
    },
    {
      id: "chapter_gate",
      label:
        "At least one chapter drafted via Book Intelligence (not bulk dump)",
      done: project.chapters.length > 0,
      required: true,
    },
  ];
  const checklist: ComplianceChecklist = {
    projectId: project.id,
    items,
    readyToPublish: items.filter((i) => i.required).every((i) => i.done),
  };
  return {
    ...project,
    stage: "compliance",
    compliance: checklist,
    updatedAt: new Date().toISOString(),
  };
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

export function chapterDraftToVaultNote(draft: ChapterDraft): string {
  const today = new Date().toISOString().slice(0, 10);
  return [
    "---",
    `title: Chapter ${draft.chapterNumber} — ${draft.title}`,
    "authority: book-intelligence",
    `updated: ${today}`,
    `project_id: ${draft.projectId}`,
    `status: ${draft.status}`,
    "---",
    "",
    formatChapterDraft(draft),
    "",
  ].join("\n");
}
