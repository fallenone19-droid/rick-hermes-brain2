/**
 * Rick Eyes Stage 1 capability audit — Research Data Contract.
 * Run: npm run audit:eyes-stage1
 */
import fs from "node:fs/promises";
import path from "node:path";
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
  normalizeResearchMode,
  normalizeResearchUnknown,
  normalizeRunStatus,
  normalizeSourceType,
  ResearchContractError,
  runResearch,
  scoreOpportunity,
  extractSignals,
  collectFromSources,
  sourcesForMode,
} from "../src/lib/rick-research";
import { nowIso, newResearchId } from "../src/lib/rick-research/ids";
import { createBookProject } from "../src/lib/rick-books/store";
import { runBookMarket } from "../src/lib/rick-books/opportunity";
import { createVideoProject } from "../src/lib/rick-video/store";
import { runVideoResearch } from "../src/lib/rick-video/research";
import {
  DATA_KINDS as DK,
  MODES as MD,
  RUN_STATUSES as RS,
  SOURCE_TYPES as ST,
} from "../src/lib/rick-research/normalize";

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

function throws(fn: () => void): boolean {
  try {
    fn();
    return false;
  } catch (err) {
    return err instanceof ResearchContractError;
  }
}

async function main() {
  console.log("=== Rick Eyes Stage 1 capability audit ===\n");

  // Modules on disk
  const root = path.join(process.cwd(), "src/lib/rick-research");
  for (const f of ["types.ts", "normalize.ts", "ids.ts", "pipeline.ts", "score.ts"]) {
    try {
      await fs.access(path.join(root, f));
      pass(`module ${f}`, "present");
    } catch {
      gap(`module ${f}`, "missing");
    }
  }

  // ResearchDataKind — all 8
  const requiredKinds = [
    "LIVE",
    "CACHED",
    "FIXTURE",
    "HEURISTIC",
    "ESTIMATE",
    "REPORTED_CLAIM",
    "INFERENCE",
    "UNKNOWN",
  ] as const;
  const missingKinds = requiredKinds.filter((k) => !(DK as readonly string[]).includes(k));
  if (missingKinds.length === 0) {
    pass("ResearchDataKind enum (8)", requiredKinds.join(", "));
  } else gap("ResearchDataKind enum (8)", `missing ${missingKinds.join(",")}`);

  // ResearchMode separate from DataKind
  if (
    MD.includes("live") &&
    MD.includes("fixture") &&
    MD.includes("mixed") &&
    !MD.includes("HEURISTIC" as never)
  ) {
    pass(
      "ResearchMode vs ResearchDataKind separated",
      `modes=${MD.join("|")} (run-level; kinds are UPPERCASE provenance)`,
    );
  } else gap("ResearchMode vs ResearchDataKind separated", JSON.stringify(MD));

  // Source types
  const needSrc = [
    "web",
    "api",
    "marketplace",
    "social",
    "news",
    "database",
    "user",
    "internal",
    "unknown",
  ];
  const missSrc = needSrc.filter((s) => !(ST as readonly string[]).includes(s));
  if (missSrc.length === 0) pass("ResearchSourceType", needSrc.join(", "));
  else gap("ResearchSourceType", `missing ${missSrc.join(",")}`);

  // Run statuses
  const needSt = ["planned", "running", "completed", "partial", "failed"];
  const missSt = needSt.filter((s) => !(RS as readonly string[]).includes(s));
  if (missSt.length === 0) pass("ResearchRunStatus (5)", needSt.join(", "));
  else gap("ResearchRunStatus (5)", `missing ${missSt.join(",")}`);

  const runId = newResearchId("rr");
  const query = "audit: AI coloring books";

  // ResearchEvidence LIVE
  const live = normalizeResearchEvidence({
    runId,
    query,
    dataKind: "LIVE",
    doc: {
      sourceId: "web_audit",
      title: "Audit live doc",
      url: "https://example.com/audit",
      text: "Demand increased for AI coloring books.",
      collectedAt: nowIso(),
      ok: true,
      dataKind: "LIVE",
    },
    source: {
      id: "web_audit",
      name: "Example",
      kind: "web",
      credibility: "medium",
      url: "https://example.com/audit",
      sourceType: "news",
    },
  });
  if (
    live.dataKind === "LIVE" &&
    live.retrievedAt &&
    live.sourceName &&
    live.query &&
    live.rawEvidence
  ) {
    pass("ResearchEvidence LIVE shape", `${live.id} retrievedAt=${live.retrievedAt}`);
  } else gap("ResearchEvidence LIVE shape", JSON.stringify(live).slice(0, 120));

  // FIXTURE
  const fix = normalizeResearchEvidence({
    runId,
    query,
    doc: {
      sourceId: "fixture_preschool_patterns",
      title: "Fixture",
      text: "fixture text",
      collectedAt: nowIso(),
      ok: true,
      dataKind: "FIXTURE",
    },
    source: {
      id: "fixture_preschool_patterns",
      name: "Fixture preschool",
      kind: "fixture",
      credibility: "medium",
    },
  });
  if (fix.dataKind === "FIXTURE") pass("FIXTURE evidence labeled", fix.id);
  else gap("FIXTURE evidence labeled", fix.dataKind);

  // Fixture cannot be LIVE
  if (
    throws(() => assertFixtureDataKind("LIVE", { sourceKind: "fixture" })) &&
    throws(() =>
      normalizeResearchEvidence({
        runId,
        query,
        dataKind: "LIVE",
        doc: {
          sourceId: "fixture_x",
          title: "x",
          text: "x",
          collectedAt: nowIso(),
          ok: true,
          dataKind: "LIVE",
        },
        source: {
          id: "fixture_x",
          name: "bad",
          kind: "fixture",
          credibility: "low",
        },
      }),
    )
  ) {
    pass("fixture cannot masquerade as LIVE", "ResearchContractError");
  } else gap("fixture cannot masquerade as LIVE", "guard failed");

  // UNKNOWN preserved
  const unk = normalizeResearchUnknown({
    question: "Average conversion rate?",
    reason: "No reliable live source supplied this metric.",
  });
  if (normalizeDataKind("UNKNOWN") === "UNKNOWN" && unk.reason) {
    pass("UNKNOWN first-class", unk.id);
  } else gap("UNKNOWN first-class", "lost");

  // EvidenceScore bounds + HEURISTIC
  const heur = heuristicScoreFromLegacy10(7.2);
  if (heur.basis === "HEURISTIC" && Math.abs(heur.value - 0.72) < 0.001) {
    pass("EvidenceScore HEURISTIC basis", `value=${heur.value}`);
  } else gap("EvidenceScore HEURISTIC basis", JSON.stringify(heur));

  if (
    throws(() => normalizeEvidenceScore({ value: -0.1, basis: "HEURISTIC" })) &&
    throws(() => normalizeEvidenceScore({ value: 1.1, basis: "HEURISTIC" }))
  ) {
    pass("EvidenceScore range 0–1 enforced", "rejects <0 and >1");
  } else gap("EvidenceScore range 0–1 enforced", "bounds not enforced");

  // Claims
  const reported = normalizeResearchClaim({
    text: "Demand increased.",
    kind: "reported",
    evidenceIds: [live.id],
    confidence: { value: 0.8, basis: "REPORTED_CLAIM" },
  });
  const inferred = normalizeResearchClaim({
    text: "Opportunity may be promising.",
    kind: "inferred",
    evidenceIds: [live.id, fix.id],
  });
  if (reported.evidenceIds.includes(live.id) && inferred.evidenceIds.length === 2) {
    pass("claims retain evidenceIds", `reported=${reported.id} inferred=${inferred.id}`);
  } else gap("claims retain evidenceIds", "detached");

  if (throws(() =>
    normalizeResearchClaim({
      text: "orphan",
      kind: "reported",
      evidenceIds: [],
    }),
  )) {
    pass("claims cannot detach from evidence", "empty evidenceIds rejected");
  } else gap("claims cannot detach from evidence", "empty allowed");

  // Interpretation vs raw
  const interp = normalizeResearchInterpretation({
    text: "Competition appears high.",
    evidenceIds: [live.id],
    confidence: { value: 0.55, basis: "INFERENCE" },
  });
  if (
    interp.dataKind === "INFERENCE" &&
    live.rawEvidence &&
    !("rawEvidence" in interp)
  ) {
    pass("raw evidence vs interpretation separated", "INFERENCE has no rawEvidence");
  } else gap("raw evidence vs interpretation separated", "collapsed");

  // Conflict contract (Stage 1 shape; Stage 12 maps unresolved → UNRESOLVED)
  const conflict = normalizeResearchConflict({
    claimAId: reported.id,
    claimBId: inferred.id,
    description: "Demand up vs uncertain opportunity",
    status: "unresolved",
  });
  if (
    conflict.status === "unresolved" ||
    conflict.status === "UNRESOLVED"
  ) {
    pass("ResearchConflict contract (no engine)", conflict.id);
  } else gap("ResearchConflict contract (no engine)", "missing");

  // CollectedDoc → normalize
  const sources = sourcesForMode("fixture");
  const docs = await collectFromSources(sources, {});
  const mapped = docs
    .filter((d) => d.ok)
    .map((doc) =>
      normalizeResearchEvidence({
        runId,
        query,
        doc,
        source: sources.find((s) => s.id === doc.sourceId),
      }),
    );
  if (mapped.length >= 1 && mapped.every((e) => e.dataKind === "FIXTURE")) {
    pass("CollectedDoc → ResearchEvidence normalize", `${mapped.length} FIXTURE rows`);
  } else gap("CollectedDoc → ResearchEvidence normalize", `n=${mapped.length}`);

  // Pipeline run fields
  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  const runOk =
    run.status &&
    run.createdAt &&
    run.queries?.length >= 1 &&
    run.evidence?.length >= 1 &&
    run.interpretations?.length >= 1 &&
    run.unknowns?.length >= 1 &&
    Array.isArray(run.conflicts) &&
    run.docs?.length >= 1 &&
    run.card?.dimensions?.length === 8;
  if (runOk) {
    pass(
      "ResearchRun Stage 1 fields",
      `status=${run.status} evidence=${run.evidence.length} unknowns=${run.unknowns.length}`,
    );
  } else gap("ResearchRun Stage 1 fields", JSON.stringify({ status: run.status }).slice(0, 80));

  run.conflicts.push(conflict);
  if (run.conflicts.length === 1) pass("conflicts persist on run", "1 conflict attached");
  else gap("conflicts persist on run", String(run.conflicts.length));

  // Heuristic on scores
  if (
    run.card.longTermScoreBasis.basis === "HEURISTIC" &&
    run.card.dimensions.every((d) => d.basis === "HEURISTIC" && d.normalized.basis === "HEURISTIC")
  ) {
    pass("scores carry HEURISTIC basis", `longTerm=${run.card.longTermScoreBasis.value}`);
  } else gap("scores carry HEURISTIC basis", "missing basis");

  // LIVE requirements prep
  if (
    throws(() =>
      assertLiveEvidenceRequirements({
        dataKind: "LIVE",
        retrievedAt: "",
        sourceName: "x",
        sourceType: "web",
        query: "q",
      }),
    ) &&
    throws(() =>
      assertLiveEvidenceRequirements({
        dataKind: "LIVE",
        retrievedAt: nowIso(),
        sourceName: "x",
        sourceType: "web",
        query: "q",
        // no url, no metadata
      }),
    )
  ) {
    pass("LIVE evidence requirements prepared", "retrievedAt/url-or-api enforced");
  } else gap("LIVE evidence requirements prepared", "guards weak");

  // Timestamps ISO
  const isoOk =
    /^\d{4}-\d{2}-\d{2}T/.test(run.createdAt) &&
    run.evidence.every((e) => /^\d{4}-\d{2}-\d{2}T/.test(e.retrievedAt));
  if (isoOk) pass("ISO-8601 timestamps", "createdAt + retrievedAt");
  else gap("ISO-8601 timestamps", run.createdAt);

  // IDs
  if (
    run.id.startsWith("rr_") &&
    run.evidence.every((e) => e.id.startsWith("evidence_"))
  ) {
    pass("stable ID prefixes", `run=${run.id}`);
  } else gap("stable ID prefixes", run.id);

  // DoD five facts
  const five =
    live.dataKind === "LIVE" &&
    reported.kind === "reported" &&
    unk.question.length > 0 &&
    interp.dataKind === "INFERENCE" &&
    heur.basis === "HEURISTIC";
  if (five) {
    pass(
      "DoD: LIVE + REPORTED + UNKNOWN + INFERENCE + HEURISTIC distinct",
      "five concepts do not collapse",
    );
  } else gap("DoD: five concepts distinct", "collapsed");

  // Book / video
  let book = createBookProject({ seedIdea: "audit robot bedtime", lane: "books" });
  book = {
    ...book,
    discovery: [
      { questionId: "audience", question: "a", answer: "kids" },
      { questionId: "promise", question: "p", answer: "calm" },
      { questionId: "format", question: "f", answer: "picture" },
    ],
  };
  book = await runBookMarket(book, { mode: "fixture" });
  if (book.marketSummary && /LONG TERM SCORE:/i.test(book.marketSummary)) {
    pass("book consumer still runs", "runBookMarket fixture OK");
  } else gap("book consumer still runs", "failed");

  let video = createVideoProject({ seedIdea: "audit robot shorts", lane: "videos" });
  video = {
    ...video,
    discovery: [
      { questionId: "audience", question: "a", answer: "kids" },
      { questionId: "channel", question: "c", answer: "yt" },
      { questionId: "series", question: "s", answer: "yes" },
    ],
  };
  video = await runVideoResearch(video, { mode: "fixture" });
  if (video.researchSummary && /LONG TERM SCORE:/i.test(video.researchSummary)) {
    pass("video consumer still runs", "runVideoResearch fixture OK");
  } else gap("video consumer still runs", "failed");

  // Eyes Stage 3+ Brave adapter (may exist after Stage 3 ships)
  const stage3Files = [
    "adapters/brave-search.ts",
    "execute-search.ts",
    "live-search.ts",
    "serp.ts",
  ];
  const presentStage3: string[] = [];
  for (const f of stage3Files) {
    try {
      await fs.access(path.join(root, f));
      presentStage3.push(f);
    } catch {
      /* absent ok for Stage 1-only eras */
    }
  }
  if (
    presentStage3.includes("adapters/brave-search.ts") &&
    presentStage3.includes("execute-search.ts")
  ) {
    pass("Stage 3 Brave modules (post-Stage-3)", presentStage3.join(","));
  } else if (presentStage3.length === 0) {
    pass("Stage 3 live-search not started", "no live-search modules (Stage 2 registry OK)");
  } else {
    partial("Stage 3 modules", `unexpected: ${presentStage3.join(",")}`);
  }

  // Docs
  try {
    await fs.access(path.join(process.cwd(), "RICK_EYES_STAGE_1_REPORT.md"));
    pass("Stage 1 report present", "RICK_EYES_STAGE_1_REPORT.md");
  } catch {
    gap("Stage 1 report present", "missing");
  }

  // Enum normalizers reject garbage
  if (
    throws(() => normalizeResearchMode("heuristic")) &&
    throws(() => normalizeDataKind("live")) &&
    throws(() => normalizeSourceType("ftp")) &&
    throws(() => normalizeRunStatus("done"))
  ) {
    pass("enum normalizers reject invalid", "mode/kind/sourceType/status");
  } else gap("enum normalizers reject invalid", "too permissive");

  // scoreOpportunity attaches basis without formula rewrite path check
  const signals = extractSignals(docs);
  const scored = scoreOpportunity({
    niche: "audit niche",
    signals,
    sources,
  });
  if (scored.longTermScoreBasis.basis === "HEURISTIC") {
    pass("scoreOpportunity attaches HEURISTIC", String(scored.longTermScore));
  } else gap("scoreOpportunity attaches HEURISTIC", "missing");

  const counts = {
    PASS: rows.filter((r) => r.status === "PASS").length,
    PARTIAL: rows.filter((r) => r.status === "PARTIAL").length,
    GAP: rows.filter((r) => r.status === "GAP").length,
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
