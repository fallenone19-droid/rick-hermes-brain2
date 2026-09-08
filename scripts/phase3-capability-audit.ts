/**
 * Phase 3 Book Intelligence capability audit — LOCKED-PLAN 10-step workflow.
 * Run: npx tsx scripts/phase3-capability-audit.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray } from "../src/lib/rick-core/intent";
import {
  executeRickTool,
  RICK_CORE_TOOLS,
} from "../src/lib/rick-core/tools";
import { DISCOVERY_QUESTIONS } from "../src/lib/rick-books/discovery";
import {
  bookDiscoverStart,
  bookDiscoverAnswer,
  bookMarket,
  bookOpportunity,
  bookChallenge,
  bookBlueprint,
  bookBible,
  bookChapterDraft,
  bookEditorial,
  bookPublishPackage,
  bookCompliance,
  bookStatus,
} from "../src/lib/rick-books/pipeline";
import {
  proposeVaultWrite,
  applyVaultWrite,
} from "../src/lib/rick-core/obsidian";
import { listSkills } from "../src/lib/skills";

type Row = { item: string; status: "PASS" | "PARTIAL" | "GAP"; evidence: string };
const rows: Row[] = [];

function pass(item: string, evidence: string) {
  rows.push({ item, status: "PASS", evidence });
  console.log(`PASS  ${item} — ${evidence}`);
}
function partial(item: string, evidence: string) {
  rows.push({ item, status: "PARTIAL", evidence });
  console.log(`PART  ${item} — ${evidence}`);
}
function gap(item: string, evidence: string) {
  rows.push({ item, status: "GAP", evidence });
  console.log(`GAP   ${item} — ${evidence}`);
}

const MODULES = [
  "discovery.ts",
  "opportunity.ts",
  "blueprint.ts",
  "chapter.ts",
  "pipeline.ts",
  "store.ts",
  "types.ts",
  "index.ts",
] as const;

const TOOLS = [
  "book_discover",
  "book_market",
  "book_opportunity",
  "book_challenge",
  "book_blueprint",
  "book_bible",
  "book_chapter_draft",
  "book_editorial",
  "book_publish_package",
  "book_compliance",
  "book_status",
] as const;

async function main() {
  console.log("=== Phase 3 capability audit ===\n");

  const modRoot = path.join(process.cwd(), "src/lib/rick-books");
  const missing: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("book modules on disk", MODULES.join(", "));
  else gap("book modules on disk", missing.join(", "));

  if (isFactoryStray("start the book factory")) pass("STRAY: book factory", "blocked");
  else gap("STRAY: book factory", "not blocked");
  if (isFactoryStray("generate a whole book now")) pass("STRAY: whole-book dump", "blocked");
  else gap("STRAY: whole-book dump", "not blocked");
  if (!isFactoryStray("draft chapter 1 with book intelligence")) {
    pass("single-chapter ask not STRAY", "allowed");
  } else gap("single-chapter ask not STRAY", "incorrectly blocked");

  let r = await bookDiscoverStart({
    seedIdea: "p3-audit preschool robot bedtime",
    lane: "books",
  });
  const id = r.project.id;
  if (r.project.stage === "discovery" && DISCOVERY_QUESTIONS.length >= 3) {
    pass("1. Discovery start", `questions=${DISCOVERY_QUESTIONS.length}`);
  } else gap("1. Discovery start", r.project.stage);

  const answers: Record<string, string> = {
    audience: "ages 3-6 bedtime",
    promise: "gentle robot life skills",
    format: "early reader series",
    series: "one soft problem per chapter",
    differentiator: "whisper solutions",
    outcome: "KDP + merch IP",
  };
  for (const q of DISCOVERY_QUESTIONS) {
    r = await bookDiscoverAnswer({
      projectId: id,
      questionId: q.id,
      answer: answers[q.id] ?? "tbd",
    });
  }
  if (r.project.stage === "market") pass("1. Discovery complete → market", "stage=market");
  else gap("1. Discovery complete → market", r.project.stage);

  r = await bookMarket({ projectId: id, mode: "fixture" });
  if ((r.project.longTermScore ?? 0) > 0) {
    pass("2. Market research (Phase 2)", `longTermScore=${r.project.longTermScore}`);
  } else gap("2. Market research (Phase 2)", "no score");

  r = await bookOpportunity({ projectId: id });
  if (r.project.concepts.length >= 2) {
    pass("3. Opportunity analysis", `${r.project.concepts.length} concepts`);
  } else gap("3. Opportunity analysis", "too few concepts");

  r = await bookChallenge({ projectId: id });
  if (
    r.project.challengeNotes &&
    /STRAY|factory|Video|Etsy/i.test(r.project.challengeNotes)
  ) {
    pass("4. Brainstorm / challenge", "notes + factory guard");
  } else if (r.project.challengeNotes) {
    partial("4. Brainstorm / challenge", "notes present; weak factory guard");
  } else gap("4. Brainstorm / challenge", "missing");

  r = await bookBlueprint({ projectId: id });
  const outline = r.project.blueprint?.chapterOutline.length ?? 0;
  if (outline >= 1) pass("5. Book blueprint", `${outline} chapter outline`);
  else gap("5. Book blueprint", "empty");

  r = await bookBible({ projectId: id });
  if (r.project.bible && r.vaultNote?.relPath.includes("Story Bibles")) {
    pass("6. Story Bible + vault path", r.vaultNote.relPath);
  } else if (r.project.bible) {
    partial("6. Story Bible + vault path", `bible ok; path=${r.vaultNote?.relPath}`);
  } else gap("6. Story Bible + vault path", "missing bible");

  let refused = false;
  try {
    await bookChapterDraft({ projectId: "missing", chapterNumber: 1 });
  } catch {
    refused = true;
  }
  if (refused) pass("chapter draft refuses missing project", "refused");
  else gap("chapter draft refuses missing project", "did not throw");

  const early = await bookDiscoverStart({
    seedIdea: "p3-gate-test early project",
    lane: "books",
  });
  let gated = false;
  try {
    await bookChapterDraft({
      projectId: early.project.id,
      chapterNumber: 1,
    });
  } catch {
    gated = true;
  }
  if (gated) pass("chapter draft gated without bible+blueprint", "refused");
  else gap("chapter draft gated without bible+blueprint", "wrote or did not throw");

  r = await bookChapterDraft({ projectId: id, chapterNumber: 1 });
  if (r.project.chapters.length === 1) {
    pass("7. Write chapter-by-chapter (one)", `chapters=${r.project.chapters.length}`);
  } else gap("7. Write chapter-by-chapter (one)", `n=${r.project.chapters.length}`);

  const chapterBlob = `${r.project.chapters[0]?.body ?? ""}\n${r.text}`;
  if (/Do-not-copy|Voice target|voice target|STRAY|one chapter/i.test(chapterBlob)) {
    pass("chapter craft / anti-dump guards", "present");
  } else partial("chapter craft / anti-dump guards", "weak markers");

  const editorialGuidance = await bookEditorial({ projectId: id, chapterNumber: 1 });
  if (/book_editorial_run|book_edit_propose/i.test(editorialGuidance.text)) {
    pass("8. Editorial system", "Stage 5 guidance returned (book_editorial_run / book_edit_propose)");
  } else gap("8. Editorial system", editorialGuidance.text.slice(0, 120));

  r = await bookPublishPackage({ projectId: id });
  if (r.project.publishing?.blurb) pass("9. Publishing package", "blurb present");
  else gap("9. Publishing package", "missing");

  r = await bookCompliance({ projectId: id });
  if (r.project.compliance && r.project.compliance.readyToPublish === false) {
    pass("10. Publishing compliance (not auto-publish)", "readyToPublish=false");
  } else if (r.project.compliance) {
    partial(
      "10. Publishing compliance (not auto-publish)",
      "compliance present; check ready flag",
    );
  } else gap("10. Publishing compliance (not auto-publish)", "missing");

  const statusText = await bookStatus({ projectId: id });
  if (/Stage:|Chapters drafted:/i.test(statusText)) {
    pass("book_status summary", "readable");
  } else gap("book_status summary", statusText.slice(0, 80));

  const names = new Set(
    RICK_CORE_TOOLS.map((t) => t.function?.name).filter(Boolean) as string[],
  );
  const missingTools = TOOLS.filter((t) => !names.has(t));
  if (missingTools.length === 0) {
    pass("book_* tools registered", `${TOOLS.length} tools`);
  } else gap("book_* tools registered", missingTools.join(", "));

  const toolStart = await executeRickTool(
    "book_discover",
    { seed_idea: "p3-tool-audit quiet owl", lane: "books" },
    "demo",
  );
  if (/project|discover|stage|seed/i.test(toolStart)) {
    pass("tool book_discover executes", "OK");
  } else gap("tool book_discover executes", toolStart.slice(0, 120));

  const bible = await bookBible({ projectId: id });
  const denied = await applyVaultWrite(
    proposeVaultWrite({
      relPath:
        bible.vaultNote?.relPath ?? "BOOKS/Story Bibles/p3-capability-audit.md",
      content: bible.vaultNote?.content ?? `# Story Bible\nproject=${id}\n`,
      mode: "overwrite",
    }),
    { approved: false },
  );
  if (denied.ok === false) pass("bible vault write gated", denied.message);
  else gap("bible vault write gated", "wrote without approval");

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-books")) pass("rick-books skill", "registered");
  else gap("rick-books skill", "missing");

  // Prefer live vault folder names; accept LOCKED-PLAN aliases if present.
  for (const candidates of [
    ["BOOKS/Story Bibles", "BOOKS/Story Bibles"],
    ["BOOKS/Manuscripts", "BOOKS/Manuscripts"],
    ["BOOKS/Publishing", "BOOKS/Publishing"],
  ]) {
    let found = "";
    for (const d of candidates) {
      try {
        await fs.access(path.join(process.cwd(), "vault", d));
        found = d;
        break;
      } catch {
        /* try next */
      }
    }
    if (found) pass(`vault ${candidates[0]}`, found);
    else gap(`vault ${candidates[0]}`, "missing");
  }

  partial(
    "LLM-authored chapter prose",
    "Fixture/deterministic chapter path is Phase 3 acceptance; live Ollama chapter craft is a Michael live gate",
  );

  const counts = {
    PASS: rows.filter((x) => x.status === "PASS").length,
    PARTIAL: rows.filter((x) => x.status === "PARTIAL").length,
    GAP: rows.filter((x) => x.status === "GAP").length,
  };
  console.log("\n=== Summary ===");
  console.log(JSON.stringify(counts));
  console.log(JSON.stringify(rows, null, 2));
  if (counts.GAP > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
