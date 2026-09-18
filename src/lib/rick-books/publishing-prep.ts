/**
 * Books Stage 6 — Publishing Prep assembly.
 * Creates manuscript + metadata packages. Never performs live retailer writes.
 */
import { createHash, randomUUID } from "node:crypto";
import { makeProvenance } from "./scoring";
import {
  PUBLISHING_SAFETY_FLAGS,
  type ChapterArtifact,
  type ManuscriptInput,
  type PublishingIssue,
  type PublishingPackage,
  type PublishingPrepRun,
} from "./stage6-contracts";
import {
  evaluatePublishingReadiness,
  assertNoLivePublishing,
} from "./publishing-gates";
import {
  savePublishingPackage,
  savePublishingRun,
  writeArtifact,
  getPublishingPackage,
} from "./publishing-persistence";

function now(): string {
  return new Date().toISOString();
}

function hash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function issue(
  code: string,
  severity: PublishingIssue["severity"],
  message: string,
  blocking = severity === "HIGH" || severity === "CRITICAL",
): PublishingIssue {
  return {
    id: `piss_${randomUUID().replace(/-/g, "").slice(0, 10)}`,
    code,
    severity,
    blocking,
    status: "OPEN",
    message,
  };
}

function sortedChapters(chapters: ChapterArtifact[]): ChapterArtifact[] {
  return [...chapters].sort((a, b) => a.number - b.number);
}

function validateChapterOrder(chapters: ChapterArtifact[]): PublishingIssue[] {
  const issues: PublishingIssue[] = [];
  if (!chapters.length) {
    issues.push(
      issue("INCOMPLETE_MANUSCRIPT", "CRITICAL", "No chapters present", true),
    );
    return issues;
  }
  const nums = chapters.map((c) => c.number);
  for (let i = 0; i < nums.length; i++) {
    if (nums[i] !== i + 1) {
      issues.push(
        issue(
          "BAD_CHAPTER_ORDER",
          "HIGH",
          `Expected chapter ${i + 1}, found ${nums[i]}`,
          true,
        ),
      );
      break;
    }
  }
  for (const c of chapters) {
    if (!c.title?.trim()) {
      issues.push(
        issue("CHAPTER_HEADING", "MEDIUM", `Chapter ${c.number} missing title`),
      );
    }
    if (!c.body?.trim() || c.body.trim().length < 40) {
      issues.push(
        issue(
          "INCOMPLETE_MANUSCRIPT",
          "CRITICAL",
          `Chapter ${c.number} body incomplete`,
          true,
        ),
      );
    }
  }
  return issues;
}

function buildToc(chapters: ChapterArtifact[]) {
  return chapters.map((c) => ({
    number: c.number,
    title: c.title,
    href: `chapter-${String(c.number).padStart(2, "0")}.xhtml`,
  }));
}

function validateToc(
  chapters: ChapterArtifact[],
  toc: ReturnType<typeof buildToc>,
): PublishingIssue[] {
  const issues: PublishingIssue[] = [];
  if (toc.length !== chapters.length) {
    issues.push(
      issue("INVALID_TOC", "HIGH", "TOC length does not match chapters", true),
    );
  }
  for (let i = 0; i < Math.min(toc.length, chapters.length); i++) {
    if (toc[i].title !== chapters[i].title || toc[i].number !== chapters[i].number) {
      issues.push(
        issue("INVALID_TOC", "HIGH", `TOC mismatch at chapter ${i + 1}`, true),
      );
      break;
    }
  }
  return issues;
}

function copyrightPage(input: ManuscriptInput): string {
  const year = new Date().getFullYear();
  const author = input.penName || input.authorName;
  return [
    `Copyright © ${year} ${author}`,
    "All rights reserved.",
    "This is a publishing-prep template — not a live retailer filing.",
    `Edition identifier: ${input.bookId}`,
  ].join("\n");
}

function buildMarkdownManuscript(
  input: ManuscriptInput,
  front: PublishingPackage["frontMatter"],
  back: PublishingPackage["backMatter"],
  chapters: ChapterArtifact[],
): string {
  const lines = [
    `# ${input.title}`,
    input.subtitle ? `## ${input.subtitle}` : "",
    `### by ${input.penName || input.authorName}`,
    "",
    "## Copyright",
    front.copyright,
    "",
    front.dedication ? `## Dedication\n${front.dedication}\n` : "",
    "## Table of Contents",
    ...front.toc.map((t) => `- Chapter ${t.number}: ${t.title}`),
    "",
    ...chapters.flatMap((c) => [
      `# Chapter ${c.number}: ${c.title}`,
      "",
      c.body,
      "",
    ]),
    "## About the Author",
    back.aboutAuthor,
    front.acknowledgments
      ? `\n## Acknowledgments\n${front.acknowledgments}\n`
      : "",
  ];
  return lines.filter((l) => l !== "").join("\n");
}

function buildEpubStructure(
  input: ManuscriptInput,
  chapters: ChapterArtifact[],
): string {
  return JSON.stringify(
    {
      format: "EPUB-READY-STRUCTURE",
      note: "Structure only — not uploaded to any retailer",
      packageOpf: {
        title: input.title,
        creator: input.penName || input.authorName,
        language: "en",
        identifier: input.bookId,
        spine: [
          "titlepage",
          "copyright",
          "toc",
          ...chapters.map((c) => `chapter-${c.number}`),
          "about-author",
        ],
      },
      liveUpload: "DISABLED",
    },
    null,
    2,
  );
}

function buildDocxStructure(
  input: ManuscriptInput,
  chapters: ChapterArtifact[],
): string {
  return JSON.stringify(
    {
      format: "DOCX-READY-STRUCTURE",
      note: "Structure only — not uploaded to any retailer",
      sections: [
        "title",
        "copyright",
        "toc",
        ...chapters.map((c) => `Chapter ${c.number}: ${c.title}`),
        "about-author",
      ],
      liveUpload: "DISABLED",
    },
    null,
    2,
  );
}

function buildPdfProofStub(input: ManuscriptInput): string {
  return [
    `%PDF-PROOF-STUB for ${input.title}`,
    "This is a proof placeholder generated by Stage 6 Publishing Prep.",
    "Not a live print submission. PRODUCTION DEPLOYMENT DISABLED.",
  ].join("\n");
}

/**
 * Assemble a PublishingPackage from manuscript input.
 * Idempotent on bookId + manuscript content hash when force=false.
 */
export async function assemblePublishingPackage(opts: {
  input: ManuscriptInput;
  force?: boolean;
  runId?: string;
}): Promise<{
  pkg: PublishingPackage;
  run: PublishingPrepRun;
  idempotentReplay: boolean;
}> {
  assertNoLivePublishing("assemble_only");

  const input = opts.input;
  const chapters = sortedChapters(input.chapters || []);
  const manuscriptHash = hash(
    JSON.stringify({
      title: input.title,
      subtitle: input.subtitle,
      author: input.authorName,
      chapters: chapters.map((c) => ({
        n: c.number,
        t: c.title,
        b: c.body,
      })),
    }),
  );

  if (!opts.force) {
    const existing = (await import("./publishing-persistence")).listPublishingPackages;
    const found = (await existing(input.bookId)).find(
      (p) => p.hashes.manuscriptHash === manuscriptHash,
    );
    if (found) {
      const run: PublishingPrepRun = {
        id: opts.runId || `prun_${randomUUID().replace(/-/g, "").slice(0, 12)}`,
        bookId: input.bookId,
        packageId: found.id,
        status:
          found.readiness === "NEEDS_REPAIR"
            ? "NEEDS_REPAIR"
            : found.readiness === "READY_FOR_RETAILER_UPLOAD" ||
                found.readiness === "READY_FOR_HUMAN_REVIEW"
              ? "PASS"
              : "BLOCKED",
        startedAt: now(),
        completedAt: now(),
        notes: ["Idempotent replay — identical manuscript hash"],
      };
      await savePublishingRun(run);
      return { pkg: found, run, idempotentReplay: true };
    }
  }

  const run: PublishingPrepRun = {
    id: opts.runId || `prun_${randomUUID().replace(/-/g, "").slice(0, 12)}`,
    bookId: input.bookId,
    packageId: null,
    status: "RUNNING",
    startedAt: now(),
    completedAt: null,
    notes: ["Publishing prep assembly started"],
  };
  await savePublishingRun(run);

  const issues: PublishingIssue[] = [];
  issues.push(...validateChapterOrder(chapters));

  if (!input.title?.trim()) {
    issues.push(issue("METADATA_INCOMPLETE", "CRITICAL", "Title missing", true));
  }
  if (!input.authorName?.trim()) {
    issues.push(
      issue("METADATA_INCOMPLETE", "CRITICAL", "Author name missing", true),
    );
  }

  const toc = buildToc(chapters);
  issues.push(...validateToc(chapters, toc));

  if (!input.dedication && !input.acknowledgments) {
    // optional — no issue
  }

  if (!input.title?.trim() || !input.authorName?.trim()) {
    issues.push(
      issue(
        "MISSING_FRONT_MATTER",
        "HIGH",
        "Front matter incomplete — title and author required for title/copyright pages",
        true,
      ),
    );
  }
  if (chapters.length === 0) {
    issues.push(
      issue("MISSING_FRONT_MATTER", "HIGH", "Front matter cannot be built without chapters", true),
    );
  }

  for (const msg of input.unresolvedContinuityIssues || []) {
    issues.push(
      issue("CONTINUITY_UNRESOLVED", "HIGH", msg, true),
    );
  }
  for (const msg of input.unresolvedHighStakesIssues || []) {
    issues.push(
      issue("HIGH_STAKES_UNRESOLVED", "CRITICAL", msg, true),
    );
  }

  const description = `${input.title}${
    input.subtitle ? `: ${input.subtitle}` : ""
  }. A ${input.genre} for ${input.audience || "general readers"}.`;
  const keywords = [
    input.genre.toLowerCase(),
    ...(input.audience ? [input.audience.toLowerCase()] : []),
    "fiction",
  ].slice(0, 7);
  const categories = [input.genre, "Fiction"].slice(0, 3);

  const metadataComplete =
    !!input.title &&
    !!input.authorName &&
    description.length > 20 &&
    keywords.length >= 2 &&
    categories.length >= 1;

  if (!metadataComplete) {
    issues.push(
      issue("METADATA_INCOMPLETE", "HIGH", "Metadata package incomplete", true),
    );
  }

  const frontMatter = {
    titlePage: `${input.title}${input.subtitle ? `\n${input.subtitle}` : ""}\nby ${input.penName || input.authorName}`,
    copyright: copyrightPage(input),
    dedication: input.dedication,
    acknowledgments: input.acknowledgments,
    toc,
  };
  const backMatter = {
    aboutAuthor: input.aboutAuthor || `${input.authorName} is the author of ${input.title}.`,
  };

  const markdown = buildMarkdownManuscript(
    input,
    frontMatter,
    backMatter,
    chapters,
  );
  const epub = buildEpubStructure(input, chapters);
  const docx = buildDocxStructure(input, chapters);
  const pdf = buildPdfProofStub(input);

  const mdPath = await writeArtifact(
    `${input.bookId}-manuscript.md`,
    markdown,
  );
  const epubPath = await writeArtifact(
    `${input.bookId}-epub-structure.json`,
    epub,
  );
  const docxPath = await writeArtifact(
    `${input.bookId}-docx-structure.json`,
    docx,
  );
  const pdfPath = await writeArtifact(`${input.bookId}-pdf-proof.txt`, pdf);

  const styleSweepDone = !(input.styleNotes || []).some((n) =>
    /unresolved|fail/i.test(n),
  );
  const typoSweepDone = !markdown.match(/\bteh\b|\btpyo\b/i);

  if (!typoSweepDone) {
    issues.push(
      issue("TYPO_SWEEP", "MEDIUM", "Possible typos remain (teh/tpyo)"),
    );
  }

  const verification = {
    manuscriptComplete:
      chapters.length > 0 &&
      chapters.every((c) => c.body.trim().length >= 40),
    frontMatterOk: !!frontMatter.copyright && !!frontMatter.titlePage,
    chapterOrderOk: !issues.some((i) => i.code === "BAD_CHAPTER_ORDER"),
    tocOk: !issues.some((i) => i.code === "INVALID_TOC"),
    continuityOk: !issues.some((i) => i.code === "CONTINUITY_UNRESOLVED"),
    highStakesOk: !issues.some((i) => i.code === "HIGH_STAKES_UNRESOLVED"),
    metadataComplete,
    hashesValid: true,
    styleSweepDone,
    typoSweepDone,
  };

  const { readiness } = evaluatePublishingReadiness({
    input,
    issues,
    verification,
    metadataComplete,
  });

  // Never allow retailer-upload readiness if any required verification failed
  let finalReadiness = readiness;
  if (
    finalReadiness === "READY_FOR_RETAILER_UPLOAD" &&
    (!verification.hashesValid ||
      issues.some(
        (i) =>
          i.status === "OPEN" &&
          (i.blocking || i.severity === "HIGH" || i.severity === "CRITICAL"),
      ))
  ) {
    finalReadiness = "NEEDS_REPAIR";
  }

  const metadataHash = hash(
    JSON.stringify({ description, keywords, categories, readiness: finalReadiness }),
  );
  const packageHash = hash(
    JSON.stringify({
      manuscriptHash,
      metadataHash,
      toc,
      readiness: finalReadiness,
    }),
  );

  const pkg: PublishingPackage = {
    id: `ppkg_${randomUUID().replace(/-/g, "").slice(0, 12)}`,
    bookId: input.bookId,
    manuscriptVersion: `ms_${manuscriptHash.slice(0, 12)}`,
    bookBibleVersion: input.bookBibleVersion || "UNKNOWN",
    editorialRunVersion: input.editorialRunVersion || "UNKNOWN",
    title: input.title,
    subtitle: input.subtitle,
    authorName: input.authorName,
    penName: input.penName,
    formatTargets: ["MARKDOWN", "EPUB", "DOCX", "PDF_PROOF"],
    manuscriptArtifacts: {
      markdownPath: mdPath,
      epubStructurePath: epubPath,
      docxStructurePath: docxPath,
      pdfProofPath: pdfPath,
      chapters,
    },
    frontMatter,
    backMatter,
    toc,
    metadata: {
      description,
      keywords,
      categories,
      audience: input.audience,
      ageRange: input.ageRange,
      language: "en",
      edition: "1.0.0-prep",
      keywordProvenance: "derived_from_genre_audience_fixture",
      categoryProvenance: "derived_from_genre_fixture",
    },
    description,
    keywords,
    categories,
    pricingRecommendation: {
      currency: "USD",
      ebookSuggested: 4.99,
      paperbackSuggested: 14.99,
      rationale: "Category-typical indie range — recommendation only, not executed",
      recommendationOnly: true,
      notAnOffer: true,
      notExecuted: true,
    },
    coverBrief: {
      title: input.title,
      subtitle: input.subtitle,
      genre: input.genre,
      mood: ["intriguing", "professional"],
      mustInclude: [input.title, input.penName || input.authorName],
      avoid: ["KDP live upload", "retailer logos"],
      seriesLook: undefined,
    },
    checklist: [
      { id: "manuscript", label: "Final manuscript assembled", done: verification.manuscriptComplete, required: true },
      { id: "front_matter", label: "Front matter complete", done: verification.frontMatterOk, required: true },
      { id: "toc", label: "TOC verified", done: verification.tocOk, required: true },
      { id: "metadata", label: "Metadata package complete", done: verification.metadataComplete, required: true },
      { id: "continuity", label: "Continuity sweep clean", done: verification.continuityOk, required: true },
      { id: "high_stakes", label: "High-stakes factual sweep clean", done: verification.highStakesOk, required: true },
      { id: "cover_brief", label: "Cover brief generated", done: true, required: true },
      { id: "pricing_rec", label: "Pricing marked recommendation-only", done: true, required: true },
      { id: "epub", label: "EPUB-ready structure", done: true, required: true },
      { id: "docx", label: "DOCX-ready structure", done: true, required: true },
      { id: "no_live_upload", label: "KDP/retailer writes DISABLED", done: true, required: true },
    ],
    verificationSummary: verification,
    unresolvedIssues: issues.filter((i) => i.status === "OPEN"),
    readiness: finalReadiness,
    provenance: [
      makeProvenance("publishing-prep", "DERIVED"),
      makeProvenance("stage6", "HEURISTIC"),
    ],
    hashes: {
      packageHash,
      manuscriptHash,
      metadataHash,
    },
    safety: { ...PUBLISHING_SAFETY_FLAGS },
    createdAt: now(),
    updatedAt: now(),
    status:
      finalReadiness === "NEEDS_REPAIR" || finalReadiness === "NOT_READY"
        ? "BLOCKED"
        : finalReadiness === "READY_FOR_RETAILER_UPLOAD"
          ? "READY"
          : "VERIFIED",
  };

  // Re-validate hashes after freeze
  pkg.verificationSummary.hashesValid =
    pkg.hashes.packageHash.length === 64 &&
    pkg.hashes.manuscriptHash.length === 64;

  await savePublishingPackage(pkg);
  run.packageId = pkg.id;
  run.completedAt = now();
  run.status =
    pkg.readiness === "NEEDS_REPAIR" || pkg.readiness === "NOT_READY"
      ? "NEEDS_REPAIR"
      : pkg.readiness === "READY_FOR_HUMAN_REVIEW" ||
          pkg.readiness === "READY_FOR_RETAILER_UPLOAD"
        ? "REVIEW_REQUIRED"
        : "BLOCKED";
  run.notes.push(`readiness=${pkg.readiness}`);
  await savePublishingRun(run);

  try {
    const { recordOutcome } = await import("@/lib/rick-feedback");
    await recordOutcome({
      projectId: pkg.bookId,
      qualitativeResult: "book_publishing_prep_assembled",
      source: "SYSTEM_RESULT",
      sourceRefs: [pkg.id],
      limitations: [
        "Stage 6 publishing prep only",
        "PUBLISHING PREP != PUBLISHING",
        "KDP/retailer writes DISABLED",
      ],
      idempotencyKey: `books-stage6:${pkg.hashes.manuscriptHash}:assembled`,
    });
  } catch {
    /* optional */
  }

  return { pkg, run, idempotentReplay: false };
}

/** Explicitly blocked live actions — always throw. */
export async function attemptLiveKdpUpload(_packageId: string): Promise<never> {
  void _packageId;
  assertNoLivePublishing("kdp_upload");
  throw new Error("unreachable");
}

export async function resumePublishingPrep(packageId: string): Promise<PublishingPackage> {
  const pkg = await getPublishingPackage(packageId);
  if (!pkg) throw new Error(`Publishing package not found: ${packageId}`);
  return pkg;
}
