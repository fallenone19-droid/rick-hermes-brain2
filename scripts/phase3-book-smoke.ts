/**
 * Phase 3 book smoke — updated for Books Stage 1 STOP.
 * Market/discovery OK; manuscript path must be DISABLED.
 */
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import { DISCOVERY_QUESTIONS } from "../src/lib/rick-books/discovery";
import {
  bookDiscoverStart,
  bookDiscoverAnswer,
  bookMarket,
  bookOpportunity,
  bookChallenge,
  bookChapterDraft,
  bookBlueprint,
} from "../src/lib/rick-books/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 3 / Books Stage 1 boundary smoke ===\n");

  assert(isFactoryStray("start the book factory"), "book factory still STRAY");
  assert(isFactoryStray("generate a whole book now"), "whole-book dump still STRAY");
  assert(
    /PHASE 15|Command Center|STRAY/i.test(strayReply("book factory")),
    "stray reply names active phase",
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

  let blocked = false;
  try {
    await bookBlueprint({ projectId: id });
  } catch (e) {
    blocked = /STAGE 1 STOP|DISABLED/i.test(String(e));
  }
  assert(blocked, "book_blueprint DISABLED in Stage 1");

  blocked = false;
  try {
    await bookChapterDraft({ projectId: id, chapterNumber: 1 });
  } catch (e) {
    blocked = /STAGE 1 STOP|DISABLED/i.test(String(e));
  }
  assert(blocked, "book_chapter_draft DISABLED in Stage 1");

  console.log("\nPhase 3/Books Stage 1 boundary: PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
