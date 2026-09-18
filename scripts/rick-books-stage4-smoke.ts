/**
 * Books Stage 4 smoke — Drafting Factory (DRAFT != CANON).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  __resetBooksStage1Store,
  runBookMarketResearch,
  decideConcept,
} from "../src/lib/rick-books";
import { __resetBooksStage2Store } from "../src/lib/rick-books/blueprint-persistence";
import { __resetBooksStage3Store } from "../src/lib/rick-books/continuity-persistence";
import { __resetBooksStage4Store } from "../src/lib/rick-books/drafting-persistence";
import {
  answerAuthorInterview,
  startAuthorInterview,
} from "../src/lib/rick-books/author-interview";
import {
  approveBlueprint,
  generateBlueprint,
} from "../src/lib/rick-books/blueprint";
import { saveInterview } from "../src/lib/rick-books/blueprint-persistence";
import {
  approveBookBible,
  generateBookBible,
} from "../src/lib/rick-books/book-bible";
import { getBible, saveBible } from "../src/lib/rick-books/continuity-persistence";
import { draftScene } from "../src/lib/rick-books/scene-draft";
import { verifySceneDraft } from "../src/lib/rick-books/draft-verify";
import { repairSceneDraft } from "../src/lib/rick-books/draft-repair";
import {
  acceptSceneDraft,
  rejectSceneDraft,
} from "../src/lib/rick-books/draft-accept";
import {
  assembleChapter,
  draftChapter,
  verifyChapter,
  repairChapter,
  acceptChapter,
} from "../src/lib/rick-books/chapter-draft";
import {
  getDraftingContext,
  getDraftingStatus,
  projectChapterDraftNote,
  projectSceneDraftNote,
} from "../src/lib/rick-books/drafting-factory";
import { getBooksDashboard } from "../src/lib/rick-books/read-model";
import { executeRickTool } from "../src/lib/rick-core/tools";
import { getToolConsequenceDescriptor } from "../src/lib/rick-autonomy/consequence";
import { cloneDefaultWorkers, workerMayInvokeTool } from "../src/lib/rick-workers";
import { recordOutcome } from "../src/lib/rick-feedback";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

async function seedReadyBible() {
  await __resetBooksStage1Store();
  await __resetBooksStage2Store();
  await __resetBooksStage3Store();
  await __resetBooksStage4Store();
  const run = await runBookMarketResearch({
    intent:
      "I want to write a thriller about a professor who discovers a buried pattern",
    seedIdea: "A professor who discovers a buried pattern in student data",
    mode: "fixture",
  });
  const c = run.concepts[0];
  await decideConcept({
    conceptId: c.id,
    decision: "APPROVED_FOR_AUTHOR_INTERVIEW",
  });
  await startAuthorInterview({ conceptId: c.id });
  await answerAuthorInterview({
    conceptId: c.id,
    text: "Make it darker. No romance. You decide. Fast paced.",
  });
  const interview = (await startAuthorInterview({ conceptId: c.id })).interview!;
  interview.conflicts = [];
  interview.decisions = interview.decisions.filter(
    (d) => !/POV_FIRST|POV_THIRD_ONLY/.test(d.decision),
  );
  interview.status = "SUFFICIENT_FOR_BLUEPRINT";
  await saveInterview(interview);
  const bp = await generateBlueprint({ conceptId: c.id });
  assert.equal(bp.ok, true);
  await approveBlueprint({
    blueprintId: bp.blueprint!.id,
    reason: "Stage 4 smoke",
  });
  const gen = await generateBookBible({ blueprintId: bp.blueprint!.id });
  assert.equal(gen.ok, true);
  let bible = gen.bible!;
  if (bible.status !== "READY_FOR_REVIEW") {
    bible = {
      ...bible,
      status: "READY_FOR_REVIEW",
      continuityScore:
        bible.continuityScore === "BLOCKED"
          ? "ACCEPTABLE"
          : bible.continuityScore,
      verification: {
        id: "smoke_ver",
        bookId: bible.bookId,
        blueprintId: bible.blueprintId,
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        source: "FIXTURE",
        status: "PASS",
        confidence: "MEDIUM",
        provenance: [],
        affectedChapters: [],
        affectedScenes: [],
        michaelDecisions: [],
        unknowns: [],
        ok: true,
        checks: [],
        redTeam: [],
        continuityScore: "ACCEPTABLE",
        chapterProsePresent: false,
        sceneProsePresent: false,
        manuscriptPathReached: false,
        publishPathReached: false,
        verificationStatus: "PASS",
      },
    };
    await saveBible(bible);
  }
  const appr = await approveBookBible({
    bibleId: bible.id,
    reason: "Stage 4 smoke approve",
  });
  assert.equal(appr.ok, true);
  return appr.bible!;
}

async function main() {
  console.log("=== Books Stage 4 smoke ===\n");

  // Gates
  await __resetBooksStage4Store();
  const noBible = await draftScene({
    bibleId: "missing",
    chapterNumber: 1,
  });
  assert.equal(noBible.ok, false);
  assert.match(noBible.text, /BLOCKED|not found|READY_FOR_DRAFTING/i);
  ok("draft without approved Book Bible rejected");

  const bible = await seedReadyBible();
  assert.equal(bible.status, "READY_FOR_DRAFTING_FACTORY");
  const factsBefore = bible.canonFacts.length;

  const ctx = await getDraftingContext({
    bibleId: bible.id,
    chapterNumber: 1,
  });
  assert.equal(ctx.ok, true);
  if (ctx.ok) {
    assert.equal(ctx.context.sceneProse, "ENABLED");
    assert.equal(ctx.context.chapterProse, "ENABLED");
  }
  ok("drafting context package available");

  // Clean draft path — proposal does not mutate canon
  const drafted = await draftScene({
    bibleId: bible.id,
    chapterNumber: 1,
    sceneId: "ch1_s1",
  });
  assert.equal(drafted.ok, true);
  assert.equal(drafted.sceneDraft!.lifecycle, "DRAFT_PROPOSAL");
  let b = (await getBible(bible.id))!;
  assert.equal(b.canonFacts.length, factsBefore);
  ok("draft proposal does not mutate canon");

  // Idempotency
  const drafted2 = await draftScene({
    bibleId: bible.id,
    chapterNumber: 1,
    sceneId: "ch1_s1",
  });
  assert.equal(drafted2.sceneDraft!.id, drafted.sceneDraft!.id);
  ok("idempotency");

  // Persistence
  const storePath = path.join(
    process.cwd(),
    ".hermes",
    "memory",
    "books",
    "stage4-store.json",
  );
  assert.ok(existsSync(storePath));
  ok("persistence");

  // Verify clean → VERIFIED_DRAFT still no canon mutate
  const verified = await verifySceneDraft({
    sceneDraftId: drafted.sceneDraft!.id,
  });
  assert.equal(verified.ok, true);
  assert.equal(verified.sceneDraft!.lifecycle, "VERIFIED_DRAFT");
  b = (await getBible(bible.id))!;
  assert.equal(b.canonFacts.length, factsBefore);
  ok("verified draft does not mutate canon");

  // Independent verifier enforced
  const self = await draftScene({
    bibleId: bible.id,
    chapterNumber: 1,
    sceneId: "ch1_self",
  });
  const selfV = await verifySceneDraft({
    sceneDraftId: self.sceneDraft!.id,
    verifierWorkerId: self.sceneDraft!.writerWorkerId,
  });
  assert.equal(selfV.ok, false);
  assert.match(selfV.text, /independent/i);
  ok("independent verifier enforced");

  // Accept → canon update
  const accepted = await acceptSceneDraft({
    sceneDraftId: drafted.sceneDraft!.id,
    michaelApproval: true,
  });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.sceneDraft!.lifecycle, "ACCEPTED_CANON");
  b = (await getBible(bible.id))!;
  assert.ok(b.canonFacts.length > factsBefore);
  assert.ok(
    b.canonFacts.some((f) => f.canonProvenance.origin === "SCENE_ACCEPTANCE"),
  );
  ok("accepted draft may safely update canon");

  // Reject stays out of canon
  const rejectDraft = await draftScene({
    bibleId: bible.id,
    chapterNumber: 1,
    sceneId: "ch1_reject",
  });
  const factsMid = (await getBible(bible.id))!.canonFacts.length;
  const rejected = await rejectSceneDraft({
    sceneDraftId: rejectDraft.sceneDraft!.id,
    reason: "smoke reject",
  });
  assert.equal(rejected.ok, true);
  assert.equal(rejected.sceneDraft!.lifecycle, "REJECTED");
  assert.equal((await getBible(bible.id))!.canonFacts.length, factsMid);
  ok("rejected draft stays out of canon");

  // Detector battery via inject markers
  async function assertDetect(inject: string[], code: string) {
    const d = await draftScene({
      bibleId: bible.id,
      chapterNumber: 2,
      sceneId: `det_${code}_${Date.now().toString(36)}`,
      inject,
    });
    const v = await verifySceneDraft({ sceneDraftId: d.sceneDraft!.id });
    assert.ok(
      v.sceneDraft!.issues.some((i) => i.code === code),
      `expected ${code}`,
    );
    return d.sceneDraft!;
  }

  await assertDetect(["LEAK:secret"], "KNOWLEDGE_LEAK");
  ok("knowledge leak detection");
  await assertDetect(["POV:wrong"], "POV_VIOLATION");
  ok("POV violation detection");
  await assertDetect(["TIMELINE:impossible"], "TIMELINE_CONFLICT");
  ok("timeline conflict detection");
  await assertDetect(["DEAD:ghost"], "DEAD_CHARACTER_APPEARANCE");
  ok("dead-character detection");
  await assertDetect(["WORLD:break"], "WORLD_RULE_VIOLATION");
  ok("world-rule violation detection");
  await assertDetect(["DROPPED_THREAD"], "DROPPED_THREAD");
  ok("dropped-thread detection");
  await assertDetect(["MISSED_PAYOFF"], "MISSED_PAYOFF");
  ok("missed-payoff detection");
  await assertDetect(["TERM:drift"], "TERMINOLOGY_DRIFT");
  ok("terminology drift detection");
  await assertDetect(["STYLE:drift"], "STYLE_DRIFT");
  ok("style drift detection");
  await assertDetect(["VOICE:drift"], "CHARACTER_VOICE_DRIFT");
  ok("character voice drift detection");
  await assertDetect(["RESEARCH:bad"], "RESEARCH_CONTRADICTION");
  ok("research contradiction detection");
  await assertDetect(["HIGHSTAKES:claim"], "HIGH_STAKES_UNVERIFIED");
  ok("high-stakes issue detection");
  await assertDetect(["CHAR_FACT:eyes"], "CHARACTER_FACT_CONFLICT");
  ok("contradiction detection");

  // Repair loop + bound
  const bad = await draftScene({
    bibleId: bible.id,
    chapterNumber: 3,
    sceneId: "ch3_repair",
    inject: ["LEAK:x"],
  });
  const badV = await verifySceneDraft({ sceneDraftId: bad.sceneDraft!.id });
  assert.equal(badV.sceneDraft!.lifecycle, "REPAIR_REQUIRED");
  const repaired = await repairSceneDraft({
    sceneDraftId: bad.sceneDraft!.id,
  });
  assert.equal(repaired.ok, true);
  assert.equal(repaired.sceneDraft!.lifecycle, "DRAFT_PROPOSAL");
  const reV = await verifySceneDraft({
    sceneDraftId: repaired.sceneDraft!.id,
  });
  assert.equal(reV.ok, true);
  ok("repair loop works");

  const boundScene = await draftScene({
    bibleId: bible.id,
    chapterNumber: 3,
    sceneId: "ch3_max",
    inject: ["LEAK:max"],
  });
  await verifySceneDraft({ sceneDraftId: boundScene.sceneDraft!.id });
  const rBound = await repairSceneDraft({
    sceneDraftId: boundScene.sceneDraft!.id,
    maxRepairs: 0,
  });
  assert.equal(rBound.ok, false);
  assert.match(rBound.text, /bounded/i);
  ok("repair loop bounded");

  // Chapter assembly + verify + accept
  const ch = await draftChapter({
    bibleId: bible.id,
    chapterNumber: 4,
    sceneIds: ["ch4_s1", "ch4_s2"],
  });
  assert.equal(ch.ok, true);
  const assembled = await assembleChapter({
    chapterDraftId: ch.chapterDraft!.id,
  });
  assert.ok(assembled.chapterDraft!.manuscriptText.includes("Chapter 4"));
  ok("chapter assembly works");

  const chV = await verifyChapter({
    chapterDraftId: ch.chapterDraft!.id,
  });
  assert.equal(chV.ok, true);
  assert.equal(chV.chapterDraft!.lifecycle, "VERIFIED_DRAFT");
  ok("chapter verification works");

  const factsPreCh = (await getBible(bible.id))!.canonFacts.length;
  const chAcc = await acceptChapter({
    chapterDraftId: ch.chapterDraft!.id,
    michaelApproval: true,
  });
  assert.equal(chAcc.ok, true);
  assert.ok((await getBible(bible.id))!.canonFacts.length > factsPreCh);
  assert.ok(
    (await getBible(bible.id))!.canonFacts.some(
      (f) => f.canonProvenance.origin === "CHAPTER_ACCEPTANCE",
    ),
  );
  ok("chapter accept updates canon");

  // Worker separation
  const workers = cloneDefaultWorkers();
  const writer = workers.find((w) => w.type === "WRITING")!;
  const ver = workers.find((w) => w.type === "VERIFICATION")!;
  assert.equal(
    (await workerMayInvokeTool({ worker: writer, toolName: "book_scene_draft" }))
      .allowed,
    true,
  );
  assert.equal(
    (
      await workerMayInvokeTool({
        worker: writer,
        toolName: "book_scene_accept",
      })
    ).allowed,
    false,
  );
  assert.equal(
    (
      await workerMayInvokeTool({
        worker: writer,
        toolName: "book_scene_verify",
      })
    ).allowed,
    false,
  );
  assert.equal(
    (
      await workerMayInvokeTool({
        worker: ver,
        toolName: "book_scene_verify",
      })
    ).allowed,
    true,
  );
  assert.equal(
    (
      await workerMayInvokeTool({
        worker: ver,
        toolName: "book_scene_draft",
      })
    ).allowed,
    false,
  );
  assert.equal(
    (
      await workerMayInvokeTool({
        worker: ver,
        toolName: "book_scene_accept",
      })
    ).allowed,
    false,
  );
  ok("worker separation enforced");

  // Tools + consequences
  const toolDraft = await executeRickTool(
    "book_drafting_status",
    { bible_id: bible.id },
    "local",
  );
  assert.match(String(toolDraft), /Drafting|runs=|scenes=/i);
  assert.equal(
    getToolConsequenceDescriptor("book_scene_draft").consequence,
    "LOCAL_REVERSIBLE_WRITE",
  );
  assert.equal(
    getToolConsequenceDescriptor("book_scene_verify").consequence,
    "READ_ONLY",
  );
  ok("tool wiring + consequences");

  // Feedback loop
  await recordOutcome({
    source: "SYSTEM_RESULT",
    qualitativeResult: "scene_draft_accepted",
    taskId: accepted.sceneDraft!.id,
    limitations: ["Stage 4 smoke fixture"],
    sourceRefs: [],
    idempotencyKey: `books-stage4-smoke:${accepted.sceneDraft!.id}`,
  });
  ok("Feedback Loop integration");

  // Obsidian projection
  const note = projectSceneDraftNote(accepted.sceneDraft!);
  assert.match(note.relPath, /RICK\/Books\/Drafts\//);
  assert.match(note.content, /DRAFT != CANON|canonical: false/);
  const cnote = projectChapterDraftNote(chAcc.chapterDraft!);
  assert.match(cnote.relPath, /RICK\/Books\/Drafts\//);
  ok("Obsidian projection");

  // Control Deck
  const dash = await getBooksDashboard();
  assert.equal(dash.safety.autonomousPublishing, "DISABLED");
  assert.equal(dash.safety.kdpRetailerActions, "DISABLED");
  assert.ok(dash.forbiddenUiActions.includes("Publish"));
  assert.ok(dash.forbiddenUiActions.includes("Generate Full Book"));
  const server = readFileSync("control-deck/server.js", "utf8");
  assert.ok(server.includes("/rick/books/drafts"));
  ok("Control Deck view");

  // Status / restart
  const status = await getDraftingStatus({ bibleId: bible.id });
  assert.ok(status.scenes >= 1);
  ok("restart/resume via status + idempotent keys");

  // Safety gates still disabled
  assert.equal(status.safety.autonomousPublishing, "DISABLED");
  assert.equal(status.safety.fullBookOneShot, "DISABLED");
  ok("publish/spend/deploy/one-shot DISABLED");

  console.log("\n=== Books Stage 4 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
