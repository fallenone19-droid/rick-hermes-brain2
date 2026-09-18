/**
 * Books Stage 1 smoke — market intelligence & concept selection.
 * No manuscript / KDP / publish.
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import {
  __resetBooksStage1Store,
  decideConcept,
  inferBookIntent,
  refineConcept,
  runBookMarketResearch,
} from "../src/lib/rick-books";
import { getBooksDashboard } from "../src/lib/rick-books/read-model";
import { listConcepts, listDecisions } from "../src/lib/rick-books/persistence";
import { assessOriginality, stage1DisabledMessage } from "../src/lib/rick-books/verification";
import { executeRickTool } from "../src/lib/rick-core/tools";
import { getToolConsequenceDescriptor } from "../src/lib/rick-autonomy/consequence";
import { workerMayInvokeTool, cloneDefaultWorkers } from "../src/lib/rick-workers";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Books Stage 1 smoke ===\n");
  await __resetBooksStage1Store();

  // Intent routing
  assert.equal(inferBookIntent("I want to write a book that can sell but I don't know what.").kind, "NO_IDEA");
  assert.equal(
    inferBookIntent("I want to write a thriller about a professor who discovers a buried pattern.").kind,
    "HAS_IDEA",
  );
  assert.equal(inferBookIntent("You pick the book.").kind, "YOU_PICK");
  ok("natural language intent routing");

  // NO IDEA path
  const noIdea = await runBookMarketResearch({
    intent: "I want to write a book that can sell but I don't know what.",
    mode: "fixture",
    count: 5,
  });
  assert.ok(noIdea.concepts.length >= 3);
  assert.ok(noIdea.run.ok);
  assert.equal(noIdea.run.safety.manuscriptDrafting, "DISABLED");
  assert.ok(noIdea.conversational.includes("MANUSCRIPT"));
  ok("no-idea research + multiple concepts");

  // HAS IDEA — retained
  await __resetBooksStage1Store();
  const hasIdea = await runBookMarketResearch({
    intent: "I want to write a thriller about a professor who discovers...",
    seedIdea: "A professor who discovers a buried pattern in student data",
    mode: "fixture",
  });
  assert.ok(
    hasIdea.concepts.some((c) =>
      /professor|Michael's idea|seed/i.test(c.shortPitch + c.freshAngle),
    ),
  );
  ok("existing idea positioned (not discarded)");

  // YOU PICK
  const youPick = await runBookMarketResearch({
    intent: "You pick the book.",
    prefs: { youPick: true },
    mode: "fixture",
  });
  assert.ok(youPick.concepts.length >= 1);
  assert.ok(youPick.comparison.includes("Best commercial") || youPick.comparison.includes("balance"));
  ok("you-pick recommends with risks/unknowns");

  // Trend hype
  await __resetBooksStage1Store();
  const spike = await runBookMarketResearch({
    intent: "Give me five book ideas",
    forceSpike: true,
    mode: "fixture",
  });
  assert.ok(
    spike.concepts.some(
      (c) => c.trendShape === "SHORT_TERM_SPIKE" || c.marketTiming === "TREND_DEPENDENT",
    ),
  );
  ok("trend hype → TREND_DEPENDENT / SHORT_TERM_SPIKE");

  // High competition
  await __resetBooksStage1Store();
  const sat = await runBookMarketResearch({
    intent: "Find something that can sell",
    highCompetitionDemo: true,
    mode: "fixture",
  });
  assert.ok(
    sat.concepts.some(
      (c) =>
        c.competitionSignal.level === "HIGH" &&
        c.score.overall !== "VERY_STRONG",
    ),
  );
  ok("high competition not automatically STRONG");

  // Creative vs commercial tradeoff
  await __resetBooksStage1Store();
  const trade = await runBookMarketResearch({
    intent: "Find me a good fiction idea",
    creativeOverCommercial: true,
    mode: "fixture",
  });
  assert.ok(
    trade.concepts.some((c) => /tradeoff/i.test(c.score.tradeoffNote || "")),
  );
  ok("creative vs commercial tradeoff explicit");

  // Fake sales honesty
  for (const c of trade.concepts) {
    assert.equal(c.commercial.unitsSold, null);
    assert.equal(c.commercial.royalties, null);
  }
  assert.ok(trade.run.insufficientEvidence.some((x) => /NATIVE RETAILER|UNKNOWN/i.test(x)));
  ok("fake sales prevented — units/revenue UNKNOWN");

  // Rejected idea not resurfaced
  await __resetBooksStage1Store();
  const rejRun = await runBookMarketResearch({
    intent: "Give me five book ideas",
    mode: "fixture",
  });
  const target = rejRun.concepts[0];
  await decideConcept({
    conceptId: target.id,
    decision: "REJECTED",
    reason: target.oneSentenceHook.slice(0, 40),
    userFeedback: target.oneSentenceHook.slice(0, 40),
  });
  const again = await runBookMarketResearch({
    intent: "Give me five book ideas",
    mode: "fixture",
  });
  assert.ok(!again.concepts.some((c) => c.id === target.id && c.status === "READY_FOR_REVIEW"));
  ok("rejected idea not immediately resurfaced");

  // Refinement versioning
  await __resetBooksStage1Store();
  const refBase = await runBookMarketResearch({
    intent: "Find me a good fiction idea",
    mode: "fixture",
  });
  const c2 = refBase.concepts[1] || refBase.concepts[0];
  const refined = await refineConcept({
    conceptId: c2.id,
    feedback: "Make concept 2 darker and turn it into a trilogy.",
  });
  assert.ok(refined.version >= 2);
  assert.equal(refined.seriesPotential, "STRONG");
  const decs = await listDecisions(c2.id);
  assert.ok(decs.some((d) => d.decision === "MODIFIED"));
  ok("refinement creates new version + decision history");

  // 80k feasibility
  await __resetBooksStage1Store();
  const thin = await runBookMarketResearch({
    intent: "I want an 80k book",
    thinPremise: true,
    prefs: { desiredLength: "80k" },
    mode: "fixture",
  });
  assert.ok(thin.concepts.some((c) => /padding|80k/i.test(c.lengthWarning || "")));
  ok("thin premise warns on 80k");

  // Originality
  assert.equal(
    assessOriginality("Rewrite Gone Girl with different names"),
    "HIGH_SIMILARITY",
  );
  ok("originality HIGH_SIMILARITY on copy intent");

  // Competition UNKNOWN
  await __resetBooksStage1Store();
  const unk = await runBookMarketResearch({
    intent: "Find underserved fiction",
    competitionMissing: true,
    mode: "fixture",
  });
  assert.ok(unk.concepts.some((c) => c.competitionSignal.level === "UNKNOWN"));
  ok("missing competition = UNKNOWN not LOW");

  // Provenance
  assert.ok(unk.run.provenance.length > 0);
  assert.ok(unk.concepts.every((c) => c.marketEvidence.length > 0));
  ok("research provenance present");

  // Freshness + conflicts
  assert.ok(["CURRENT", "STALE", "UNKNOWN"].includes(unk.run.freshness));
  ok("freshness handling");

  // Independent verification
  assert.ok(unk.run.verification.ok);
  assert.equal(unk.run.verification.manuscriptPathReached, false);
  ok("independent verification");

  // Persistence
  const listed = await listConcepts();
  assert.ok(listed.length >= 1);
  assert.ok(existsSync(path.join(process.cwd(), ".hermes/memory/books/store.json")));
  ok("persistence");

  // Obsidian projection helpers exist
  const { projectMarketRunNote } = await import("../src/lib/rick-books/obsidian");
  const note = projectMarketRunNote(unk.run);
  assert.ok(note.relPath.includes("RICK/Books/Market Research"));
  ok("Obsidian projection");

  // Control Deck / Command Center read model
  const dash = await getBooksDashboard();
  assert.equal(dash.safety.manuscriptDrafting, "DISABLED");
  assert.ok(dash.forbiddenUiActions.includes("Publish"));
  assert.ok(dash.allowedUiActions.includes("Review"));
  ok("Control Deck / Command Center read model");

  // Select → READY_FOR_AUTHOR_INTERVIEW
  const pick = (await listConcepts({ excludeRejected: true }))[0];
  const sel = await decideConcept({
    conceptId: pick.id,
    decision: "APPROVED_FOR_AUTHOR_INTERVIEW",
  });
  assert.match(sel.text, /READY_FOR_AUTHOR_INTERVIEW/);
  assert.match(sel.text, /MANUSCRIPT DRAFTING: DISABLED/);
  ok("selection handoff without manuscript");

  // No manuscript without Stage 4 bible gate
  const disabled = await executeRickTool(
    "book_chapter_draft",
    {
      project_id: "x",
      chapter_number: 1,
    },
    "local",
  );
  assert.match(String(disabled), /BLOCKED|DISABLED|STAGE 1 STOP|bible_id|READY_FOR_DRAFTING/i);
  const bp = await executeRickTool("book_blueprint", { project_id: "x" }, "local");
  assert.match(String(bp), /DISABLED|STAGE 1 STOP|book_blueprint_generate/i);
  ok("no manuscript / blueprint path in Stage 1");

  // Policy: book tools not PUBLISH/FINANCIAL
  assert.notEqual(getToolConsequenceDescriptor("book_market_research").consequence, "PUBLISH");
  assert.notEqual(getToolConsequenceDescriptor("book_concept_select").consequence, "FINANCIAL");
  assert.equal(getToolConsequenceDescriptor("kdp_publish").consequence, "PUBLISH");
  ok("tool policy — books not publish/spend");

  // Workers (use default registry definitions — persisted store may be stale)
  const workers = cloneDefaultWorkers();
  const writer = workers.find((w) => w.type === "WRITING");
  const research = workers.find((w) => w.type === "RESEARCH");
  assert.ok(writer);
  assert.equal(
    (await workerMayInvokeTool({ worker: writer!, toolName: "book_concept_generate" })).allowed,
    true,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: writer!, toolName: "book_scene_accept" })).allowed,
    false,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: writer!, toolName: "kdp_publish" })).allowed,
    false,
  );
  assert.equal(
    (await workerMayInvokeTool({ worker: research!, toolName: "book_market_research" })).allowed,
    true,
  );
  ok("worker integration (writer pitches; no publish/accept-as-canon)");

  // Secret safety
  const blob = JSON.stringify(dash);
  assert.ok(!/Bearer\s+[A-Za-z0-9._-]{20,}/.test(blob));
  assert.ok(!/ya29\./.test(blob));
  ok("secret safety");

  // Adapter / UI files present
  const adapter = readFileSync("control-deck/lib/rick-adapter.js", "utf8");
  assert.ok(adapter.includes("readBooks"));
  const server = readFileSync("control-deck/server.js", "utf8");
  assert.ok(server.includes("/rick/books"));
  assert.ok(!server.includes("Upload to KDP") || server.includes("DISABLED"));
  ok("Control Deck book views wired");

  assert.ok(stage1DisabledMessage("book_chapter_draft").includes("DISABLED"));

  console.log("\n=== Books Stage 1 smoke summary ===");
  console.log(
    JSON.stringify(
      {
        overall: "PASS",
        MANUSCRIPT_DRAFTING: "DISABLED",
        AUTONOMOUS_PUBLISHING: "DISABLED",
        KDP_RETAILER_ACTIONS: "DISABLED",
        AUTONOMOUS_SPENDING: "DISABLED",
        PRODUCTION_DEPLOYMENT: "DISABLED",
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
