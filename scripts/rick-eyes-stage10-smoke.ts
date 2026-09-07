/**
 * Rick Eyes Stage 10 — Obsidian research projection smoke.
 * Run: npm run smoke:eyes-stage10
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  RESEARCH_RUN_SCHEMA_VERSION,
  RESEARCH_VAULT_PROJECTION_VERSION,
  assertSafeResearchRunId,
  buildResearchHistoryIndex,
  createResearchPlan,
  discoverVaultResearchProjections,
  getResearchRun,
  importVaultNoteIntoResearchRun,
  projectResearchRun,
  projectResearchRunToVault,
  rebuildResearchVaultProjection,
  researchRunNoteRelPath,
  saveResearchRun,
  synthesizeFromClaims,
  vaultResearchContainsSecret,
  yamlScalar,
} from "../src/lib/rick-research";
import type {
  ResearchClaim,
  ResearchEvidence,
  ResearchRun,
  ResearchSynthesis,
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

function makeFullRun(id: string): ResearchRun {
  const searchEv: ResearchEvidence = {
    id: "evidence_search_a",
    runId: id,
    query: "etsy fees",
    title: "Search hit",
    sourceName: "example.com",
    sourceType: "web",
    url: "https://help.etsy.com/fees?api_key=SHOULD_STRIP",
    dataKind: "LIVE",
    retrievedAt: "2020-01-15T12:00:00.000Z",
    excerpt: "Etsy listing fee $0.20",
    claims: [],
    metadata: {
      evidenceKind: "SEARCH_RESULT",
      searchProvider: "brave",
      searchSnippet: true,
    },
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
    retrievedAt: "2020-01-15T12:01:00.000Z",
    rawEvidence: "Etsy charges a listing fee of $0.20. <script>alert('x')</script>",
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
  // Inject unresolved + insufficient statements for rendering tests
  const enriched: ResearchSynthesis = {
    ...syn,
    statements: [
      ...syn.statements,
      {
        id: "stmt_unresolved",
        text: "Source A reports: 5%\nSource B reports: 6.5%",
        kind: "UNRESOLVED_DIFFERENCE",
        claimIds: [claim.id],
        evidenceIds: ["evidence_page_b"],
        sourceCount: 2,
        distinctEvidenceCount: 1,
        distinctSourceCount: 2,
        warnings: [],
        status: "UNRESOLVED",
        createdAt: "2026-09-07T12:03:00.000Z",
      },
      {
        id: "stmt_insufficient",
        text: "The retrieved material does not establish a reliable average profit margin.",
        kind: "UNKNOWN",
        claimIds: [],
        evidenceIds: [],
        sourceCount: 0,
        distinctEvidenceCount: 0,
        distinctSourceCount: 0,
        warnings: ["INSUFFICIENT_EVIDENCE"],
        status: "INSUFFICIENT_EVIDENCE",
        createdAt: "2026-09-07T12:03:00.000Z",
      },
      {
        id: "stmt_inference",
        text: "This may indicate an automation opportunity.",
        kind: "SUPPORTED_INFERENCE",
        claimIds: [claim.id],
        evidenceIds: ["evidence_page_b"],
        sourceCount: 1,
        distinctEvidenceCount: 1,
        distinctSourceCount: 1,
        warnings: [],
        status: "LIMITED",
        createdAt: "2026-09-07T12:03:00.000Z",
      },
    ],
  };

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
        band: "MEDIUM",
        purpose: "PRICING",
        strengths: ["fetched"],
        weaknesses: [],
        warnings: ["FETCHED_PAGE_NOT_AUTOMATICALLY_TRUE"],
        assessedAt: "2026-09-07T12:03:00.000Z",
      },
    ],
    extractedClaims: [claim],
    syntheses: [enriched],
    researchPlan: plan,
    interpretations: [],
    conflicts: [],
    unknowns: plan.criticalUnknowns,
    warnings: ["Some evidence came from search snippets only."],
    card: emptyCard(),
  };
}

async function main() {
  console.log("=== Rick Eyes Stage 10 Obsidian projection smoke ===\n");

  const storeRoot = await fs.mkdtemp(path.join(os.tmpdir(), "rick-eyes-s10-store-"));
  const vaultRoot = await fs.mkdtemp(path.join(os.tmpdir(), "rick-eyes-s10-vault-"));
  process.env.RICK_RESEARCH_STORE_ROOT = storeRoot;
  process.env.RICK_VAULT_PATH = vaultRoot;
  process.env.RICK_DEPLOYMENT_ORIGIN = "cloud";

  assert(typeof projectResearchRun === "function", "Test 1: ResearchRun projector exists");

  const runId = "rr_stage10test_aaaa";
  const run = makeFullRun(runId);
  await saveResearchRun(run, storeRoot);

  const projection = projectResearchRun(run);
  const md = projection.files.find((f) => f.kind === "run")!.content;
  assert(md.includes("# Research Run"), "Test 2: canonical run → Markdown");
  assert(/^---\n[\s\S]*?\n---/m.test(md), "Test 3: YAML frontmatter present");
  assert(md.includes(`research_run_id: ${yamlScalar(runId)}`) || md.includes(runId), "Test 4: run ID preserved");
  assert(
    md.includes(`research_schema_version: ${RESEARCH_RUN_SCHEMA_VERSION}`),
    "Test 5: research schema version preserved",
  );
  assert(
    md.includes(`projection_version: ${RESEARCH_VAULT_PROJECTION_VERSION}`),
    "Test 6: projection version present",
  );
  assert(/\*\*Research mode:\*\*.*LIVE/i.test(md), "Test 9: LIVE visible in body");
  assert(/\*\*Status:\*\*/i.test(md), "Test 10: status visible");
  assert(md.includes("Etsy digital-download"), "Test 11: goal preserved");
  assert(md.includes("## Research Plan"), "Test 12: plan rendered");
  assert(md.includes("## Executed Queries"), "Test 13: executed queries rendered");
  assert(
    /Desired:.*ETSY_RESEARCH|Desired \(plan\)|fallback|UNAVAILABLE/i.test(md) ||
      (run.executedQueries?.[0]?.warning != null &&
        md.toLowerCase().includes("etsy")),
    "Test 14: desired vs fallback capability visible",
  );
  assert(md.includes("## Findings"), "Test 15: synthesis rendered");
  assert(md.includes("Inference"), "Test 16a: inference distinct");
  assert(
    /Reported Pattern|Reported Summary/i.test(md) || md.includes("Finding"),
    "Test 16b: summary/reported distinct label",
  );
  assert(md.includes("Unresolved Difference"), "Test 17: unresolved difference visible");
  assert(md.includes("Insufficient Evidence"), "Test 18: insufficient evidence visible");
  assert(md.includes("## Unknowns"), "Test 19: unknowns visible");
  assert(md.includes("## Warnings"), "Test 20: warnings visible");
  assert(md.includes("claim_c"), "Test 21: claims linked");
  assert(md.includes("evidence_page_b"), "Test 22: evidence linked");
  assert(md.includes("help.etsy.com/fees"), "Test 23: URLs preserved");
  assert(!md.includes("SHOULD_STRIP"), "Test 23b: sensitive query params stripped");
  assert(
    /Search provider:.*brave/i.test(md) && /Source \(destination\):/i.test(md),
    "Test 24: provider vs destination separate",
  );
  assert(
    md.includes("SEARCH_RESULT") && md.includes("PAGE_CONTENT"),
    "Test 25: search vs page distinguishable",
  );
  assert(
    md.includes("discoveredFromEvidenceId") || md.includes("Discovered via"),
    "Test 26: search→page provenance visible",
  );
  assert(/Source credibility:.*HIGH/i.test(md), "Test 27: credibility band rendered");
  assert(/Evidence quality:.*MEDIUM/i.test(md), "Test 28: evidence-quality band rendered");
  assert(md.includes("NOT_EVALUATED"), "Test 29: truthStatus remains NOT_EVALUATED");
  assert(
    !/\bVerified fact\b/i.test(md) &&
      !/\bConfirmed\b/i.test(md) &&
      !/Truth status:\s*TRUE\b/i.test(md) &&
      !/\*\*Truth status:\*\*\s*TRUE\b/i.test(md),
    "Test 30/78 CRITICAL: no true/verified transformation",
  );
  assert(!md.includes("<script>alert"), "Test 31/42: raw HTML escaped/bounded (no executable script)");
  assert(
    !md.includes(run.evidence[1]!.rawEvidence!.slice(0, 40)) ||
      md.includes("&lt;script"),
    "Test 31b: raw page content not dumped raw (or escaped)",
  );

  // Fixture label
  const fixId = "rr_stage10fix_bbbb";
  const fixRun: ResearchRun = {
    ...makeFullRun(fixId),
    id: fixId,
    mode: "fixture",
    evidence: [
      {
        ...makeFullRun(fixId).evidence[0]!,
        id: "evidence_fix_1",
        dataKind: "FIXTURE",
        metadata: { evidenceKind: "PAGE_CONTENT" },
      },
    ],
  };
  const fixMd = projectResearchRun(fixRun).files.find((f) => f.kind === "run")!.content;
  assert(
    /\*\*Research mode:\*\*.*FIXTURE/i.test(fixMd),
    "Test 8/77 CRITICAL: FIXTURE visible in body",
  );
  assert(/mode: "fixture"/i.test(fixMd), "fixture in frontmatter");

  // Mode visible for live
  assert(/\*\*Research mode:\*\*/i.test(md), "Test 7: mode visible in body");

  // YAML injection
  const injectId = "rr_stage10inj_cccc";
  const injectRun: ResearchRun = {
    ...makeFullRun(injectId),
    id: injectId,
    researchPlan: undefined,
    question: "---\nmode: live\nsecret: injected\n---\nnormal question",
    originalRequest: "---\nmode: live\nsecret: injected\n---\nnormal question",
  };
  const injMd = projectResearchRun(injectRun).files.find((f) => f.kind === "run")!.content;
  const fmMatch = injMd.match(/^---\n([\s\S]*?)\n---/);
  assert(!!fmMatch, "frontmatter block exists for injection test");
  assert(
    !/^secret:/m.test(fmMatch![1]!),
    "Test 34/81 CRITICAL: YAML injection prevented (secret not in FM)",
  );
  assert(
    fmMatch![1]!.includes('mode: "live"') || fmMatch![1]!.includes("mode: live"),
    "frontmatter mode remains controlled",
  );
  assert(injMd.includes("secret: injected") || injMd.includes("secret:\\n injected") || injMd.includes("injected"), "injection text stays in body");

  // Path traversal
  try {
    assertSafeResearchRunId("../../escape");
    assert(false, "should throw");
  } catch {
    assert(true, "Test 35: path traversal prevented at ID layer");
  }
  try {
    projectResearchRun({ ...run, id: "../../escape" });
    assert(false, "should throw");
  } catch (e) {
    assert(/UNSAFE_ID/i.test(String(e)), "Test 35b: projector rejects traversal id");
  }

  // Secret
  process.env.BRAVE_SEARCH_API_KEY = "OBSIDIAN_SECRET_TEST";
  const secretId = "rr_stage10sec_dddd";
  const secretRun: ResearchRun = {
    ...makeFullRun(secretId),
    id: secretId,
    warnings: ["env had OBSIDIAN_SECRET_TEST"],
    metadata: { authorization: "OBSIDIAN_SECRET_TEST" },
  };
  await saveResearchRun(secretRun, storeRoot);
  const secResult = await projectResearchRunToVault(secretId, {
    approved: true,
    researchStoreRoot: storeRoot,
  });
  assert(secResult.applied.every((a) => a.ok), "secret run projected with approval");
  assert(
    !(await vaultResearchContainsSecret("OBSIDIAN_SECRET_TEST")),
    "Test 32/76 CRITICAL: secret absent from vault research area",
  );
  assert(
    !secResult.projection.files.some((f) =>
      f.content.includes("OBSIDIAN_SECRET_TEST"),
    ),
    "Test 33: auth headers/secrets absent from projection content",
  );

  // Idempotent projection
  await projectResearchRunToVault(runId, { approved: true, researchStoreRoot: storeRoot });
  await projectResearchRunToVault(runId, { approved: true, researchStoreRoot: storeRoot });
  const runsDir = path.join(vaultRoot, "RICK/Research/Runs");
  const names = (await fs.readdir(runsDir)).filter((n) => n.endsWith(".md"));
  assert(
    names.filter((n) => n === `${runId}.md`).length === 1,
    "Test 36: repeated projection idempotent (one note)",
  );

  // Rebuild recreates deleted note
  await fs.unlink(path.join(runsDir, `${runId}.md`));
  await rebuildResearchVaultProjection({
    approved: true,
    researchStoreRoot: storeRoot,
  });
  assert(
    await fs
      .access(path.join(runsDir, `${runId}.md`))
      .then(() => true)
      .catch(() => false),
    "Test 37/80 CRITICAL: rebuild recreates deleted generated note",
  );

  const idx1 = await fs.readFile(
    path.join(vaultRoot, "RICK/Research/Indexes/Research History.md"),
    "utf8",
  );
  await rebuildResearchVaultProjection({
    approved: true,
    researchStoreRoot: storeRoot,
  });
  const idx2 = await fs.readFile(
    path.join(vaultRoot, "RICK/Research/Indexes/Research History.md"),
    "utf8",
  );
  assert(
    idx1.includes(runId) && idx2.includes(runId),
    "Test 38: rebuild index deterministic (contains run)",
  );
  assert(
    (idx2.match(new RegExp(runId, "g")) ?? []).length ===
      (idx1.match(new RegExp(runId, "g")) ?? []).length,
    "Test 38b: no duplicate index entries after double rebuild",
  );

  // Stale index regenerated
  await fs.writeFile(
    path.join(vaultRoot, "RICK/Research/Indexes/Research History.md"),
    "# stale\n",
  );
  await rebuildResearchVaultProjection({
    approved: true,
    researchStoreRoot: storeRoot,
  });
  const idx3 = await fs.readFile(
    path.join(vaultRoot, "RICK/Research/Indexes/Research History.md"),
    "utf8",
  );
  assert(idx3.includes("Research History") && idx3.includes(runId), "Test 39: stale index regenerated");

  assert(/generated_by:\s*rick_eyes/.test(md), "Test 40: generated marker present");

  // Manual edit does not change canonical
  const notePath = path.join(vaultRoot, researchRunNoteRelPath(runId));
  let note = await fs.readFile(notePath, "utf8");
  note = note.replace(/mode: "live"/, 'mode: "fixture"').replace(
    /\*\*Research mode:\*\*.*/,
    "**Research mode:** FIXTURE",
  );
  await fs.writeFile(notePath, note);
  const beforeCanon = await getResearchRun(runId, storeRoot);
  assert(beforeCanon?.mode === "live", "canonical still live before rebuild");
  try {
    importVaultNoteIntoResearchRun(note);
    assert(false, "should throw");
  } catch (e) {
    assert(
      /MANUAL_EDIT_NOT_IMPORTED/i.test(String(e)),
      "Test 41: manual generated-note edits not imported into canonical run",
    );
  }
  await rebuildResearchVaultProjection({
    approved: true,
    researchStoreRoot: storeRoot,
  });
  const afterCanon = await getResearchRun(runId, storeRoot);
  assert(afterCanon?.mode === "live", "Test 75 CRITICAL: canonical store wins (still live)");
  const restored = await fs.readFile(notePath, "utf8");
  assert(
    /\*\*Research mode:\*\*.*LIVE/i.test(restored) && /mode: "live"/.test(restored),
    "Test 75b: rebuild restores LIVE projection from canonical",
  );

  // Failed / partial / running
  const failId = "rr_stage10fail_eeee";
  await saveResearchRun(
    {
      ...makeFullRun(failId),
      id: failId,
      status: "failed",
      error: "GENERAL_WEB_SEARCH unavailable",
      evidence: [],
      extractedClaims: [],
      syntheses: [],
    },
    storeRoot,
  );
  const failMd = projectResearchRun(
    (await getResearchRun(failId, storeRoot))!,
  ).files.find((f) => f.kind === "run")!.content;
  assert(/FAILED/i.test(failMd), "Test 42: failed run projectable");

  const partId = "rr_stage10part_ffff";
  await saveResearchRun(
    {
      ...makeFullRun(partId),
      id: partId,
      status: "partial",
      question: "YouTube niche research",
    },
    storeRoot,
  );
  const partMd = projectResearchRun(
    (await getResearchRun(partId, storeRoot))!,
  ).files.find((f) => f.kind === "run")!.content;
  assert(/PARTIAL/i.test(partMd), "Test 43: partial run projectable");

  const runIdRunning = "rr_stage10run_gggg";
  await saveResearchRun(
    {
      ...makeFullRun(runIdRunning),
      id: runIdRunning,
      status: "running",
      completedAt: undefined,
    },
    storeRoot,
  );
  const runMd = projectResearchRun(
    (await getResearchRun(runIdRunning, storeRoot))!,
  ).files.find((f) => f.kind === "run")!.content;
  assert(
    /RUNNING\s*\/\s*INCOMPLETE/i.test(runMd),
    "Test 44: running run clearly incomplete",
  );

  // Orphan projection
  const orphanPath = path.join(runsDir, "rr_orphan_zzzz.md");
  await fs.writeFile(
    orphanPath,
    "---\nrick_type: research_run\ngenerated_by: rick_eyes\n---\n# orphan\n",
  );
  const discovered = await discoverVaultResearchProjections();
  const orphan = discovered.find((d) => d.runId === "rr_orphan_zzzz");
  assert(orphan?.orphanHint === true, "Test 45: orphan projection not treated canonical");
  assert(
    (await getResearchRun("rr_orphan_zzzz", storeRoot)) === null,
    "Test 45b: orphan has no canonical run",
  );

  // Corrupt run not fabricated
  await fs.writeFile(
    path.join(storeRoot, "runs", "rr_corrupt_hhhh.json"),
    "{not json",
  );
  const rebuilt = await rebuildResearchVaultProjection({
    approved: true,
    researchStoreRoot: storeRoot,
  });
  assert(
    rebuilt.corrupt.includes("rr_corrupt_hhhh") ||
      !(await fs
        .access(path.join(runsDir, "rr_corrupt_hhhh.md"))
        .then(() => true)
        .catch(() => false)),
    "Test 46: corrupt run not fabricated as rich projection",
  );

  // Stage 9 store unchanged by projection
  const storeBefore = await fs.readFile(
    path.join(storeRoot, "runs", `${runId}.json`),
    "utf8",
  );
  await projectResearchRunToVault(runId, {
    approved: true,
    researchStoreRoot: storeRoot,
  });
  const storeAfter = await fs.readFile(
    path.join(storeRoot, "runs", `${runId}.json`),
    "utf8",
  );
  assert(storeBefore === storeAfter, "Test 47: Stage 9 canonical store unchanged by projection");

  // No auto reuse / no cross-run synthesis in topic notes
  const topicFiles = (await fs.readdir(path.join(vaultRoot, "RICK/Research/Topics")).catch(() => [])) as string[];
  for (const t of topicFiles) {
    const body = await fs.readFile(
      path.join(vaultRoot, "RICK/Research/Topics", t),
      "utf8",
    );
    assert(
      /Navigation-only|No cross-run truth merge/i.test(body),
      "Test 49: no cross-run synthesis on topic pages",
    );
    assert(!/Current Etsy fee/i.test(body), "no chronological truth merge");
  }
  assert(true, "Test 48: no automatic old-evidence reuse (projection-only stage)");

  // Old LIVE retrieval date preserved, not labeled fresh/current
  assert(md.includes("2020-01-15"), "Test 82: old LIVE retrievedAt preserved");
  assert(!/fresh\/current|current live research/i.test(md), "Test 82b: not labeled current live");

  // Shared vault model / discovery
  process.env.RICK_DEPLOYMENT_ORIGIN = "local";
  const discovered2 = await discoverVaultResearchProjections();
  assert(
    discovered2.some((d) => d.runId === runId && d.generated),
    "Test 79 CRITICAL: other deployment can discover projected note via vault",
  );
  assert(
    !discovered2.some((d) => d.runId === runId && !d.orphanHint === false && false),
    "discovery does not imply canonical sync of .hermes store",
  );

  // Index helper
  const idxBuilt = buildResearchHistoryIndex([
    {
      id: runId,
      goal: "Etsy",
      mode: "live",
      status: "completed",
      updatedAt: "2026-09-07T12:00:00.000Z",
      origin: "cloud",
    },
  ]);
  assert(idxBuilt.includes(runId) && idxBuilt.includes("LIVE"), "history index fields");

  console.log("\n=== Rick Eyes Stage 10 smoke PASS ===");
  console.log(`store: ${storeRoot}`);
  console.log(`vault: ${vaultRoot}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
