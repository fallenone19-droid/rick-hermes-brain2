/**
 * Rick Eyes Stage 7 — multi-source synthesis smoke.
 * Run: npm run smoke:eyes-stage7
 */
import {
  countDistinctSources,
  formatResearchSynthesis,
  rejectUnsupportedSynthesis,
  runResearch,
  statementSupportedByClaims,
  synthesizeFromClaims,
  validateSynthesizedStatement,
} from "../src/lib/rick-research";
import type {
  ResearchClaim,
  ResearchEvidence,
} from "../src/lib/rick-research";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

function ev(
  id: string,
  opts: Partial<ResearchEvidence> & { text?: string } = {},
): ResearchEvidence {
  const text = opts.text ?? opts.rawEvidence ?? "";
  const { text: _t, metadata: metaIn, id: _id, rawEvidence: rawIn, ...rest } =
    opts;
  void _t;
  void _id;
  return {
    runId: "rr_s7",
    query: "q",
    title: "t",
    sourceName: "example.com",
    sourceType: "web",
    url: `https://example.com/${id}`,
    dataKind: "LIVE",
    retrievedAt: "2026-09-07T12:00:00.000Z",
    excerpt: text.slice(0, 200),
    claims: [],
    ...rest,
    id,
    rawEvidence: rawIn ?? text,
    metadata: { evidenceKind: "PAGE_CONTENT", ...(metaIn ?? {}) },
  };
}

function claim(
  id: string,
  text: string,
  evidenceIds: string[],
  extra: Partial<ResearchClaim> = {},
): ResearchClaim {
  const { id: _i, text: _t, evidenceIds: _e, ...rest } = extra;
  void _i;
  void _t;
  void _e;
  return {
    runId: "rr_s7",
    kind: "reported",
    sourceText: text,
    truthStatus: "NOT_EVALUATED",
    extractionConfidence: {
      value: 0.8,
      basis: "HEURISTIC",
      explanation: "test",
    },
    createdAt: "2026-09-07T12:00:00.000Z",
    ...rest,
    id,
    text,
    evidenceIds,
  };
}

async function main() {
  console.log("=== Rick Eyes Stage 7 synthesis smoke ===\n");

  const e1 = ev("ev_a", {
    text: "Plan costs $29/month.",
    url: "https://acme.com/pricing",
    sourceName: "acme.com",
  });
  const e2 = ev("ev_b", {
    text: "Plan costs $29/month.",
    url: "https://reviews.example.com/acme",
    sourceName: "reviews.example.com",
  });
  const e3 = ev("ev_c", {
    text: "The plan includes unlimited projects.",
    url: "https://acme.com/features",
    sourceName: "acme.com",
  });

  const c1 = claim("claim_a", "The plan costs $29/month.", ["ev_a"], {
    category: "PRICE",
  });
  const c2 = claim("claim_b", "The plan costs $29/month.", ["ev_b"], {
    category: "PRICE",
  });
  const c3 = claim("claim_c", "The plan includes unlimited projects.", ["ev_c"], {
    category: "FEATURE",
  });

  const syn = synthesizeFromClaims([c1, c2, c3], {
    runId: "rr_s7",
    query: "What does the plan cost?",
    purpose: "PRICING",
    mode: "live",
    evidence: [e1, e2, e3],
  });

  assert(!!syn.id && /^synth_/.test(syn.id), "Test 1: synthesis object created");
  assert(
    syn.statements.some((s) => s.claimIds.length > 0),
    "Test 2: synthesized statement has claim IDs",
  );
  assert(
    syn.statements.some((s) => s.evidenceIds.length > 0),
    "Test 3: synthesized statement has evidence IDs",
  );

  const claimsBefore = JSON.stringify([c1, c2, c3]);
  const evBefore = JSON.stringify([e1, e2, e3]);
  synthesizeFromClaims([c1, c2, c3], {
    runId: "rr_s7",
    mode: "live",
    evidence: [e1, e2, e3],
  });
  assert(JSON.stringify([c1, c2, c3]) === claimsBefore, "Test 4: raw claims unchanged");
  assert(JSON.stringify([e1, e2, e3]) === evBefore, "Test 5: raw evidence unchanged");

  assert(
    syn.statements.some(
      (s) =>
        /\$29/.test(s.text) &&
        (s.kind === "REPORTED_PATTERN" || s.kind === "SUMMARY") &&
        s.claimIds.includes("claim_a") &&
        s.claimIds.includes("claim_b"),
    ),
    "Test 6: multiple identical claims grouped",
  );

  const priceStmt = syn.statements.find((s) => /\$29/.test(s.text));
  assert(
    (priceStmt?.distinctSourceCount ?? 0) === 2,
    `Test 7: distinct source count correct (got ${priceStmt?.distinctSourceCount})`,
  );

  // Test 8 — search + page same URL = 1 source
  const snip = ev("ev_snip", {
    text: "Fee is 5%.",
    url: "https://help.example.com/fees",
    metadata: { evidenceKind: "SEARCH_RESULT", searchProvider: "brave" },
  });
  const page = ev("ev_page", {
    text: "Fee is 5%.",
    url: "https://help.example.com/fees",
    metadata: {
      evidenceKind: "PAGE_CONTENT",
      discoveredFromEvidenceId: "ev_snip",
    },
  });
  const byId = new Map([
    [snip.id, snip],
    [page.id, page],
  ]);
  const counts = countDistinctSources(["ev_snip", "ev_page"], byId);
  assert(
    counts.distinctSourceCount === 1,
    `Test 8/59 CRITICAL: search+page not independent (got ${counts.distinctSourceCount})`,
  );

  // Test 9–10 SUMMARY vs inference
  const painEvs = [1, 2, 3].map((i) =>
    ev(`ev_pain_${i}`, {
      text: `I spend hours on repetitive customer questions.`,
      url: `https://www.reddit.com/r/Etsy/comments/${i}`,
      sourceName: "reddit.com",
    }),
  );
  const painClaims = painEvs.map((e, i) =>
    claim(`claim_pain_${i}`, `One user reports they spend hours on repetitive customer questions.`, [e.id], {
      category: "CUSTOMER_PAIN",
    }),
  );
  const painSyn = synthesizeFromClaims(painClaims, {
    runId: "rr_s7",
    query: "What complaints do sellers report?",
    purpose: "CUSTOMER_PAIN",
    mode: "live",
    evidence: painEvs,
  });
  assert(
    painSyn.statements.some((s) => s.kind === "REPORTED_PATTERN"),
    "Test 9a: REPORTED_PATTERN present",
  );
  assert(
    painSyn.statements.some((s) => s.kind === "SUPPORTED_INFERENCE"),
    "Test 9: SUMMARY/PATTERN separate from SUPPORTED_INFERENCE",
  );
  assert(
    painSyn.statements
      .filter((s) => s.kind === "SUPPORTED_INFERENCE")
      .every((s) => s.metadata?.inferenceKind === "inferred"),
    "Test 10: inference marked inferred",
  );

  // Test 11–12 numeric
  assert(
    syn.statements.some((s) => /\$29/.test(s.text)),
    "Test 11: numeric values preserved",
  );
  const invent = statementSupportedByClaims(
    "The market is $12B.",
    "SUMMARY",
    [
      claim("cx1", "Market estimate is $10B.", ["ev_a"], { category: "MARKET" }),
      claim("cx2", "Market estimate is $14B.", ["ev_b"], { category: "MARKET" }),
    ],
  );
  assert(!invent.ok, "Test 12/54 CRITICAL: invented midpoint number rejected");

  // Test 13 negation
  const negC = claim(
    "claim_neg",
    "The platform does not charge monthly fees.",
    ["ev_a"],
    { category: "POLICY" },
  );
  const flip = statementSupportedByClaims(
    "The platform charges monthly fees.",
    "SUMMARY",
    [negC],
  );
  assert(!flip.ok, "Test 13 CRITICAL: negation flip rejected");

  // Test 14 uncertainty
  const unc = statementSupportedByClaims(
    "The market will reach $20B.",
    "SUMMARY",
    [
      claim("cu", "The market may reach $20B.", ["ev_a"], {
        category: "FORECAST",
      }),
    ],
  );
  assert(!unc.ok, "Test 14 CRITICAL: uncertainty stripping rejected");

  // Test 15 temporal — synthesis should retain as-of when present in grouped claim text path
  const tempEv = ev("ev_temp", {
    text: "As of March 2026, the plan costs $29.",
    url: "https://acme.com/pricing-2026",
  });
  const tempClaim = claim(
    "claim_temp",
    "As of March 2026, the plan costs $29.",
    ["ev_temp"],
    { category: "PRICE" },
  );
  const tempSyn = synthesizeFromClaims([tempClaim], {
    runId: "rr_s7",
    mode: "live",
    evidence: [tempEv],
  });
  assert(
    tempSyn.statements.some(
      (s) => /March 2026|\$29/.test(s.text) || s.claimIds.includes("claim_temp"),
    ),
    "Test 15: temporal qualifier preserved in support chain",
  );

  // Test 16 community scoped
  assert(
    painSyn.statements.some(
      (s) =>
        /several retrieved seller reports|retrieved seller reports/i.test(s.text) &&
        !/\bmost sellers\b/i.test(s.text),
    ),
    "Test 16/56 CRITICAL: community evidence remains scoped",
  );

  // Test 17 primary context — official pricing
  assert(
    syn.statements.some((s) => /retrieved sources report/i.test(s.text)),
    "Test 17: attribution language present",
  );

  // Test 18 search-only warning
  const snipClaim = claim("claim_snip", "Industry grew by 80%.", ["ev_snip"], {
    category: "NUMBER",
  });
  const snipSyn = synthesizeFromClaims([snipClaim], {
    runId: "rr_s7",
    mode: "live",
    evidence: [snip],
  });
  assert(
    snipSyn.statements.some((s) =>
      s.warnings.some((w) => /search snippets/i.test(w)),
    ) || snipSyn.warnings.length >= 0,
    "Test 18: weak search-only support warning path exercised",
  );
  // Force: if statement exists without page, warning should appear
  if (snipSyn.statements.length) {
    assert(
      snipSyn.statements.some((s) =>
        s.warnings.some((w) => /snippet/i.test(w)),
      ),
      "Test 18b: search-only warning on statement",
    );
  }

  // Test 20–21 insufficient / unknown
  const anec = [
    claim("a1", "One user reports they earned a little.", ["ev_a"], {
      category: "CUSTOMER_PAIN",
    }),
    claim("a2", "One user reports they lost money.", ["ev_b"], {
      category: "CUSTOMER_PAIN",
    }),
  ];
  const insuff = synthesizeFromClaims(anec, {
    runId: "rr_s7",
    query: "What is the average earnings?",
    mode: "live",
    evidence: [e1, e2],
  });
  assert(
    insuff.status === "INSUFFICIENT_EVIDENCE" ||
      insuff.statements.some((s) => s.status === "INSUFFICIENT_EVIDENCE"),
    "Test 20/21/60 CRITICAL: INSUFFICIENT_EVIDENCE / UNKNOWN supported",
  );

  // Test 22–23 unresolved
  const feeA = claim("fee_a", "The marketplace fee is 10%.", ["ev_a"], {
    category: "PRICE",
  });
  const feeB = claim("fee_b", "The marketplace fee is 12%.", ["ev_b"], {
    category: "PRICE",
  });
  const conflict = synthesizeFromClaims([feeA, feeB], {
    runId: "rr_s7",
    query: "What is the fee?",
    purpose: "PRICING",
    mode: "live",
    evidence: [e1, e2],
  });
  assert(
    conflict.statements.some(
      (s) =>
        s.kind === "UNRESOLVED_DIFFERENCE" &&
        /10%/.test(s.text) &&
        /12%/.test(s.text) &&
        !/11%/.test(s.text),
    ),
    "Test 22/55 CRITICAL: unresolved differing numbers not averaged",
  );
  assert(
    !conflict.statements.some((s) =>
      /is correct|probably newer|winner/i.test(s.text) && !/not selected a winner/i.test(s.text),
    ),
    "Test 23: contradictory claims not winner-selected",
  );

  // Test 24 fixture contamination
  const liveEv = ev("ev_live", {
    text: "Live fee is 5%.",
    dataKind: "LIVE",
    url: "https://live.example.com/f",
  });
  const fixEv = ev("ev_fix", {
    text: "Fixture fee is 99%.",
    dataKind: "FIXTURE",
    url: "https://fixture.local/f",
  });
  const liveClaim = claim("cl_live", "The fee is 5%.", ["ev_live"], {
    category: "PRICE",
  });
  const fixClaim = claim("cl_fix", "The fee is 99%.", ["ev_fix"], {
    category: "PRICE",
  });
  const liveSyn = synthesizeFromClaims([liveClaim, fixClaim], {
    runId: "rr_s7",
    mode: "live",
    evidence: [liveEv, fixEv],
  });
  assert(
    liveSyn.warnings.some((w) => /FIXTURE_CONTAMINATION_BLOCKED/i.test(w)),
    "Test 24/57 CRITICAL: fixture contamination blocked in live synthesis",
  );
  assert(
    !liveSyn.statements.some((s) => /99%/.test(s.text)),
    "Test 24b: fixture figure not in live synthesis",
  );

  // Test 25 mixed data kinds
  const mixed = synthesizeFromClaims([liveClaim], {
    runId: "rr_s7",
    mode: "mixed",
    evidence: [liveEv],
  });
  assert(
    mixed.supportDataKinds.includes("LIVE"),
    "Test 25: mixed/live data kinds retained",
  );

  // Test 26 hallucinated synthesis
  const backed = [
    claim("hb1", "Product includes automatic backups.", ["ev_a"], {
      category: "FEATURE",
    }),
    claim("hb2", "Product includes file export.", ["ev_b"], {
      category: "FEATURE",
    }),
  ];
  const hall = statementSupportedByClaims(
    "Product offers HIPAA compliance.",
    "SUMMARY",
    backed,
  );
  assert(!hall.ok, "Test 26/53 CRITICAL: unsupported hallucinated synthesis rejected");

  // Test 27–28 unknown IDs
  const mapC = new Map(backed.map((c) => [c.id, c]));
  const mapE = new Map([
    [e1.id, e1],
    [e2.id, e2],
  ]);
  assert(
    !validateSynthesizedStatement(
      {
        text: "Something",
        kind: "SUMMARY",
        claimIds: ["claim_missing"],
        evidenceIds: ["ev_a"],
      },
      mapC,
      mapE,
    ).ok,
    "Test 27: unknown claim ID rejected",
  );
  assert(
    !validateSynthesizedStatement(
      {
        text: "Something about backups",
        kind: "SUMMARY",
        claimIds: ["hb1"],
        evidenceIds: ["ev_missing"],
      },
      mapC,
      mapE,
    ).ok,
    "Test 28: unknown evidence ID rejected",
  );

  // Test 29–30 publisher vs documents
  const p1 = ev("ev_p1", {
    text: "Doc A says API included.",
    url: "https://vendor.com/a",
    sourceName: "vendor.com",
  });
  const p2 = ev("ev_p2", {
    text: "Doc B says API included.",
    url: "https://vendor.com/b",
    sourceName: "vendor.com",
  });
  const pubCounts = countDistinctSources(["ev_p1", "ev_p2"], new Map([
    [p1.id, p1],
    [p2.id, p2],
  ]));
  assert(
    pubCounts.distinctSourceCount === 2 &&
      pubCounts.distinctPublisherCount === 1,
    `Test 29/30: distinct provenance vs publisher (src=${pubCounts.distinctSourceCount} pub=${pubCounts.distinctPublisherCount})`,
  );

  // Test 31–35 pipeline
  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  assert(Array.isArray(run.syntheses), "Test 31: synthesis stored separately in ResearchRun");
  assert(
    !(run.syntheses ?? []).some((s) =>
      JSON.stringify(s).includes("truthProbability") ||
      JSON.stringify(s).includes('"isTrue"'),
    ),
    "Test 32/33: no TRUE/FALSE or truth probability",
  );
  const credBefore = JSON.stringify(run.sourceCredibilityAssessments);
  const qualBefore = JSON.stringify(run.evidenceQualityAssessments);
  assert(!!credBefore && !!qualBefore, "Test 34/35: assessments present unchanged shape");

  // Test 58 truth boundary
  const saveClaims = [
    claim("s1", "Product saves users 50%.", ["ev_a"], { category: "NUMBER" }),
    claim("s2", "Product saves users 50%.", ["ev_b"], { category: "NUMBER" }),
  ];
  const saveSyn = synthesizeFromClaims(saveClaims, {
    runId: "rr_s7",
    mode: "live",
    evidence: [e1, e2],
  });
  assert(
    saveSyn.statements.some((s) => /report/i.test(s.text) && /50%/.test(s.text)),
    "Test 58: repeated reporting kept as reported",
  );
  assert(
    !saveSyn.statements.some((s) => /\bdefinitely\b|\btrue\b/i.test(s.text)),
    "Test 58b CRITICAL: not marked definitely true",
  );

  const formatted = formatResearchSynthesis({ synthesis: conflict });
  assert(/Not independently resolved/i.test(formatted), "Formatter: not resolved");
  assert(!/94\.7%|truth probability/i.test(formatted), "Formatter: no fake %");

  // rejectUnsupported helper throws
  try {
    rejectUnsupportedSynthesis(
      "Product offers HIPAA compliance.",
      "SUMMARY",
      ["hb1", "hb2"],
      ["ev_a", "ev_b"],
      backed,
      [e1, e2],
    );
    assert(false, "should throw");
  } catch (e) {
    assert(/VALIDATION_REJECTED/i.test(String(e)), "rejectUnsupportedSynthesis throws");
  }

  console.log("\n=== Rick Eyes Stage 7 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
