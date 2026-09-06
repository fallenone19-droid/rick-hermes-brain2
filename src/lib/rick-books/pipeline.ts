import type { BookProject } from "@/lib/rick-books/types";
import {
  answerDiscovery,
  formatDiscoveryStatus,
  nextDiscoveryQuestion,
} from "@/lib/rick-books/discovery";
import {
  formatConcepts,
  runBookMarket,
  scoreBookOpportunities,
} from "@/lib/rick-books/opportunity";
import {
  buildBlueprint,
  buildStoryBible,
  challengeBookIdea,
  formatBlueprint,
  formatStoryBible,
  storyBibleToVaultNote,
} from "@/lib/rick-books/blueprint";
import {
  buildComplianceChecklist,
  buildPublishingPackage,
  chapterDraftToVaultNote,
  draftChapter,
  formatChapterDraft,
  formatCompliance,
  formatEditorial,
  formatPublishingPackage,
  runEditorial,
} from "@/lib/rick-books/chapter";
import {
  createBookProject,
  listBookProjects,
  requireBookProject,
  saveBookProject,
} from "@/lib/rick-books/store";

export type BookPipelineResult = {
  project: BookProject;
  text: string;
  vaultNote?: { relPath: string; content: string };
};

export async function bookDiscoverStart(opts: {
  seedIdea: string;
  lane?: string;
}): Promise<BookPipelineResult> {
  const project = await saveBookProject(
    createBookProject({ seedIdea: opts.seedIdea, lane: opts.lane }),
  );
  return { project, text: formatDiscoveryStatus(project) };
}

export async function bookDiscoverAnswer(opts: {
  projectId: string;
  questionId: string;
  answer: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(
    answerDiscovery(project, opts.questionId, opts.answer),
  );
  return { project, text: formatDiscoveryStatus(project) };
}

export async function bookMarket(opts: {
  projectId: string;
  mode?: "fixture" | "live" | "mixed";
  manualNotes?: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(
    await runBookMarket(project, {
      mode: opts.mode,
      manualNotes: opts.manualNotes,
    }),
  );
  return {
    project,
    text: [
      `Market complete · long-term ${project.longTermScore ?? "?"}/10`,
      "",
      project.marketSummary ?? "",
      "",
      "Next: `book_opportunity`",
    ].join("\n"),
  };
}

export async function bookOpportunity(opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(scoreBookOpportunities(project));
  return {
    project,
    text: [
      "Opportunity concepts (Book Intelligence — not a factory dump):",
      "",
      formatConcepts(project.concepts),
      "",
      "Next: `book_challenge`",
    ].join("\n"),
  };
}

export async function bookChallenge(opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(challengeBookIdea(project));
  return {
    project,
    text: `${project.challengeNotes}\n\nNext: \`book_blueprint\``,
  };
}

export async function bookBlueprint(opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(buildBlueprint(project));
  return {
    project,
    text: `${formatBlueprint(project.blueprint!)}\n\nNext: \`book_bible\``,
  };
}

export async function bookBible(opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(buildStoryBible(project));
  return {
    project,
    text: [
      formatStoryBible(project.bible!),
      "",
      "Next: `book_chapter_draft` (one chapter at a time).",
      "Vault note proposed under BOOKS/Story Bibles/ (approve to write).",
    ].join("\n"),
    vaultNote: {
      relPath: `BOOKS/Story Bibles/${project.id}.md`,
      content: storyBibleToVaultNote(project.bible!),
    },
  };
}

export async function bookChapterDraft(opts: {
  projectId: string;
  chapterNumber: number;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(draftChapter(project, opts.chapterNumber));
  const draft = project.chapters.find(
    (c) => c.chapterNumber === opts.chapterNumber,
  )!;
  return {
    project,
    text: [
      formatChapterDraft(draft),
      "",
      "STRAY guard: one chapter via Book Intelligence — not a whole-book factory dump.",
      "Next: `book_editorial` or draft another chapter.",
    ].join("\n"),
    vaultNote: {
      relPath: `BOOKS/Manuscripts/${project.id}-ch${opts.chapterNumber}.md`,
      content: chapterDraftToVaultNote(draft),
    },
  };
}

export async function bookEditorial(opts: {
  projectId: string;
  chapterNumber?: number;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(runEditorial(project, opts.chapterNumber));
  return {
    project,
    text: `${formatEditorial(project.editorial!)}\n\nNext: \`book_publish_package\` when ready.`,
  };
}

export async function bookPublishPackage(opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(buildPublishingPackage(project));
  return {
    project,
    text: `${formatPublishingPackage(project.publishing!)}\n\nNext: \`book_compliance\``,
  };
}

export async function bookCompliance(opts: {
  projectId: string;
}): Promise<BookPipelineResult> {
  let project = await requireBookProject(opts.projectId);
  project = await saveBookProject(buildComplianceChecklist(project));
  return {
    project,
    text: [
      formatCompliance(project.compliance!),
      "",
      "Publishing still requires Michael L3 approval. Video/Etsy remain STRAY.",
    ].join("\n"),
  };
}

export async function bookStatus(opts?: {
  projectId?: string;
}): Promise<string> {
  if (opts?.projectId) {
    const p = await requireBookProject(opts.projectId);
    const next = nextDiscoveryQuestion(p);
    return [
      `Project ${p.id}`,
      `Stage: ${p.stage}`,
      `Seed: ${p.seedIdea}`,
      `Discovery answers: ${p.discovery.length}`,
      `Concepts: ${p.concepts.length}`,
      `Chapters drafted: ${p.chapters.length}`,
      `Bible: ${p.bible ? "yes" : "no"}`,
      next ? `Next discovery Q: ${next.id}` : "Discovery complete",
    ].join("\n");
  }
  const all = await listBookProjects();
  if (!all.length) return "No Book Intelligence projects yet. Use book_discover.";
  return all
    .map((p) => `- ${p.id} [${p.stage}] ${p.seedIdea.slice(0, 60)}`)
    .join("\n");
}
