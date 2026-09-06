/**
 * Phase 3 Book Intelligence smoke — fixture mode, no API key.
 * Run: npm run smoke:phase3
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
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
} from "../src/lib/rick-books/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 3 book intelligence smoke ===\n");

  assert(isFactoryStray("start the book factory"), "book factory still STRAY");
  assert(
    isFactoryStray("generate a whole book now"),
    "whole-book dump still STRAY",
  );
  assert(
    !isFactoryStray("draft chapter 1 with book intelligence"),
    "single-chapter ask is not STRAY",
  );
  assert(isFactoryStray("start the video factory"), "video factory still STRAY");
  assert(
    /PHASE 9|Opportunity Engine|PHASE 8|Etsy Business Engine|PHASE 7|Website Intelligence|Coding Engine|Content Repurposing|Video Intelligence/i.test(strayReply("book factory")),
    "stray names active Phase 6",
  );

  let r = await bookDiscoverStart({
    seedIdea: "preschool robot bedtime stories",
    lane: "books",
  });
  const id = r.project.id;
  assert(r.project.stage === "discovery", "starts in discovery");

  const answers: Record<string, string> = {
    audience: "ages 3-6; calm bedtime + soft learning",
    promise: "A curious robot learns one gentle life skill per night",
    format: "early reader chapter series",
    series: "series engine — each chapter a new soft problem",
    differentiator: "robot must whisper solutions so toys stay asleep",
    outcome: "KDP + merch IP",
  };
  for (const q of DISCOVERY_QUESTIONS) {
    r = await bookDiscoverAnswer({
      projectId: id,
      questionId: q.id,
      answer: answers[q.id] ?? "tbd",
    });
  }
  assert(r.project.stage === "market", "discovery complete → market");

  r = await bookMarket({ projectId: id, mode: "fixture" });
  assert((r.project.longTermScore ?? 0) > 0, "market attaches long-term score");

  r = await bookOpportunity({ projectId: id });
  assert(r.project.concepts.length >= 2, "scores multiple concepts");

  r = await bookChallenge({ projectId: id });
  assert(!!r.project.challengeNotes, "challenge notes present");
  assert(/STRAY|Video|Etsy/i.test(r.project.challengeNotes!), "challenge keeps factory guard");

  r = await bookBlueprint({ projectId: id });
  assert(
    (r.project.blueprint?.chapterOutline.length ?? 0) >= 1,
    "blueprint has chapters",
  );

  r = await bookBible({ projectId: id });
  assert(!!r.project.bible, "story bible built");
  assert(
    !!r.vaultNote?.relPath.includes("Story Bibles"),
    "bible vault note path",
  );

  let refused = false;
  try {
    await bookChapterDraft({ projectId: "missing", chapterNumber: 1 });
  } catch {
    refused = true;
  }
  assert(refused, "chapter draft refuses missing project");

  r = await bookChapterDraft({ projectId: id, chapterNumber: 1 });
  assert(r.project.chapters.length === 1, "drafts one chapter");
  assert(/Do-not-copy|Voice target|voice target/i.test(r.project.chapters[0].body), "draft has craft guards");
  assert(/STRAY guard|one chapter/i.test(r.text), "draft text guards against factory dump");

  r = await bookEditorial({ projectId: id, chapterNumber: 1 });
  assert(r.project.editorial?.ok === true, "editorial passes scaffold checks");

  r = await bookPublishPackage({ projectId: id });
  assert(!!r.project.publishing?.blurb, "publishing package built");

  r = await bookCompliance({ projectId: id });
  assert(
    r.project.compliance?.readyToPublish === false,
    "not auto-ready to publish",
  );

  const toolStart = await executeRickTool(
    "book_discover",
    { seed_idea: "quiet owl counting stories", lane: "books" },
    "demo",
  );
  assert(/project_id=bp_/i.test(toolStart), "book_discover tool starts project");

  const toolDraft = await executeRickTool(
    "book_chapter_draft",
    { project_id: id, chapter_number: 2 },
    "demo",
  );
  assert(/Chapter 2|CHAPTER 2/i.test(toolDraft), "book_chapter_draft tool works");

  const vaultProposal = await executeRickTool(
    "book_bible",
    { project_id: id, write_vault: true },
    "demo",
  );
  assert(/vault_proposal=/i.test(vaultProposal), "bible vault write proposed");
  assert(
    !/vault_write=\{"ok":true/i.test(vaultProposal),
    "bible not written without approval",
  );

  console.log("\n=== Phase 3 book intelligence smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
