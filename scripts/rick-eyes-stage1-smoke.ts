/**
 * Rick Eyes Stage 1 — Research Data Contract smoke.
 * Run: npm run smoke:eyes-stage1
 */
import {
  assertFixtureDataKind,
  assertLiveEvidenceRequirements,
  heuristicScoreFromLegacy10,
  normalizeDataKind,
  normalizeEvidenceScore,
  normalizeResearchClaim,
  normalizeResearchConflict,
  normalizeResearchEvidence,
  normalizeResearchInterpretation,
  normalizeResearchUnknown,
  normalizeRunStatus,
  ResearchContractError,
  runResearch,
} from "../src/lib/rick-research";
import { nowIso, newResearchId } from "../src/lib/rick-research/ids";
import type { ResearchRunStatus } from "../src/lib/rick-research/types";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

function expectThrow(fn: () => void, msg: string) {
  try {
    fn();
    throw new Error(`FAIL: expected throw — ${msg}`);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("FAIL: expected throw")) {
      throw err;
    }
    assert(err instanceof ResearchContractError, `${msg} (${(err as Error).name})`);
  }
}

async function main() {
  console.log("=== Rick Eyes Stage 1 contract smoke ===\n");
  const runId = newResearchId("rr");
  const query = "AI coloring books demand?";

  // Test 1 — LIVE evidence accepts valid live metadata
  const liveEv = normalizeResearchEvidence({
    runId,
    query,
    dataKind: "LIVE",
    doc: {
      sourceId: "web_example",
      title: "Example live page",
      url: "https://example.com/coloring-books",
      text: "Searches for AI coloring books increased this quarter.",
      collectedAt: nowIso(),
      ok: true,
      dataKind: "LIVE",
    },
    source: {
      id: "web_example",
      name: "Example News",
      kind: "web",
      credibility: "medium",
      url: "https://example.com/coloring-books",
      sourceType: "news",
    },
  });
  assert(liveEv.dataKind === "LIVE", "Test 1: LIVE evidence accepts valid metadata");
  assert(Boolean(liveEv.retrievedAt && liveEv.sourceName && liveEv.query), "Test 1: LIVE has retrievedAt/source/query");
  assertLiveEvidenceRequirements(liveEv);

  // Test 2 — FIXTURE labeled
  const fixtureEv = normalizeResearchEvidence({
    runId,
    query,
    doc: {
      sourceId: "fixture_preschool_patterns",
      title: "Fixture notes",
      text: "Fixture demand patterns for preschool stories.",
      collectedAt: nowIso(),
      ok: true,
      dataKind: "FIXTURE",
    },
    source: {
      id: "fixture_preschool_patterns",
      name: "Fixture: preschool",
      kind: "fixture",
      credibility: "medium",
      notes: "authority: fixture",
    },
  });
  assert(fixtureEv.dataKind === "FIXTURE", "Test 2: FIXTURE evidence clearly labeled");

  // Test 3 — fixture cannot masquerade as LIVE
  expectThrow(() => {
    assertFixtureDataKind("LIVE", { sourceKind: "fixture" });
  }, "Test 3: fixture→LIVE blocked");
  expectThrow(() => {
    normalizeResearchEvidence({
      runId,
      query,
      dataKind: "LIVE",
      doc: {
        sourceId: "fixture_x",
        title: "bad",
        text: "x",
        collectedAt: nowIso(),
        ok: true,
        dataKind: "LIVE",
      },
      source: {
        id: "fixture_x",
        name: "Fixture bad",
        kind: "fixture",
        credibility: "low",
      },
    });
  }, "Test 3: normalize rejects fixture labeled LIVE");

  // Test 4 — UNKNOWN remains UNKNOWN
  const unk = normalizeResearchUnknown({
    question: "Average monthly revenue?",
    reason: "No reliable evidence available.",
  });
  assert(unk.question.includes("revenue"), "Test 4: UNKNOWN question preserved");
  assert(unk.reason.length > 0, "Test 4: UNKNOWN reason preserved");
  const unkKind = normalizeDataKind("UNKNOWN");
  assert(unkKind === "UNKNOWN", "Test 4: UNKNOWN data kind stays UNKNOWN");

  // Test 5 — HEURISTIC score carries basis
  const heur = heuristicScoreFromLegacy10(7.2, "Existing long-term opportunity scoring formula");
  assert(heur.basis === "HEURISTIC", "Test 5: HEURISTIC basis");
  assert(Math.abs(heur.value - 0.72) < 0.001, "Test 5: 7.2/10 → 0.72");

  // Test 6 — score < 0 fails
  expectThrow(
    () => normalizeEvidenceScore({ value: -0.01, basis: "HEURISTIC" }),
    "Test 6: score below 0 fails",
  );

  // Test 7 — score > 1 fails
  expectThrow(
    () => normalizeEvidenceScore({ value: 1.01, basis: "HEURISTIC" }),
    "Test 7: score above 1 fails",
  );

  // Test 8 — reported claim retains evidence ID
  const reported = normalizeResearchClaim({
    text: "A live source reported that demand increased.",
    kind: "reported",
    evidenceIds: [liveEv.id],
    confidence: { value: 0.7, basis: "REPORTED_CLAIM" },
  });
  assert(reported.evidenceIds.includes(liveEv.id), "Test 8: reported claim retains evidence ID");
  assert(reported.kind === "reported", "Test 8: kind=reported");

  // Test 9 — inference retains supporting evidence IDs
  const inferred = normalizeResearchClaim({
    text: "Opportunity may be promising given demand signals.",
    kind: "inferred",
    evidenceIds: [liveEv.id, fixtureEv.id],
  });
  assert(inferred.evidenceIds.length === 2, "Test 9: inference retains evidence IDs");

  // Test 10 — raw vs interpretation separate
  const interp = normalizeResearchInterpretation({
    text: "Competition appears high.",
    evidenceIds: [liveEv.id],
    confidence: { value: 0.6, basis: "INFERENCE" },
  });
  assert(interp.dataKind === "INFERENCE", "Test 10: interpretation is INFERENCE");
  assert(liveEv.rawEvidence != null, "Test 10: rawEvidence on evidence object");
  assert(
    !("rawEvidence" in interp) || (interp as { rawEvidence?: string }).rawEvidence == null,
    "Test 10: interpretation has no rawEvidence field",
  );

  // Test 11 — run statuses
  const statuses: ResearchRunStatus[] = [
    "planned",
    "running",
    "completed",
    "partial",
    "failed",
  ];
  for (const s of statuses) {
    assert(normalizeRunStatus(s) === s, `Test 11: status ${s}`);
  }

  // Test 12 — conflicts persist on a run shape
  const conflict = normalizeResearchConflict({
    claimAId: reported.id,
    claimBId: inferred.id,
    description: "Demand up vs opportunity uncertain",
    status: "unresolved",
  });
  const runWithConflict = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  runWithConflict.conflicts.push(conflict);
  assert(runWithConflict.conflicts.length === 1, "Test 12: conflicts persist on run");

  // Test 13 — unknowns persist
  assert(runWithConflict.unknowns.length >= 1, "Test 13: unknowns persist on run");
  assert(
    runWithConflict.unknowns.every((u) => u.reason.length > 0),
    "Test 13: unknown reasons present",
  );

  // Test 14 — Phase 2 fixture smoke path still works via runResearch
  assert(runWithConflict.docs.length >= 1, "Test 14: fixture docs collected");
  assert(runWithConflict.card.dimensions.length === 8, "Test 14: 8 dimensions");
  assert(
    runWithConflict.evidence.every((e) => e.dataKind === "FIXTURE"),
    "Test 14: fixture run evidence is FIXTURE",
  );
  assert(
    runWithConflict.card.longTermScoreBasis.basis === "HEURISTIC",
    "Test 14: long-term basis HEURISTIC",
  );
  assert(
    runWithConflict.card.dimensions.every((d) => d.basis === "HEURISTIC"),
    "Test 14: dimension basis HEURISTIC",
  );

  // Definition-of-done demo objects (Examples A–E)
  console.log("\n--- Example A FIXTURE ---");
  console.log(`Evidence ${fixtureEv.id}\nDataKind: ${fixtureEv.dataKind}`);
  console.log("\n--- Example B LIVE-compatible (constructed, not fetched) ---");
  console.log(
    `Evidence ${liveEv.id}\nDataKind: ${liveEv.dataKind}\nretrievedAt: ${liveEv.retrievedAt}\nsource: ${liveEv.sourceName}`,
  );
  console.log("\n--- Example C HEURISTIC score ---");
  console.log(`Demand score: ${heur.value}\nBasis: ${heur.basis}`);
  console.log("\n--- Example D UNKNOWN ---");
  console.log(`${unk.question}\nUNKNOWN\nReason: ${unk.reason}`);
  console.log("\n--- Example E INFERENCE ---");
  console.log(
    `Interpretation: ${interp.text}\nKind: ${interp.dataKind}\nSupported by: ${interp.evidenceIds.join(", ")}`,
  );

  // Five facts must not collapse
  assert(liveEv.dataKind === "LIVE", "DoD: LIVE evidence separate");
  assert(reported.kind === "reported", "DoD: REPORTED claim separate");
  assert(unkKind === "UNKNOWN", "DoD: UNKNOWN separate");
  assert(interp.dataKind === "INFERENCE", "DoD: INFERENCE separate");
  assert(heur.basis === "HEURISTIC", "DoD: HEURISTIC score separate");

  // Test 15 — book/video consumers still compile and run
  const { createBookProject } = await import("../src/lib/rick-books/store");
  const { runBookMarket } = await import("../src/lib/rick-books/opportunity");
  const { createVideoProject } = await import("../src/lib/rick-video/store");
  const { runVideoResearch } = await import("../src/lib/rick-video/research");
  let book = createBookProject({ seedIdea: "robot bedtime stories", lane: "books" });
  book = {
    ...book,
    discovery: [
      { questionId: "audience", question: "audience", answer: "preschool" },
      { questionId: "promise", question: "promise", answer: "calm nights" },
      { questionId: "format", question: "format", answer: "picture book" },
    ],
  };
  book = await runBookMarket(book, { mode: "fixture" });
  assert(
    Boolean(book.marketSummary && /LONG TERM SCORE:/i.test(book.marketSummary)),
    "Test 15: book market research runs",
  );

  let video = createVideoProject({ seedIdea: "robot story shorts", lane: "videos" });
  video = {
    ...video,
    discovery: [
      { questionId: "audience", question: "audience", answer: "kids" },
      { questionId: "channel", question: "channel", answer: "YouTube kids-safe" },
      { questionId: "series", question: "series", answer: "yes" },
    ],
  };
  video = await runVideoResearch(video, { mode: "fixture" });
  assert(
    Boolean(video.researchSummary && /LONG TERM SCORE:/i.test(video.researchSummary)),
    "Test 15: video research runs",
  );

  console.log("\n=== Rick Eyes Stage 1 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
