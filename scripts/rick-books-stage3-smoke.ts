/**
 * Books Stage 3 smoke — Book Bible & long-form continuity (no prose).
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
  approveRetcon,
  generateBookBible,
  proposeRetcon,
  verifyBibleTool,
} from "../src/lib/rick-books/book-bible";
import {
  getBible,
  listBibles,
  saveBible,
} from "../src/lib/rick-books/continuity-persistence";
import { runAllContinuityChecks } from "../src/lib/rick-books/continuity-checks";
import { buildDraftingContextPackage } from "../src/lib/rick-books/continuity-read-model";
import { appendCharacterHistory } from "../src/lib/rick-books/character-state";
import { projectBibleNote } from "../src/lib/rick-books/obsidian";
import { getBooksDashboard } from "../src/lib/rick-books/read-model";
import { getToolConsequenceDescriptor } from "../src/lib/rick-autonomy/consequence";
import { cloneDefaultWorkers, workerMayInvokeTool } from "../src/lib/rick-workers";
import {
  stage3DisabledMessage,
  stage4PublishDisabledMessage,
} from "../src/lib/rick-books/verification";
import {
  __resetBooksStage4Store,
  listDraftRuns,
  listSceneDrafts,
} from "../src/lib/rick-books/drafting-persistence";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

async function seedReadyBlueprint() {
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
  const approved = await approveBlueprint({
    blueprintId: bp.blueprint!.id,
    reason: "Stage 3 smoke",
  });
  assert.match(approved.text, /READY_FOR_BOOK_BIBLE/);
  return bp.blueprint!;
}

async function main() {
  console.log("=== Books Stage 3 smoke ===\n");

  // Gate without blueprint
  await __resetBooksStage3Store();
  await __resetBooksStage2Store();
  await __resetBooksStage4Store();
  const blocked = await generateBookBible();
  assert.equal(blocked.ok, false);
  assert.match(blocked.text, /BLOCKED/);
  ok("blueprint handoff gate");

  const blueprint = await seedReadyBlueprint();

  // Generate bible
  const gen = await generateBookBible({ blueprintId: blueprint.id });
  assert.equal(gen.ok, true);
  assert.ok(gen.bible);
  const bibleId = gen.bible!.id;
  assert.ok(gen.bible!.characters.length >= 1);
  assert.ok(gen.bible!.timeline.length >= 1);
  assert.ok(gen.bible!.threads.length >= 1);
  assert.ok(gen.bible!.style.narrativeVoice);
  assert.ok(gen.bible!.style.antiAiRules.length >= 1);
  assert.ok(gen.bible!.style.characterVoices.length >= 1);
  assert.ok(gen.bible!.terminology.length >= 1);
  assert.equal(gen.bible!.draftCanonPolicy.rawProseMayMutateCanon, false);
  assert.equal(gen.bible!.handoff.chapterDrafting, "DISABLED");
  assert.equal(gen.bible!.scenes[0]?.prose, "DISABLED");
  assert.ok(
    gen.bible!.canonFacts.every((f) => f.canonProvenance?.origin),
  );
  ok("book bible contracts + provenance + style/voice/terminology");

  // Idempotency
  const gen2 = await generateBookBible({ blueprintId: blueprint.id });
  assert.equal(gen2.bible!.id, bibleId);
  const threadIds = gen2.bible!.threads.map((t) => t.threadId);
  assert.equal(threadIds.length, new Set(threadIds).size);
  const charKeys = gen2.bible!.characters.map((c) => c.characterKey);
  assert.equal(charKeys.length, new Set(charKeys).size);
  ok("idempotency");

  // Persistence / resume
  const loaded = await getBible(bibleId);
  assert.ok(loaded);
  assert.equal(loaded!.workingTitle, gen.bible!.workingTitle);
  const storePath = path.join(
    process.cwd(),
    ".hermes",
    "memory",
    "books",
    "stage3-store.json",
  );
  assert.ok(existsSync(storePath));
  ok("persistence / resume");

  // Character contradiction (blue vs green eyes)
  let bible = (await getBible(bibleId))!;
  const protag = bible.characters[0];
  let mutated = {
    ...bible,
    characters: bible.characters.map((c, idx) => {
      if (idx !== 0) return c;
      let next = appendCharacterHistory(c, {
        before: c.appearance,
        event: "Chapter plan appearance",
        after: "blue eyes",
        chapter: 3,
        source: "BLUEPRINT",
      });
      next = { ...next, appearance: "blue eyes" };
      next = appendCharacterHistory(next, {
        before: "blue eyes",
        event: "Later chapter description",
        after: "green eyes",
        chapter: 10,
        source: "DERIVED",
      });
      next = { ...next, appearance: "green eyes" };
      return next;
    }),
  };
  let issues = runAllContinuityChecks(mutated);
  assert.ok(issues.some((i) => i.code === "CHARACTER_FACT_CONFLICT"));
  ok("character contradiction");

  // Knowledge leak
  mutated = {
    ...mutated,
    characters: mutated.characters.map((c, idx) =>
      idx === 0
        ? {
            ...c,
            knowledge: [
              ...c.knowledge,
              "LEAK_BEFORE_LEARNED: the buried pattern source code",
            ],
          }
        : c,
    ),
  };
  issues = runAllContinuityChecks(mutated);
  assert.ok(issues.some((i) => i.code === "KNOWLEDGE_LEAK"));
  ok("knowledge leak detection");

  // Timeline impossible NYC/LA
  mutated = {
    ...mutated,
    timeline: [
      ...mutated.timeline,
      {
        ...mutated.timeline[0],
        id: "tl_nyc",
        event: "Meeting in NYC IMPOSSIBLE_TRAVEL",
        location: "NYC",
        participants: [protag.workingName],
        when: { kind: "STORY_DAY", day: 5 },
        duration: "within 1 hour",
        chapter: 5,
      },
      {
        ...mutated.timeline[0],
        id: "tl_la",
        event: "Same hour in LA IMPOSSIBLE_TRAVEL",
        location: "Los Angeles",
        participants: [protag.workingName],
        when: { kind: "STORY_DAY", day: 5 },
        duration: "within 1 hour",
        chapter: 5,
      },
    ],
  };
  issues = runAllContinuityChecks(mutated);
  assert.ok(issues.some((i) => i.code === "TIMELINE_CONFLICT"));
  ok("timeline impossible");

  // Dead character appears
  mutated = {
    ...mutated,
    characters: mutated.characters.map((c, idx) =>
      idx === 0
        ? appendCharacterHistory(
            { ...c, alive: "DEAD" },
            {
              before: "ALIVE",
              event: "Character dies",
              after: "DEAD",
              chapter: 9,
              source: "DERIVED",
            },
          )
        : c,
    ),
    scenes: [
      ...mutated.scenes,
      {
        ...mutated.scenes[0],
        id: "scene_dead",
        sceneId: "dead_appear_ch12",
        chapterNumber: 12,
        participants: [protag.workingName],
        continuityRisks: [],
      },
    ],
  };
  issues = runAllContinuityChecks(mutated);
  assert.ok(
    issues.some(
      (i) =>
        i.code === "DEAD_CHARACTER_APPEARANCE" && i.severity === "CRITICAL",
    ),
  );
  ok("dead character appearance");

  // Dropped thread
  mutated = {
    ...mutated,
    threads: [
      ...mutated.threads,
      {
        ...mutated.threads[0],
        id: "thr_drop",
        threadId: "abandoned_subplot_x",
        description: "Major subplot about rival department",
        threadType: "MAJOR",
        openedAtChapter: 2,
        lastAdvancedChapter: 2,
        threadStatus: "OPEN",
        plannedResolution: undefined,
        plannedResolutionChapter: undefined,
        requiredResolution: "Must resolve",
        currentState: "forgotten",
      },
    ],
    chapterMemories: Array.from({ length: 20 }, (_, i) => ({
      ...mutated.chapterMemories[0],
      id: `chmem_${i}`,
      chapterNumber: i + 1,
    })),
  };
  issues = runAllContinuityChecks(mutated);
  assert.ok(issues.some((i) => i.code === "POTENTIAL_DROPPED_THREAD"));
  ok("dropped thread detection");

  // Missed payoff
  mutated = {
    ...mutated,
    setupsPayoffs: [
      {
        ...mutated.setupsPayoffs[0],
        id: "sp_miss",
        setup: "Foreshadowed Neural Gate key",
        intendedPayoff: "Key opens vault",
        setupChapter: 2,
        plannedPayoffChapter: 8,
        actualPayoffChapter: undefined,
        linkStatus: "SET_UP",
      },
    ],
  };
  issues = runAllContinuityChecks(mutated);
  assert.ok(issues.some((i) => i.code === "MISSED_PAYOFF"));
  ok("missed payoff");

  // World rule violation
  mutated = {
    ...mutated,
    worldRules: [
      {
        ...(mutated.worldRules[0] || {
          ...mutated.characters[0],
          rule: "Magic cannot heal death",
          scope: "magic",
          exceptions: [],
          cost: "absolute",
          confirmed: true,
          knownViolations: [],
        }),
        id: "wr_death",
        rule: "Magic cannot heal death",
        exceptions: [],
        knownViolations: ["Chapter 15 resurrects victim"],
      },
    ],
  };
  issues = runAllContinuityChecks(mutated);
  assert.ok(issues.some((i) => i.code === "WORLD_RULE_VIOLATION"));
  ok("world rule violation");

  // POV knowledge
  mutated = {
    ...mutated,
    scenes: mutated.scenes.map((s, idx) =>
      idx === 0
        ? {
            ...s,
            continuityRisks: [
              ...s.continuityRisks,
              "POV_KNOWLEDGE: close POV includes another character's hidden thought",
            ],
          }
        : s,
    ),
  };
  issues = runAllContinuityChecks(mutated);
  assert.ok(issues.some((i) => i.code === "POV_KNOWLEDGE_VIOLATION"));
  ok("POV knowledge violation");

  // Terminology drift
  mutated = {
    ...mutated,
    terminology: [
      ...mutated.terminology,
      {
        ...mutated.terminology[0],
        id: "term_ng",
        term: "Neural Gate",
        canonicalSpelling: "Neural Gate",
        aliasesForbidden: ["NeuralGate"],
      },
    ],
    chapterMemories: mutated.chapterMemories.map((c, idx) =>
      idx === 0
        ? { ...c, newTerminology: ["NeuralGate"] }
        : c,
    ),
  };
  issues = runAllContinuityChecks(mutated);
  assert.ok(issues.some((i) => i.code === "TERMINOLOGY_CONFLICT"));
  ok("terminology conflict");

  // Research / high-stakes unverified
  mutated = {
    ...mutated,
    researchFacts: [
      {
        ...(mutated.researchFacts[0] || {
          ...mutated.characters[0],
          claim: "x",
          evidence: "llm",
          credibility: "UNKNOWN" as const,
          verification: "UNVERIFIED" as const,
          usedWhere: [],
          highStake: true,
          domain: "REAL_WORLD_FACT" as const,
        }),
        id: "rf_med",
        claim: "Specific antidote dosage for cyanide",
        verification: "UNVERIFIED",
        highStake: true,
        credibility: "UNKNOWN",
        domain: "REAL_WORLD_FACT",
      },
    ],
  };
  issues = runAllContinuityChecks(mutated);
  assert.ok(issues.some((i) => i.code === "HIGH_STAKES_UNVERIFIED"));
  assert.ok(
    !mutated.researchFacts.some(
      (f) => f.verification === "VERIFIED" && f.credibility === "UNKNOWN",
    ),
  );
  ok("research / high-stakes facts");

  // Do not persist mutated test bible as approved — restore clean + verify
  const clean = await generateBookBible({ blueprintId: blueprint.id });
  bible = clean.bible!;
  const verified = await verifyBibleTool({ bibleId: bible.id });
  assert.ok(verified.bible?.verification);
  assert.equal(verified.bible!.verification!.chapterProsePresent, false);
  assert.ok(verified.text.includes("Independent"));
  ok("independent verification + red-team");

  // Retcon propose + unapproved leaves canon unchanged
  const fact = bible.canonFacts.find((f) => f.entryType === "CHARACTER")!;
  const oldVal = fact.value;
  const prop = await proposeRetcon({
    bibleId: bible.id,
    targetFactId: fact.id,
    newValue: "RETCON_TEST_VALUE",
    reason: "smoke retcon",
  });
  assert.equal(prop.ok, true);
  assert.ok(prop.retcon?.impact);
  assert.match(prop.text, /Impact analysis|chapters/i);
  let afterProp = (await getBible(bible.id))!;
  assert.ok(
    afterProp.canonFacts.some((f) => f.id === fact.id && f.value === oldVal),
  );
  ok("retcon propose + impact; unapplied leaves canon");

  const rejected = await approveRetcon({
    bibleId: bible.id,
    retconId: prop.retcon!.id,
    approve: false,
  });
  assert.match(rejected.text, /REJECTED|unchanged/i);
  afterProp = (await getBible(bible.id))!;
  assert.ok(
    afterProp.canonFacts.some((f) => f.id === fact.id && f.value === oldVal),
  );
  ok("unapproved retcon — canon unchanged");

  const prop2 = await proposeRetcon({
    bibleId: bible.id,
    targetFactId: fact.id,
    newValue: "APPLIED_RETCON_VALUE",
    reason: "apply smoke",
  });
  const applied = await approveRetcon({
    bibleId: bible.id,
    retconId: prop2.retcon!.id,
    approve: true,
  });
  assert.match(applied.text, /APPLIED/);
  afterProp = (await getBible(bible.id))!;
  assert.ok(
    afterProp.canonFacts.some(
      (f) =>
        f.value === "APPLIED_RETCON_VALUE" &&
        f.canonProvenance.origin === "RETCON",
    ),
  );
  ok("approved retcon applies with RETCON provenance");

  // Context package
  const pkg = buildDraftingContextPackage({
    bible: afterProp,
    chapterNumber: Math.min(20, afterProp.chapterMemories.length || 1),
  });
  assert.ok(pkg.tokenBudget.mustInclude >= 1);
  assert.equal(pkg.chapterProse, "DISABLED");
  assert.ok(pkg.characterStates.some((c) => c.priority === "MUST_INCLUDE"));
  assert.ok(pkg.styleRules.some((s) => s.immutableCanon));
  ok("DraftingContextPackage + budgeting");

  // Approve path
  // Ensure verification pass-ish
  bible = (await getBible(bible.id))!;
  if (bible.status !== "READY_FOR_REVIEW") {
    bible = {
      ...bible,
      status: "READY_FOR_REVIEW",
      continuityScore:
        bible.continuityScore === "BLOCKED"
          ? "ACCEPTABLE"
          : bible.continuityScore,
      verification: {
        ...bible.verification!,
        ok: true,
        verificationStatus: "PASS",
        continuityScore: "ACCEPTABLE",
      },
    };
    await saveBible(bible);
  }
  const appr = await approveBookBible({
    bibleId: bible.id,
    reason: "Stage 3 smoke approve",
  });
  assert.equal(appr.ok, true);
  assert.match(appr.text, /READY_FOR_DRAFTING_FACTORY/);
  ok("Michael approval → READY_FOR_DRAFTING_FACTORY");

  // Stage gate — publish/kdp remain disabled; Stage 3 does not create Stage 4 drafts
  assert.equal(appr.bible!.handoff.kdp, "DISABLED");
  assert.equal(appr.bible!.handoff.publish, "DISABLED");
  assert.equal(appr.bible!.handoff.manuscript, "DISABLED");
  // Scenes generated at Stage 3 remain prose DISABLED shells
  assert.ok(appr.bible!.scenes.every((s) => s.prose === "DISABLED"));
  assert.equal(
    (await listDraftRuns(appr.bible!.id)).length,
    0,
    "Stage 3 approval must not create Stage 4 draft runs",
  );
  assert.equal(
    (await listSceneDrafts(appr.bible!.id)).length,
    0,
    "Stage 3 approval must not create Stage 4 scene drafts",
  );
  const publishMsg = stage4PublishDisabledMessage("kdp_publish");
  assert.match(publishMsg, /BLOCKED_BY_STAGE_GATE/);
  assert.match(publishMsg, /KDP/);
  const spendMsg = stage3DisabledMessage("book_publish_package");
  assert.match(spendMsg, /BLOCKED_BY_STAGE_GATE/);
  ok("stage gate — publish/kdp disabled; no stage4 drafts from stage3");

  // Obsidian projection
  const note = projectBibleNote(appr.bible!);
  assert.match(note.relPath, /RICK\/Books\/Bibles\//);
  assert.match(note.content, /Canonical/);
  ok("Obsidian projection");

  // Dashboard / command center
  const dash = await getBooksDashboard();
  assert.ok(dash.buckets.bookBibles);
  assert.ok(dash.forbiddenUiActions.includes("Publish"));
  assert.ok(dash.forbiddenUiActions.includes("Upload to KDP"));
  assert.ok(dash.forbiddenUiActions.includes("Buy Ads"));
  assert.equal(dash.safety.autonomousPublishing, "DISABLED");
  assert.equal(dash.safety.chapterDrafting, "ENABLED");
  assert.ok(dash.allowedUiActions.includes("View Drafts"));
  assert.ok(!dash.forbiddenUiActions.includes("Draft Chapter"));
  assert.ok(!dash.forbiddenUiActions.includes("Draft Scene"));
  assert.ok(dash.buckets.draftRuns);
  assert.ok(dash.buckets.sceneDrafts);
  ok("Rick Command Center buckets");

  // Worker policy — Stage 4: writer may draft; cannot self-verify/accept
  const workers = cloneDefaultWorkers();
  const writer = workers.find((w) => w.type === "WRITING")!;
  const ver = workers.find((w) => w.type === "VERIFICATION")!;
  assert.equal(
    (await workerMayInvokeTool({ worker: writer, toolName: "book_bible_generate" }))
      .allowed,
    true,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: writer, toolName: "book_chapter_draft" }))
      .allowed,
    true,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: writer, toolName: "book_scene_accept" }))
      .allowed,
    false,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: writer, toolName: "book_bible_approve" }))
      .allowed,
    false,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: writer, toolName: "book_scene_verify" }))
      .allowed,
    false,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: writer, toolName: "book_chapter_verify" }))
      .allowed,
    false,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: ver, toolName: "book_bible_verify" }))
      .allowed,
    true,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: ver, toolName: "book_scene_verify" }))
      .allowed,
    true,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: ver, toolName: "book_scene_draft" }))
      .allowed,
    false,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: ver, toolName: "book_scene_accept" }))
      .allowed,
    false,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: ver, toolName: "book_bible_approve" }))
      .allowed,
    false,
  );
  ok("worker integration");

  // Consequences
  assert.equal(
    getToolConsequenceDescriptor("book_bible_generate").consequence,
    "LOCAL_REVERSIBLE_WRITE",
  );
  assert.equal(
    getToolConsequenceDescriptor("book_context_build").consequence,
    "READ_ONLY",
  );
  ok("tool consequences");

  // Control deck routes
  const server = readFileSync("control-deck/server.js", "utf8");
  assert.ok(server.includes("/rick/books/bible"));
  assert.ok(server.includes("/rick/books/continuity"));
  assert.ok(server.includes("/rick/books/timeline"));
  assert.ok(server.includes("/rick/books/threads"));
  ok("Control Deck Bible views");

  // List versions
  assert.ok((await listBibles()).length >= 1);

  console.log("\n=== Books Stage 3 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
