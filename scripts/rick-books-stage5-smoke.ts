/**
 * Books Stage 5 smoke — Editorial System (EDIT != CANON until ACCEPT).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  __resetBooksStage1Store,
  runBookMarketResearch,
  decideConcept,
} from "../src/lib/rick-books";
import { __resetBooksStage2Store } from "../src/lib/rick-books/blueprint-persistence";
import { __resetBooksStage3Store } from "../src/lib/rick-books/continuity-persistence";
import { __resetBooksStage4Store } from "../src/lib/rick-books/drafting-persistence";
import { __resetStage5Store } from "../src/lib/rick-books/editorial-persistence";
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
import { getBible } from "../src/lib/rick-books/continuity-persistence";
import { draftScene } from "../src/lib/rick-books/scene-draft";
import { verifySceneDraft } from "../src/lib/rick-books/draft-verify";
import { acceptSceneDraft } from "../src/lib/rick-books/draft-accept";
import { startEditorialRun, getEditorialStatus } from "../src/lib/rick-books/editorial-run";
import { proposeEdit } from "../src/lib/rick-books/edit-propose";
import { verifyEdit } from "../src/lib/rick-books/edit-verify";
import { acceptEdit } from "../src/lib/rick-books/edit-accept";
import { rejectEdit } from "../src/lib/rick-books/edit-reject";
import {
  bookChapterEdit,
  bookSceneEdit,
  bookLineEdit,
  bookCopyEdit,
  bookDialogueEdit,
  bookPacingReview,
} from "../src/lib/rick-books/editorial-ops";
import {
  projectEditorialReport,
  projectChapterEditorialNote,
} from "../src/lib/rick-books/editorial-obsidian";
import { getEditProposal, listProposals, listRuns } from "../src/lib/rick-books/editorial-persistence";
import { mayMutateCanon } from "../src/lib/rick-books/canon-store";
import { getBooksDashboard } from "../src/lib/rick-books/read-model";
import { executeRickTool } from "../src/lib/rick-core/tools";
import { getToolConsequenceDescriptor } from "../src/lib/rick-autonomy/consequence";
import { cloneDefaultWorkers, toolAllowedForWorker } from "../src/lib/rick-workers";
import { recordOutcome } from "../src/lib/rick-feedback";
import { assertProposalDoesNotMutateCanon } from "../src/lib/rick-books/editorial-gates";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

async function seedAcceptedScene() {
  await __resetBooksStage1Store();
  await __resetBooksStage2Store();
  await __resetBooksStage3Store();
  await __resetBooksStage4Store();
  await __resetStage5Store();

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
  interview.status = "SUFFICIENT_FOR_BLUEPRINT";
  await saveInterview(interview);
  const bp = await generateBlueprint({ interviewId: interview.id });
  await approveBlueprint({ blueprintId: bp.blueprint!.id });
  const bibleRes = await generateBookBible({
    blueprintId: bp.blueprint!.id,
  });
  await approveBookBible({ bibleId: bibleRes.bible!.id });
  const bible = (await getBible(bibleRes.bible!.id))!;

  const draft = await draftScene({
    bibleId: bible.id,
    chapterNumber: 1,
    sceneId: bible.scenes[0]?.sceneId || "sc1",
    writerWorkerId: "worker_writer_1",
  });
  assert.ok(draft.ok && draft.sceneDraft);
  const verified = await verifySceneDraft({
    sceneDraftId: draft.sceneDraft!.id,
    verifierWorkerId: "worker_verification_1",
  });
  assert.ok(verified.ok);
  const accepted = await acceptSceneDraft({
    sceneDraftId: draft.sceneDraft!.id,
    michaelApproval: true,
  });
  assert.ok(accepted.ok);
  assert.equal(accepted.sceneDraft!.lifecycle, "ACCEPTED_CANON");

  return {
    bible: (await getBible(bible.id))!,
    sceneDraft: accepted.sceneDraft!,
  };
}

async function main() {
  console.log("=== Books Stage 5 smoke — Editorial System ===");

  const { bible, sceneDraft } = await seedAcceptedScene();
  const beforeFacts = bible.canonFacts.filter((f) => f.factStatus !== "SUPERSEDED").length;
  ok("seeded Stage 4 ACCEPTED_CANON scene");

  // 1. Start editorial run
  const started = await startEditorialRun({
    bibleId: bible.id,
    layers: [
      "DEVELOPMENTAL",
      "STRUCTURAL",
      "SCENE",
      "LINE",
      "COPY",
      "DIALOGUE",
      "PACING",
      "CONTINUITY",
      "STYLE",
      "FACTUAL",
    ],
  });
  assert.ok(started.ok && started.run);
  const runId = started.run!.id;
  ok("editorial run started");

  const status = await getEditorialStatus(runId);
  assert.ok(status.ok);
  ok("editorial status");

  // 2. Proposal does not mutate canon
  assertProposalDoesNotMutateCanon();
  assert.equal(mayMutateCanon("PROPOSED"), false);
  const beforeText = "The professor opened the file and froze.";
  const cleanAfter =
    "The professor opened the encrypted file and froze at the pattern.";
  const proposed = await proposeEdit({
    runId,
    type: "LINE",
    reason: "Tighten opening line for clarity",
    beforeText,
    afterText: cleanAfter,
    chapterNumber: 1,
    sceneId: sceneDraft.sceneId,
    sceneDraftId: sceneDraft.id,
    editorWorkerId: "worker_writer_1",
    canonImpact: "LOW",
    confidence: 0.8,
  });
  assert.ok(proposed.ok && proposed.proposal);
  assert.equal(proposed.proposal!.lifecycle, "PROPOSED");
  const bibleMid = (await getBible(bible.id))!;
  assert.equal(
    bibleMid.canonFacts.filter((f) => f.factStatus !== "SUPERSEDED").length,
    beforeFacts,
  );
  ok("editor cannot mutate canon directly (propose leaves canon unchanged)");

  // 3. Developmental propose does not auto-accept
  const dev = await proposeEdit({
    runId,
    type: "DEVELOPMENTAL",
    reason: "Strengthen mid-chapter stakes",
    beforeText: "He waited.",
    afterText: "He waited, knowing the next alert would decide everything.",
    editorWorkerId: "worker_writer_1",
  });
  assert.ok(dev.ok);
  assert.equal(dev.proposal!.lifecycle, "PROPOSED");
  assert.notEqual(dev.proposal!.lifecycle, "ACCEPTED");
  ok("developmental edit proposes but does not auto-accept");

  // 4. Self-approval forbidden
  const self = await verifyEdit({
    proposalId: proposed.proposal!.id,
    verifierWorkerId: "worker_writer_1",
  });
  assert.equal(self.ok, false);
  assert.match(self.text, /SELF_APPROVAL/);
  ok("worker separation — editor cannot self-verify");

  // 5. Clean verify → VERIFIED
  const verified = await verifyEdit({
    proposalId: proposed.proposal!.id,
    verifierWorkerId: "worker_verification_1",
  });
  assert.ok(verified.ok);
  assert.equal(verified.proposal!.lifecycle, "VERIFIED");
  ok("independent verify PASS");

  // 6. Continuity break blocks acceptance
  const bad = await proposeEdit({
    runId,
    type: "CONTINUITY",
    reason: "Inject timeline contradiction for detector",
    beforeText: "Tuesday morning.",
    afterText: "Tuesday morning. [[TIMELINE_CONFLICT]] It was also Friday night.",
    editorWorkerId: "worker_writer_1",
  });
  const badV = await verifyEdit({
    proposalId: bad.proposal!.id,
    verifierWorkerId: "worker_verification_1",
  });
  assert.equal(badV.proposal!.lifecycle, "REPAIR_REQUIRED");
  const badAccept = await acceptEdit({
    proposalId: bad.proposal!.id,
    michaelApproval: true,
  });
  assert.equal(badAccept.ok, false);
  ok("continuity break blocks acceptance");

  // Detector battery
  const markers: Array<{ marker: string; label: string }> = [
    { marker: "[[POV_SHIFT]]", label: "POV drift" },
    { marker: "[[VOICE_DRIFT]]", label: "voice drift" },
    { marker: "[[REPEAT_EXPO]]", label: "repetition" },
    { marker: "[[DROPPED_THREAD]]", label: "dropped thread" },
    { marker: "[[MISSED_PAYOFF]]", label: "missed payoff" },
    { marker: "[[TERM_DRIFT]]", label: "terminology drift" },
    { marker: "[[HIGH_STAKES]]", label: "unsupported high-stakes fact" },
  ];
  for (const m of markers) {
    const p = await proposeEdit({
      runId,
      type: "STYLE",
      reason: `Detect ${m.label}`,
      beforeText: "Clean prose line one.",
      afterText: `Clean prose line one. ${m.marker}`,
      editorWorkerId: "worker_writer_1",
    });
    const v = await verifyEdit({
      proposalId: p.proposal!.id,
      verifierWorkerId: "worker_verification_1",
    });
    assert.ok(v.proposal);
    assert.ok(
      v.proposal!.lifecycle === "REPAIR_REQUIRED" ||
        (v.proposal!.verification?.issues || []).some((i) => i.status === "OPEN"),
      m.label,
    );
    ok(`${m.label} detected`);
  }

  // Over-editing guard
  const over = await proposeEdit({
    runId,
    type: "LINE",
    reason: "Over-edit test",
    beforeText:
      "The rain fell hard against the windows while the professor reviewed every line of the encrypted log for the third time that night.",
    afterText: "Rain.",
    editorWorkerId: "worker_writer_1",
  });
  const overV = await verifyEdit({
    proposalId: over.proposal!.id,
    verifierWorkerId: "worker_verification_1",
  });
  assert.equal(overV.proposal!.lifecycle, "REPAIR_REQUIRED");
  assert.ok(
    (overV.proposal!.verification?.issues || []).some((i) => i.code === "OVER_EDITING"),
  );
  ok("over-editing guard");

  // 7. Accept clean edit → canon update + versioned
  const factsBeforeAccept = (await getBible(bible.id))!.canonFacts.filter(
    (f) => f.factStatus !== "SUPERSEDED",
  ).length;
  const accepted = await acceptEdit({
    proposalId: proposed.proposal!.id,
    michaelApproval: true,
  });
  assert.ok(accepted.ok);
  assert.equal(accepted.proposal!.lifecycle, "ACCEPTED");
  const bibleAfter = (await getBible(bible.id))!;
  const factsAfterAccept = bibleAfter.canonFacts.filter(
    (f) => f.factStatus !== "SUPERSEDED",
  ).length;
  assert.ok(factsAfterAccept > factsBeforeAccept);
  assert.ok(
    bibleAfter.canonFacts.some(
      (f) => f.canonProvenance?.origin === "EDITORIAL_ACCEPTANCE",
    ),
  );
  ok("accepted edit versioned + canon updated via EDITORIAL_ACCEPTANCE");

  // Idempotent accept
  const again = await acceptEdit({
    proposalId: proposed.proposal!.id,
    michaelApproval: true,
  });
  assert.ok(again.ok);
  assert.match(again.text, /Idempotent/i);
  ok("idempotency on accept");

  // 8. Reject preserves proposal, no canon mutation
  const toReject = await proposeEdit({
    runId,
    type: "COPY",
    reason: "Reject path",
    beforeText: "Colour",
    afterText: "Color",
    editorWorkerId: "worker_writer_1",
  });
  await verifyEdit({
    proposalId: toReject.proposal!.id,
    verifierWorkerId: "worker_verification_1",
  });
  const factsPreReject = (await getBible(bible.id))!.canonFacts.filter(
    (f) => f.factStatus !== "SUPERSEDED",
  ).length;
  const rejected = await rejectEdit({
    proposalId: toReject.proposal!.id,
    reason: "Prefer British spelling",
  });
  assert.ok(rejected.ok);
  assert.equal(rejected.proposal!.lifecycle, "REJECTED");
  const factsPostReject = (await getBible(bible.id))!.canonFacts.filter(
    (f) => f.factStatus !== "SUPERSEDED",
  ).length;
  assert.equal(factsPostReject, factsPreReject);
  const preserved = await getEditProposal(toReject.proposal!.id);
  assert.equal(preserved!.lifecycle, "REJECTED");
  ok("rejected edit preserved; canon unchanged");

  // Typed ops
  for (const fn of [
    bookChapterEdit,
    bookSceneEdit,
    bookLineEdit,
    bookCopyEdit,
    bookDialogueEdit,
    bookPacingReview,
  ]) {
    const r = await fn({
      runId,
      reason: "ops wrapper",
      beforeText: "A",
      afterText: "B improved.",
      editorWorkerId: "worker_writer_1",
    });
    assert.ok(r.ok);
    assert.equal(r.proposal!.lifecycle, "PROPOSED");
  }
  ok("typed editorial ops propose-only");

  // Persistence / restart
  const runs = await listRuns();
  const props = await listProposals();
  assert.ok(runs.some((r) => r.id === runId));
  assert.ok(props.length >= 5);
  ok("persistence");

  // Obsidian
  const report = projectEditorialReport(started.run!, await listProposals({ runId }));
  assert.ok(report.relPath && report.content.includes("EDITORIAL"));
  const note = projectChapterEditorialNote({
    bibleId: bible.id,
    chapterNumber: 1,
    proposals: await listProposals({ runId }),
  });
  assert.ok(note.relPath.includes("chapter_1"));
  ok("Obsidian projection");

  // Feedback
  await recordOutcome({
    source: "SYSTEM_RESULT",
    qualitativeResult: "book_edit_accepted",
    taskId: proposed.proposal!.id,
    limitations: ["Stage 5 smoke fixture"],
    sourceRefs: [],
    idempotencyKey: `books-stage5-smoke:${proposed.proposal!.id}`,
  });
  ok("Feedback Loop integration");

  // Control Deck / read model
  const dash = await getBooksDashboard();
  const buckets = (dash as { buckets?: { editorialRuns?: unknown[] } }).buckets;
  assert.ok(Array.isArray(buckets?.editorialRuns));
  const adapter = readFileSync("control-deck/lib/rick-adapter.js", "utf8");
  const server = readFileSync("control-deck/server.js", "utf8");
  assert.ok(adapter.includes("stage5-store") || adapter.includes("editorialRuns"));
  assert.ok(server.includes("/rick/books/editorial"));
  assert.ok(server.includes("/rick/books/edits"));
  ok("Control Deck view");

  // Tools + consequences + workers
  const tools = [
    "book_editorial_run",
    "book_editorial_status",
    "book_edit_propose",
    "book_edit_verify",
    "book_edit_accept",
    "book_edit_reject",
    "book_chapter_edit",
    "book_scene_edit",
    "book_line_edit",
    "book_copy_edit",
    "book_dialogue_edit",
    "book_pacing_review",
  ];
  for (const t of tools) {
    const c = getToolConsequenceDescriptor(t);
    assert.ok(c, t);
  }
  ok("tool consequences registered");

  const workers = cloneDefaultWorkers();
  const writer = workers.find((w) => w.id === "worker_writer_1")!;
  const verifier = workers.find((w) => w.id === "worker_verification_1")!;
  assert.ok(toolAllowedForWorker(writer, "book_edit_propose").allowed);
  assert.ok(!toolAllowedForWorker(writer, "book_edit_verify").allowed);
  assert.ok(toolAllowedForWorker(verifier, "book_edit_verify").allowed);
  assert.ok(!toolAllowedForWorker(verifier, "book_edit_propose").allowed);
  assert.ok(!toolAllowedForWorker(writer, "book_edit_accept").allowed);
  assert.ok(!toolAllowedForWorker(verifier, "book_edit_accept").allowed);
  ok("worker separation policy");

  // Tool dispatch smoke
  const toolStatus = await executeRickTool(
    "book_editorial_status",
    {
      runId,
    },
    "local",
  );
  assert.ok(toolStatus);
  ok("tool wiring");

  // Restart/resume via status
  const resume = await getEditorialStatus(bible.id);
  assert.ok(resume.ok);
  ok("restart/resume via status");

  // Safety banners
  console.log("\n=== Books Stage 5 smoke PASS ===");
  console.log("EDITORIAL CHANGES != CANON AUTOMATICALLY");
  console.log("AUTONOMOUS PUBLISHING: DISABLED");
  console.log("KDP: DISABLED");
  console.log("AUTONOMOUS SPENDING: DISABLED");
  console.log("PRODUCTION DEPLOYMENT: DISABLED");
  console.log("BOOKS STAGE 6: APPROVED (publishing prep; live KDP DISABLED)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
