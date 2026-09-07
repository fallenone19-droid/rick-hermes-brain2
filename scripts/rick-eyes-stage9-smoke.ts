/**
 * Rick Eyes Stage 9 — persistent research history smoke.
 * Run: npm run smoke:eyes-stage9
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  RESEARCH_RUN_SCHEMA_VERSION,
  assertSafeResearchRunId,
  createFileResearchRunRepository,
  createResearchPlan,
  deleteResearchRun,
  getResearchRun,
  listResearchRuns,
  loadStoredResearchRun,
  provenanceFingerprint,
  rebuildResearchIndex,
  researchStoreContainsSecret,
  runResearch,
  saveResearchRun,
  synthesizeFromClaims,
  writeAtomicFile,
} from "../src/lib/rick-research";
import type {
  ResearchClaim,
  ResearchEvidence,
  ResearchRun,
} from "../src/lib/rick-research";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

function emptyCard(): ResearchRun["card"] {
  return {
    niche: "test",
    dimensions: [],
    longTermScore: 5,
    longTermScoreBasis: {
      value: 0.5,
      basis: "HEURISTIC",
      explanation: "test",
    },
    recommendation: "test",
    confidence: "low",
    sources: [],
    warnings: [],
    createdAt: "2026-09-07T12:00:00.000Z",
  };
}

function makeFullRun(id: string, storeRoot: string): ResearchRun {
  void storeRoot;
  const searchEv: ResearchEvidence = {
    id: "evidence_search_a",
    runId: id,
    query: "etsy fees",
    title: "Search hit",
    sourceName: "example.com",
    sourceType: "web",
    url: "https://help.etsy.com/fees",
    dataKind: "LIVE",
    retrievedAt: "2026-09-07T12:00:00.000Z",
    excerpt: "Etsy listing fee $0.20",
    claims: [],
    metadata: { evidenceKind: "SEARCH_RESULT", searchProvider: "brave" },
  };
  const pageEv: ResearchEvidence = {
    id: "evidence_page_b",
    runId: id,
    query: "etsy fees",
    title: "Etsy fees",
    sourceName: "help.etsy.com",
    sourceType: "web",
    url: "https://help.etsy.com/fees",
    dataKind: "LIVE",
    retrievedAt: "2026-09-07T12:01:00.000Z",
    rawEvidence: "Etsy charges a listing fee of $0.20.",
    excerpt: "Etsy charges a listing fee of $0.20.",
    claims: [],
    metadata: {
      evidenceKind: "PAGE_CONTENT",
      discoveredFromEvidenceId: "evidence_search_a",
    },
  };
  const claim: ResearchClaim = {
    id: "claim_c",
    runId: id,
    text: "Etsy charges a listing fee of $0.20.",
    kind: "reported",
    evidenceIds: ["evidence_page_b"],
    category: "PRICE",
    sourceText: "Etsy charges a listing fee of $0.20.",
    truthStatus: "NOT_EVALUATED",
    extractionConfidence: {
      value: 0.9,
      basis: "HEURISTIC",
      explanation: "test",
    },
    createdAt: "2026-09-07T12:02:00.000Z",
  };
  const plan = createResearchPlan({
    goal: "Is an Etsy digital-download store worth investigating?",
    mode: "live",
    runId: id,
  });
  const syn = synthesizeFromClaims([claim], {
    runId: id,
    query: plan.goal,
    mode: "live",
    evidence: [searchEv, pageEv],
  });

  return {
    id,
    version: RESEARCH_RUN_SCHEMA_VERSION,
    question: plan.goal,
    originalRequest: plan.goal,
    mode: "live",
    status: "completed",
    createdAt: "2026-09-07T12:00:00.000Z",
    startedAt: "2026-09-07T12:00:00.000Z",
    completedAt: "2026-09-07T12:05:00.000Z",
    updatedAt: "2026-09-07T12:05:00.000Z",
    queries: ["etsy seller fees official"],
    executedQueries: [
      {
        id: "queryexec_1",
        planQueryId: plan.plannedQueries[0]?.id,
        query: "etsy seller fees official",
        capability: "GENERAL_WEB_SEARCH",
        sourceAdapter: "brave_search",
        startedAt: "2026-09-07T12:00:30.000Z",
        completedAt: "2026-09-07T12:00:40.000Z",
        status: "completed",
        resultEvidenceIds: ["evidence_search_a"],
        warning: plan.capabilityBindings.find((b) => b.desired === "ETSY_RESEARCH")
          ?.fallbackReason,
      },
    ],
    docs: [],
    signals: [],
    evidence: [searchEv, pageEv],
    sourceCredibilityAssessments: [
      {
        id: "assess_cred_1",
        evidenceId: "evidence_page_b",
        authority: { value: 0.8, basis: "HEURISTIC", explanation: "t" },
        topicalRelevance: { value: 0.8, basis: "HEURISTIC", explanation: "t" },
        freshness: { value: 0.7, basis: "HEURISTIC", explanation: "t" },
        independence: { value: 0.6, basis: "HEURISTIC", explanation: "t" },
        evidenceTransparency: { value: 0.7, basis: "HEURISTIC", explanation: "t" },
        commercialBiasRisk: { value: 0.4, basis: "HEURISTIC", explanation: "t" },
        overall: { value: 0.7, basis: "HEURISTIC", explanation: "t" },
        band: "HIGH",
        sourceClass: "PRIMARY_OFFICIAL",
        purpose: "PRICING",
        strengths: ["official"],
        weaknesses: [],
        warnings: [],
        assessedAt: "2026-09-07T12:03:00.000Z",
      },
    ],
    evidenceQualityAssessments: [
      {
        id: "assess_qual_1",
        evidenceId: "evidence_page_b",
        directness: { value: 0.8, basis: "HEURISTIC", explanation: "t" },
        specificity: { value: 0.8, basis: "HEURISTIC", explanation: "t" },
        completeness: { value: 0.6, basis: "HEURISTIC", explanation: "t" },
        verifiability: { value: 0.7, basis: "HEURISTIC", explanation: "t" },
        overall: { value: 0.7, basis: "HEURISTIC", explanation: "t" },
        band: "HIGH",
        purpose: "PRICING",
        strengths: ["fetched"],
        weaknesses: [],
        warnings: ["FETCHED_PAGE_NOT_AUTOMATICALLY_TRUE"],
        assessedAt: "2026-09-07T12:03:00.000Z",
      },
    ],
    extractedClaims: [claim],
    syntheses: [syn],
    researchPlan: plan,
    interpretations: [],
    conflicts: [],
    unknowns: plan.criticalUnknowns,
    warnings: ["test warning"],
    card: emptyCard(),
  };
}

async function main() {
  console.log("=== Rick Eyes Stage 9 persistence smoke ===\n");

  const storeRoot = await fs.mkdtemp(path.join(os.tmpdir(), "rick-eyes-s9-"));
  process.env.RICK_RESEARCH_STORE_ROOT = storeRoot;
  const repo = createFileResearchRunRepository(storeRoot);
  assert(!!repo.save && !!repo.getById, "Test 1: repository exists");

  const runId = "rr_stage9test_aaaa";
  const run = makeFullRun(runId, storeRoot);
  const saved = await saveResearchRun(run, storeRoot);
  assert(saved.id === runId, "Test 2: save ResearchRun");
  assert(saved.version === RESEARCH_RUN_SCHEMA_VERSION, "Test 10: schema version persisted");

  const loaded = await getResearchRun(runId, storeRoot);
  assert(!!loaded, "Test 3: get by ID");
  assert(
    (await getResearchRun("rr_does_not_exist_zzzz", storeRoot)) === null,
    "Test 4: missing ID → null",
  );

  // Restart simulation: new repository instance
  const repo2 = createFileResearchRunRepository(storeRoot);
  const reloaded = await repo2.getById(runId);
  assert(!!reloaded, "Test 79 CRITICAL: process restart load");
  assert(!!reloaded!.researchPlan, "Test 16/79: plan persists");
  assert((reloaded!.executedQueries?.length ?? 0) >= 1, "Test 17: executed queries persist");
  assert(reloaded!.evidence.length === 2, "Test 18: evidence persists");
  assert((reloaded!.sourceCredibilityAssessments?.length ?? 0) >= 1, "Test 19: credibility persists");
  assert((reloaded!.evidenceQualityAssessments?.length ?? 0) >= 1, "Test 20: quality persists");
  assert((reloaded!.extractedClaims?.length ?? 0) >= 1, "Test 21: claims persist");
  assert((reloaded!.syntheses?.length ?? 0) >= 1, "Test 22: syntheses persist");
  assert(reloaded!.unknowns.length >= 1, "Test 23: unknowns persist");
  assert(reloaded!.warnings.length >= 1, "Test 24: warnings persist");
  assert(reloaded!.mode === "live", "mode preserved");
  assert(reloaded!.status === "completed", "Test 33: completed run survives restart");

  // Provenance
  const page = reloaded!.evidence.find((e) => e.id === "evidence_page_b");
  assert(
    page?.metadata?.discoveredFromEvidenceId === "evidence_search_a",
    "Test 28/82 CRITICAL: search→page provenance round trip",
  );
  assert(
    reloaded!.extractedClaims![0]!.evidenceIds.includes("evidence_page_b"),
    "Test 29: claim→evidence provenance",
  );
  assert(
    reloaded!.syntheses![0]!.sourceEvidenceIds.includes("evidence_page_b") ||
      reloaded!.syntheses![0]!.statements.some((s) =>
        s.evidenceIds.includes("evidence_page_b"),
      ),
    "Test 30: synthesis→claim/evidence provenance",
  );
  assert(
    reloaded!.extractedClaims!.every(
      (c) => c.truthStatus === "NOT_EVALUATED" || c.truthStatus == null,
    ),
    "Test 31/65 CRITICAL: truthStatus remains NOT_EVALUATED",
  );
  assert(
    provenanceFingerprint(run) === provenanceFingerprint(reloaded!),
    "Test 62: round-trip provenance fingerprint",
  );

  // LIVE / FIXTURE round trip
  assert(
    reloaded!.evidence.every((e) => e.dataKind === "LIVE"),
    "Test 25: LIVE dataKind round trip",
  );
  const fixId = "rr_stage9fix_bbbb";
  const fixRun: ResearchRun = {
    ...makeFullRun(fixId, storeRoot),
    id: fixId,
    mode: "fixture",
    evidence: [
      {
        ...makeFullRun(fixId, storeRoot).evidence[0]!,
        id: "evidence_fix_1",
        dataKind: "FIXTURE",
        metadata: { evidenceKind: "PAGE_CONTENT" },
      },
    ],
    extractedClaims: [
      {
        id: "claim_fix",
        text: "Fixture claim",
        kind: "reported",
        evidenceIds: ["evidence_fix_1"],
        truthStatus: "NOT_EVALUATED",
        createdAt: "2026-09-07T12:00:00.000Z",
      },
    ],
    syntheses: [],
  };
  await saveResearchRun(fixRun, storeRoot);
  const fixLoaded = await getResearchRun(fixId, storeRoot);
  assert(fixLoaded?.mode === "fixture", "Test 27/80 CRITICAL: fixture mode round trip");
  assert(
    fixLoaded?.evidence[0]?.dataKind === "FIXTURE",
    "Test 26/80 CRITICAL: FIXTURE dataKind round trip",
  );

  // List / order / filter
  const ytId = "rr_stage9yt_cccc";
  await saveResearchRun(
    {
      ...makeFullRun(ytId, storeRoot),
      id: ytId,
      question: "YouTube niche research",
      originalRequest: "YouTube niche research",
      mode: "fixture",
      status: "partial",
      createdAt: "2026-09-06T12:00:00.000Z",
      updatedAt: "2026-09-06T12:00:00.000Z",
      evidence: [],
      extractedClaims: [],
      syntheses: [],
      researchPlan: undefined,
    },
    storeRoot,
  );
  const saasId = "rr_stage9saas_dddd";
  await saveResearchRun(
    {
      ...makeFullRun(saasId, storeRoot),
      id: saasId,
      question: "SaaS idea research",
      originalRequest: "SaaS idea research",
      mode: "live",
      status: "failed",
      createdAt: "2026-09-05T12:00:00.000Z",
      updatedAt: "2026-09-05T12:00:00.000Z",
      error: "GENERAL_WEB_SEARCH unavailable",
      evidence: [],
      extractedClaims: [],
      syntheses: [],
      researchPlan: undefined,
    },
    storeRoot,
  );

  const listed = await listResearchRuns({}, storeRoot);
  assert(listed.length >= 3, "Test 5: list summaries");
  assert(
    listed[0]!.updatedAt >= listed[1]!.updatedAt,
    "Test 6/71: deterministic ordering updatedAt DESC",
  );
  assert(
    (await listResearchRuns({ status: "failed" }, storeRoot)).every(
      (s) => s.status === "failed",
    ),
    "Test 7: filter by status",
  );
  assert(
    (await listResearchRuns({ mode: "fixture" }, storeRoot)).every(
      (s) => s.mode === "fixture",
    ),
    "Test 8: filter by mode",
  );
  assert(
    (await listResearchRuns({ text: "Etsy" }, storeRoot)).some((s) =>
      /etsy/i.test(s.goal ?? s.originalRequest ?? ""),
    ),
    "Test 9: text filter",
  );

  // Unknown version
  const badVerPath = path.join(storeRoot, "runs", "rr_badver_eeee.json");
  await writeAtomicFile(
    badVerPath,
    JSON.stringify({
      id: "rr_badver_eeee",
      version: 999,
      question: "x",
      mode: "live",
      status: "completed",
      createdAt: "2026-09-07T12:00:00.000Z",
      queries: [],
      docs: [],
      signals: [],
      evidence: [],
      interpretations: [],
      conflicts: [],
      unknowns: [],
      warnings: [],
      card: emptyCard(),
    }),
  );
  const badVer = await loadStoredResearchRun("rr_badver_eeee", storeRoot);
  assert(
    !badVer.ok && badVer.code === "UNSUPPORTED_RESEARCH_RUN_VERSION",
    "Test 11: unknown version rejected",
  );

  // Invalid enum
  const badModePath = path.join(storeRoot, "runs", "rr_badmode_ffff.json");
  await writeAtomicFile(
    badModePath,
    JSON.stringify({
      id: "rr_badmode_ffff",
      version: 1,
      question: "x",
      mode: "super_live",
      status: "completed",
      createdAt: "2026-09-07T12:00:00.000Z",
      queries: [],
      docs: [],
      signals: [],
      evidence: [],
      interpretations: [],
      conflicts: [],
      unknowns: [],
      warnings: [],
      card: emptyCard(),
    }),
  );
  const badMode = await loadStoredResearchRun("rr_badmode_ffff", storeRoot);
  assert(!badMode.ok, "Test 12/66 CRITICAL: invalid enum rejected");

  // createdAt / updatedAt
  const before = saved.createdAt;
  await new Promise((r) => setTimeout(r, 20));
  const updated = await saveResearchRun(
    { ...reloaded!, warnings: [...reloaded!.warnings, "touch"] },
    storeRoot,
  );
  assert(updated.createdAt === before, "Test 13: createdAt preserved");
  assert(updated.updatedAt! > before, "Test 14: updatedAt changes");
  assert(!!updated.completedAt, "Test 15: completedAt semantics");

  // Interrupted / running
  const runIdRunning = "rr_stage9run_gggg";
  await saveResearchRun(
    {
      ...makeFullRun(runIdRunning, storeRoot),
      id: runIdRunning,
      status: "running",
      completedAt: undefined,
      question: "mid-run research",
    },
    storeRoot,
  );
  const mid = await createFileResearchRunRepository(storeRoot).getById(
    runIdRunning,
  );
  assert(mid?.status === "running", "Test 32/85 CRITICAL: running survives restart");
  assert(!mid?.completedAt, "Test 85b: not converted to completed");

  // Failed / partial / no-results
  assert(!!(await getResearchRun(saasId, storeRoot)), "Test 34: failed run persists");
  assert(!!(await getResearchRun(ytId, storeRoot)), "Test 35: partial run persists");
  const noResId = "rr_stage9empty_hhhh";
  await saveResearchRun(
    {
      ...makeFullRun(noResId, storeRoot),
      id: noResId,
      status: "completed",
      question: "no results query",
      evidence: [],
      extractedClaims: [],
      syntheses: [],
      executedQueries: [
        {
          id: "qempty",
          query: "zzzzunlikely",
          capability: "GENERAL_WEB_SEARCH",
          startedAt: "2026-09-07T12:00:00.000Z",
          completedAt: "2026-09-07T12:00:01.000Z",
          status: "no_results",
          resultEvidenceIds: [],
        },
      ],
    },
    storeRoot,
  );
  assert(!!(await getResearchRun(noResId, storeRoot)), "Test 36: no-results run persists");

  // Corruption isolation
  const corruptPath = path.join(storeRoot, "runs", "rr_corrupt_iiii.json");
  await writeAtomicFile(corruptPath, "{not json");
  const listAfterCorrupt = await listResearchRuns({}, storeRoot);
  assert(
    listAfterCorrupt.some((s) => s.id === runId) &&
      listAfterCorrupt.some((s) => s.id === fixId),
    "Test 37/83 CRITICAL: malformed run isolated — others load",
  );
  const corruptLoad = await loadStoredResearchRun("rr_corrupt_iiii", storeRoot);
  assert(!corruptLoad.ok && corruptLoad.code === "CORRUPT", "Test 37b: corrupt reported");

  // Missing refs
  const missId = "rr_stage9miss_jjjj";
  await saveResearchRun(
    {
      ...makeFullRun(missId, storeRoot),
      id: missId,
      evidence: [],
      extractedClaims: [
        {
          id: "claim_orphan",
          text: "orphan",
          kind: "reported",
          evidenceIds: ["evidence_missing"],
          truthStatus: "NOT_EVALUATED",
          createdAt: "2026-09-07T12:00:00.000Z",
        },
      ],
      syntheses: [],
    },
    storeRoot,
  );
  const miss = await loadStoredResearchRun(missId, storeRoot);
  assert(
    miss.ok &&
      (miss.run.persistenceWarnings ?? []).some((w) =>
        /MISSING_EVIDENCE_REF/i.test(w),
      ),
    "Test 38: missing evidence reference detected",
  );

  // Path traversal
  try {
    assertSafeResearchRunId("../../escape");
    assert(false, "should throw");
  } catch (e) {
    assert(/UNSAFE_ID/i.test(String(e)), "Test 40/69 CRITICAL: path traversal blocked");
  }
  try {
    await saveResearchRun({ ...run, id: "../../escape" }, storeRoot);
    assert(false, "should throw");
  } catch (e) {
    assert(/UNSAFE_ID/i.test(String(e)), "Test 40b: save rejects traversal id");
  }

  // Secret scrubbing
  process.env.BRAVE_SEARCH_API_KEY = "TOP_SECRET_TEST_VALUE";
  const secretId = "rr_stage9sec_kkkk";
  await saveResearchRun(
    {
      ...makeFullRun(secretId, storeRoot),
      id: secretId,
      warnings: ["key was TOP_SECRET_TEST_VALUE in env"],
      metadata: { authorization: "TOP_SECRET_TEST_VALUE", note: "x" },
    },
    storeRoot,
  );
  assert(
    !(await researchStoreContainsSecret("TOP_SECRET_TEST_VALUE", storeRoot)),
    "Test 41/81 CRITICAL: secret not persisted",
  );
  const secLoaded = await getResearchRun(secretId, storeRoot);
  assert(
    !JSON.stringify(secLoaded).includes("TOP_SECRET_TEST_VALUE"),
    "Test 42: provider credentials not persisted",
  );

  // Index rebuild / drift
  await fs.writeFile(
    path.join(storeRoot, "index.json"),
    JSON.stringify({
      version: 1,
      updatedAt: "2020-01-01T00:00:00.000Z",
      runs: [{ id: runId, claimCount: 10, evidenceCount: 1, synthesisCount: 0, warningCount: 0, createdAt: "x", updatedAt: "x", status: "completed", mode: "live" }],
    }),
  );
  const rebuilt = await rebuildResearchIndex(storeRoot);
  const canon = rebuilt.find((s) => s.id === runId);
  assert(
    (canon?.claimCount ?? 0) === (reloaded!.extractedClaims?.length ?? 0),
    "Test 44/70: canonical run beats stale derived index",
  );
  assert(rebuilt.length >= 3, "Test 45: index rebuild works");

  // No auto-delete / no auto-reuse
  const countBefore = (await listResearchRuns({}, storeRoot)).length;
  await runResearch({
    question: "Brand new research unrelated",
    mode: "fixture",
    persist: true,
  });
  // New run must not inject old LIVE etsy evidence automatically — check new run evidence sources
  const newest = (await listResearchRuns({ text: "Brand new" }, storeRoot))[0];
  if (newest) {
    const nr = await getResearchRun(newest.id, storeRoot);
    assert(
      !(nr?.evidence ?? []).some((e) => e.id === "evidence_page_b"),
      "Test 47/84 CRITICAL: no automatic historical reuse",
    );
  }
  assert(
    (await listResearchRuns({}, storeRoot)).length >= countBefore,
    "Test 46: no auto-delete",
  );

  // Stored LIVE not converted to CACHED
  assert(
    (await getResearchRun(runId, storeRoot))!.evidence.every(
      (e) => e.dataKind === "LIVE",
    ),
    "Test 48/74: stored LIVE history not converted to CACHED",
  );

  // Raw evidence is data
  const scriptId = "rr_stage9html_llll";
  await saveResearchRun(
    {
      ...makeFullRun(scriptId, storeRoot),
      id: scriptId,
      evidence: [
        {
          id: "evidence_html",
          runId: scriptId,
          query: "q",
          sourceName: "x",
          sourceType: "web",
          dataKind: "LIVE",
          retrievedAt: "2026-09-07T12:00:00.000Z",
          rawEvidence: "<script>alert(1)</script>",
          claims: [],
        },
      ],
      extractedClaims: [],
      syntheses: [],
    },
    storeRoot,
  );
  const html = await getResearchRun(scriptId, storeRoot);
  assert(
    Boolean(html?.evidence[0]?.rawEvidence?.includes("<script>")),
    "Test 43: raw evidence safely stored as data",
  );

  // Timestamps / delete optional
  await deleteResearchRun(scriptId, storeRoot);
  assert((await getResearchRun(scriptId, storeRoot)) === null, "optional delete works");

  console.log("\n=== Rick Eyes Stage 9 smoke PASS ===");
  console.log(`store: ${storeRoot}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
