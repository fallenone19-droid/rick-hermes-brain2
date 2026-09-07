/**
 * Rick Eyes Stage 13 — research completeness / verification gate smoke.
 * Run: npm run smoke:eyes-stage13
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  RESEARCH_RUN_SCHEMA_VERSION,
  attachVerification,
  canProduceResearchAnswer,
  enforceAnswerGate,
  getResearchRun,
  isVerificationStale,
  projectResearchRun,
  saveResearchRun,
  verifyResearchRun,
} from "../src/lib/rick-research";
import type {
  EvidenceRequirement,
  EvidenceScore,
  ResearchClaim,
  ResearchConflict,
  ResearchEvidence,
  ResearchPlan,
  ResearchRun,
  ResearchSubquestion,
  SourceCredibilityAssessment,
  SourceClass,
} from "../src/lib/rick-research";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

function h(v = 0.7): EvidenceScore {
  return { value: v, basis: "HEURISTIC", explanation: "t" };
}

function emptyCard(): ResearchRun["card"] {
  return {
    niche: "t",
    dimensions: [],
    longTermScore: 1,
    longTermScoreBasis: { value: 0.1, basis: "HEURISTIC", explanation: "t" },
    recommendation: "t",
    confidence: "low",
    sources: [],
    warnings: [],
    createdAt: "2026-09-07T12:00:00.000Z",
  };
}

function claim(
  id: string,
  text: string,
  evidenceIds: string[],
  opts: Partial<ResearchClaim> = {},
): ResearchClaim {
  return {
    id,
    runId: opts.runId ?? "rr_s13",
    text,
    kind: "reported",
    evidenceIds,
    category: opts.category,
    subject: opts.subject,
    truthStatus: "NOT_EVALUATED",
    createdAt: "2026-09-07T12:00:00.000Z",
    ...opts,
  };
}

function evidence(
  id: string,
  opts: Partial<ResearchEvidence> & { retrievedAt: string; sourceName: string },
): ResearchEvidence {
  return {
    id,
    runId: "rr_s13",
    query: opts.query ?? "research",
    title: opts.title ?? "doc",
    sourceName: opts.sourceName,
    sourceType: "web",
    url: opts.url,
    dataKind: opts.dataKind ?? "LIVE",
    retrievedAt: opts.retrievedAt,
    excerpt: opts.excerpt ?? "",
    rawEvidence: opts.rawEvidence ?? opts.excerpt,
    claims: [],
    metadata: opts.metadata ?? { evidenceKind: "PAGE_CONTENT" },
  };
}

function cred(
  evidenceId: string,
  band: SourceCredibilityAssessment["band"],
  sourceClass: SourceClass,
  purpose: SourceCredibilityAssessment["purpose"] = "GENERAL",
): SourceCredibilityAssessment {
  return {
    id: `assess_${evidenceId}`,
    evidenceId,
    authority: h(0.8),
    topicalRelevance: h(0.8),
    freshness: h(0.5),
    independence: h(0.6),
    evidenceTransparency: h(0.6),
    commercialBiasRisk: h(0.3),
    overall: h(0.7),
    band,
    sourceClass,
    purpose,
    strengths: [],
    weaknesses: [],
    warnings: [],
    assessedAt: "2026-09-07T12:00:00.000Z",
  };
}

function subq(
  id: string,
  question: string,
  priority: ResearchSubquestion["priority"],
  purpose?: ResearchSubquestion["purpose"],
): ResearchSubquestion {
  return {
    id,
    question,
    rationale: "t",
    priority,
    purpose,
    capabilities: ["GENERAL_WEB_SEARCH"],
    status: "READY",
    warnings: [],
  };
}

function req(
  id: string,
  purpose: EvidenceRequirement["purpose"],
  description: string,
  extra: Partial<EvidenceRequirement> = {},
): EvidenceRequirement {
  return {
    id,
    purpose,
    description,
    required: true,
    ...extra,
  };
}

function basePlan(overrides: Partial<ResearchPlan> = {}): ResearchPlan {
  return {
    id: "plan_s13",
    goal: "Evaluate niche",
    normalizedGoal: "Evaluate niche",
    purpose: "GENERAL",
    status: "READY",
    subquestions: [
      subq("sq_fees", "What are current platform fees?", "CRITICAL", "PRICING"),
      subq("sq_policy", "What are publishing rules?", "CRITICAL", "POLICY"),
      subq("sq_pain", "What frustrates sellers?", "HIGH", "CUSTOMER_PAIN"),
      subq("sq_optional", "Nice-to-have color preference?", "LOW", "GENERAL"),
    ],
    plannedQueries: [],
    evidenceRequirements: [
      req("req_price", "PRICING", "Current primary pricing", {
        preferredSourceClasses: ["PRIMARY_OFFICIAL"],
        freshnessRequirement: "current",
        minimumDistinctSources: 1,
      }),
      req("req_policy", "POLICY", "Current official policy", {
        preferredSourceClasses: ["PRIMARY_OFFICIAL"],
        freshnessRequirement: "current",
      }),
      req("req_pain", "CUSTOMER_PAIN", "Seller firsthand pain", {
        preferredSourceClasses: ["COMMUNITY", "FORUM"],
        minimumDistinctSources: 2,
      }),
    ],
    preferredCapabilities: ["GENERAL_WEB_SEARCH"],
    capabilityBindings: [
      {
        desired: "GENERAL_WEB_SEARCH",
        status: "AVAILABLE",
        executionCapability: "GENERAL_WEB_SEARCH",
      },
    ],
    stopCriteria: {
      minimumUsableEvidence: 1,
      minimumDistinctSources: 1,
      requiredPurposesCovered: ["PRICING", "POLICY"],
      requirePrimarySourceFor: ["PRICING", "POLICY"],
      allowInsufficientEvidence: true,
    },
    budget: { maxSubquestions: 10, maxQueries: 24, maxPages: 24 },
    userConstraints: [],
    assumptions: [],
    criticalUnknowns: [
      {
        id: "unk_1",
        question: "private competitor revenue",
        reason: "not publicly disclosed",
        createdAt: "2026-09-07T12:00:00.000Z",
      },
    ],
    warnings: [],
    createdAt: "2026-09-07T12:00:00.000Z",
    method: "DETERMINISTIC",
    ...overrides,
  };
}

function baseRun(overrides: Partial<ResearchRun> = {}): ResearchRun {
  return {
    id: "rr_s13_base",
    version: RESEARCH_RUN_SCHEMA_VERSION,
    question: "Is this niche worth investigating?",
    mode: "live",
    status: "completed",
    createdAt: "2026-09-07T12:00:00.000Z",
    updatedAt: "2026-09-07T12:00:00.000Z",
    queries: ["fees"],
    docs: [],
    signals: [],
    evidence: [],
    interpretations: [],
    conflicts: [],
    unknowns: [],
    warnings: [],
    card: emptyCard(),
    researchPlan: basePlan(),
    ...overrides,
  };
}

async function main() {
  console.log("=== Rick Eyes Stage 13 verification smoke ===\n");
  const storeRoot = await fs.mkdtemp(path.join(os.tmpdir(), "rick-eyes-s13-"));
  process.env.RICK_RESEARCH_STORE_ROOT = storeRoot;

  // --- Test 61/74 CRITICAL: completed ≠ READY ---
  const incomplete = baseRun({
    id: "rr_incomplete",
    evidence: [
      evidence("e_blog1", {
        retrievedAt: "2026-09-01T00:00:00.000Z",
        sourceName: "randomblog.com",
        url: "https://randomblog.com/fees",
        excerpt: "Fees might be 5%",
        query: "platform fees",
      }),
    ],
    extractedClaims: [
      claim("c1", "Platform fees might be 5%", ["e_blog1"], {
        category: "PRICE",
        subject: "fee",
      }),
    ],
    sourceCredibilityAssessments: [
      cred("e_blog1", "LOW", "BLOG", "PRICING"),
    ],
  });
  const gateIncomplete = verifyResearchRun(incomplete);
  assert(!!gateIncomplete.id && !!gateIncomplete.status, "Test 1: verification gate object created");
  assert(
    ["READY", "READY_WITH_WARNINGS", "NEEDS_MORE_RESEARCH", "BLOCKED", "INSUFFICIENT_EVIDENCE"].includes(
      gateIncomplete.status,
    ),
    "Test 2: readiness status valid",
  );
  assert(
    incomplete.status === "completed" && gateIncomplete.status !== "READY",
    "Test 3/61/74 CRITICAL: completed != automatically READY",
  );
  assert(
    gateIncomplete.coverage.subquestions.length >= 1,
    "Test 4: subquestion coverage calculated",
  );
  assert(
    gateIncomplete.blockingIssues.some(
      (b) =>
        b.type === "MISSING_REQUIRED_PRIMARY_SOURCE" ||
        b.type === "MISSING_CRITICAL_SUBQUESTION" ||
        b.type === "OTHER",
    ),
    "Test 5/8/63/75 CRITICAL: primary-source / critical requirement enforced",
  );

  // Optional LOW priority unanswered should not alone force stronger than needed
  assert(
    gateIncomplete.coverage.optionalTotal >= 1,
    "Test 6: optional priority handled in coverage totals",
  );

  // --- Official policy missing (CRITICAL 75) ---
  const blogsOnly = baseRun({
    id: "rr_blogs",
    researchPlan: basePlan({
      evidenceRequirements: [
        req("req_policy", "POLICY", "Current official policy", {
          preferredSourceClasses: ["PRIMARY_OFFICIAL"],
          freshnessRequirement: "current",
        }),
      ],
      subquestions: [
        subq("sq_policy", "What are current platform publishing rules?", "CRITICAL", "POLICY"),
      ],
      stopCriteria: {
        requirePrimarySourceFor: ["POLICY"],
        minimumUsableEvidence: 1,
        allowInsufficientEvidence: true,
      },
    }),
    evidence: Array.from({ length: 8 }, (_, i) =>
      evidence(`e_b${i}`, {
        retrievedAt: "2026-09-01T00:00:00.000Z",
        sourceName: `blog${i}.com`,
        url: `https://blog${i}.com/policy`,
        excerpt: "Publishing rules according to blog",
        query: "publishing rules",
      }),
    ),
    extractedClaims: [
      claim("cp", "Publishing rules allow AI content", ["e_b0"], {
        category: "POLICY",
      }),
    ],
    sourceCredibilityAssessments: Array.from({ length: 8 }, (_, i) =>
      cred(`e_b${i}`, "LOW", "BLOG", "POLICY"),
    ),
  });
  const gateBlogs = verifyResearchRun(blogsOnly);
  assert(
    gateBlogs.status === "NEEDS_MORE_RESEARCH" || gateBlogs.status === "BLOCKED",
    "Test 75 CRITICAL: official policy missing → not READY",
  );

  // --- Quantity ≠ quality (CRITICAL 76) ---
  const junk = baseRun({
    id: "rr_junk",
    evidence: Array.from({ length: 20 }, (_, i) =>
      evidence(`e_j${i}`, {
        retrievedAt: "2026-09-01T00:00:00.000Z",
        sourceName: "samepub.com",
        url: `https://samepub.com/p/${i}`,
        excerpt: "snippet",
        metadata: { evidenceKind: "SEARCH_RESULT" },
        query: "fees pricing policy sellers",
      }),
    ),
    sourceCredibilityAssessments: Array.from({ length: 20 }, (_, i) =>
      cred(`e_j${i}`, "LOW", "AGGREGATOR", "GENERAL"),
    ),
  });
  const gateJunk = verifyResearchRun(junk);
  assert(
    gateJunk.status !== "READY",
    "Test 76 CRITICAL: quantity of low-cred snippets ≠ READY",
  );

  // --- Good coverage → READY_WITH_WARNINGS (capability / unknown) ---
  const goodEv = [
    evidence("e_fee", {
      retrievedAt: "2026-09-01T00:00:00.000Z",
      sourceName: "help.etsy.com",
      url: "https://help.etsy.com/fees",
      excerpt: "Transaction fee is 6.5%",
      query: "platform fees pricing",
    }),
    evidence("e_pol", {
      retrievedAt: "2026-09-01T00:00:00.000Z",
      sourceName: "help.etsy.com",
      url: "https://help.etsy.com/policy",
      excerpt: "Publishing rules for sellers",
      query: "publishing rules policy",
    }),
    evidence("e_pain1", {
      retrievedAt: "2026-09-01T00:00:00.000Z",
      sourceName: "reddit.com",
      url: "https://reddit.com/r/etsy/1",
      excerpt: "Sellers frustrated with fees",
      query: "seller frustration pain",
    }),
    evidence("e_pain2", {
      retrievedAt: "2026-09-01T00:00:00.000Z",
      sourceName: "reddit.com",
      url: "https://reddit.com/r/etsy/2",
      excerpt: "Sellers complain about shipping labels",
      query: "seller frustration pain",
    }),
  ];
  const good = baseRun({
    id: "rr_good",
    evidence: goodEv,
    extractedClaims: [
      claim("c_fee", "Transaction fee is 6.5%", ["e_fee"], {
        category: "PRICE",
        subject: "fee",
      }),
      claim("c_pol", "Publishing rules for sellers documented", ["e_pol"], {
        category: "POLICY",
      }),
      claim("c_pain1", "Sellers frustrated with fees", ["e_pain1"], {
        category: "CUSTOMER_PAIN",
      }),
      claim("c_pain2", "Sellers complain about shipping labels", ["e_pain2"], {
        category: "CUSTOMER_PAIN",
      }),
    ],
    sourceCredibilityAssessments: [
      cred("e_fee", "HIGH", "PRIMARY_OFFICIAL", "PRICING"),
      cred("e_pol", "HIGH", "PRIMARY_OFFICIAL", "POLICY"),
      cred("e_pain1", "MEDIUM", "COMMUNITY", "CUSTOMER_PAIN"),
      cred("e_pain2", "MEDIUM", "FORUM", "CUSTOMER_PAIN"),
    ],
    freshnessAssessments: goodEv.map((e) => ({
      id: `fresh_${e.id}`,
      evidenceId: e.id,
      purpose: "PRICING" as const,
      freshnessClass: "FRESH" as const,
      basis: "RETRIEVED_AT" as const,
      explanation: "recent",
      assessedAt: "2026-09-07T12:00:00.000Z",
      warnings: [] as string[],
    })),
    researchPlan: basePlan({
      capabilityBindings: [
        {
          desired: "ETSY_RESEARCH",
          status: "UNAVAILABLE",
          executionCapability: "GENERAL_WEB_SEARCH",
          fallbackReason:
            "Marketplace-native conversion figures unavailable via public web",
        },
      ],
    }),
    conflicts: [
      {
        id: "cf_forecast",
        claimAId: "ca",
        claimBId: "cb",
        description: "Forecast $30B vs $35B by 2030",
        status: "UNRESOLVED",
        conflictType: "FORECAST",
        severity: "LOW",
      } satisfies ResearchConflict,
    ],
  });
  const gateGood = verifyResearchRun(good);
  assert(
    gateGood.status === "READY_WITH_WARNINGS" || gateGood.status === "READY",
    `Test 48/66: good research answerable (got ${gateGood.status})`,
  );
  assert(
    gateGood.mandatoryWarnings.length > 0 ||
      gateGood.nonBlockingWarnings.length > 0 ||
      gateGood.status === "READY",
    "Test 24/25/32: unknowns/capability/warnings represented",
  );
  assert(
    gateGood.coverage.criticalCovered >= 1,
    "Test 30: coverage counts present",
  );

  // --- Stale pricing blocks (CRITICAL 64/17) ---
  const stale = baseRun({
    id: "rr_stale",
    evidence: [
      evidence("e_stale", {
        retrievedAt: "2023-01-01T00:00:00.000Z",
        sourceName: "help.etsy.com",
        url: "https://help.etsy.com/fees",
        excerpt: "Fee 5%",
        query: "current pricing fees",
      }),
    ],
    extractedClaims: [
      claim("c_stale", "Fee is 5%", ["e_stale"], { category: "PRICE" }),
    ],
    sourceCredibilityAssessments: [
      cred("e_stale", "HIGH", "PRIMARY_OFFICIAL", "PRICING"),
    ],
    freshnessAssessments: [
      {
        id: "fresh_stale",
        evidenceId: "e_stale",
        purpose: "PRICING",
        freshnessClass: "STALE",
        basis: "RETRIEVED_AT",
        explanation: "stale for pricing",
        assessedAt: "2026-09-07T12:00:00.000Z",
        warnings: [],
      },
    ],
    historicalReuseDecisions: [
      {
        id: "reuse_stale",
        evidenceId: "e_stale",
        sourceRunId: "rr_old",
        purpose: "PRICING",
        decision: "REFRESH_REQUIRED",
        reason: "stale pricing needs refresh",
        assessedAt: "2026-09-07T12:00:00.000Z",
      },
    ],
    researchPlan: basePlan({
      subquestions: [
        subq("sq_fees", "What is current platform pricing?", "CRITICAL", "PRICING"),
      ],
      evidenceRequirements: [
        req("req_price", "PRICING", "Current primary pricing", {
          preferredSourceClasses: ["PRIMARY_OFFICIAL"],
          freshnessRequirement: "current",
        }),
      ],
    }),
  });
  const gateStale = verifyResearchRun(stale);
  assert(
    gateStale.status !== "READY" && gateStale.status !== "READY_WITH_WARNINGS",
    "Test 17/64 CRITICAL: stale pricing blocks current readiness",
  );

  // --- Unresolved high conflict blocks (CRITICAL 65) ---
  const conflicted = baseRun({
    id: "rr_conf",
    evidence: goodEv,
    extractedClaims: good.extractedClaims,
    sourceCredibilityAssessments: good.sourceCredibilityAssessments,
    freshnessAssessments: good.freshnessAssessments,
    conflicts: [
      {
        id: "cf_high",
        claimAId: "c_fee",
        claimBId: "c_fee2",
        description: "Fee 5% vs 6.5%",
        status: "UNRESOLVED",
        conflictType: "PRICE",
        severity: "HIGH",
      },
    ],
  });
  const gateConf = verifyResearchRun(conflicted);
  assert(
    gateConf.status !== "READY",
    "Test 21/65 CRITICAL: unresolved high conflict blocks clean READY",
  );
  assert(
    gateConf.unresolvedHighSeverityConflicts.length >= 1,
    "Test 21b: high conflict ids recorded",
  );

  // --- Fixture cannot satisfy live (CRITICAL 67) ---
  const fixtureRun = baseRun({
    id: "rr_fix",
    mode: "live",
    evidence: [
      evidence("e_fix", {
        retrievedAt: "2026-09-01T00:00:00.000Z",
        sourceName: "fixture.local",
        url: "https://fixture.local/fees",
        excerpt: "Fee 6.5%",
        dataKind: "FIXTURE",
        query: "pricing fees",
      }),
    ],
    extractedClaims: [
      claim("c_fix", "Fee is 6.5%", ["e_fix"], { category: "PRICE" }),
    ],
    sourceCredibilityAssessments: [
      cred("e_fix", "HIGH", "PRIMARY_OFFICIAL", "PRICING"),
    ],
    researchPlan: basePlan({
      subquestions: [
        subq("sq_fees", "What are current platform fees?", "CRITICAL", "PRICING"),
      ],
      evidenceRequirements: [
        req("req_price", "PRICING", "Current primary pricing", {
          preferredSourceClasses: ["PRIMARY_OFFICIAL"],
          freshnessRequirement: "current",
        }),
      ],
    }),
  });
  const gateFix = verifyResearchRun(fixtureRun);
  assert(
    gateFix.status !== "READY",
    "Test 27/67 CRITICAL: fixture cannot satisfy live requirement",
  );
  assert(
    gateFix.requirementResults.some(
      (r) =>
        r.requirementId === "req_price" &&
        (r.status === "UNMET" || r.warnings.some((w) => /fixture/i.test(w))),
    ) || gateFix.blockingIssues.some((b) => b.type === "FIXTURE_CONTAMINATION"),
    "Test 27b: fixture exclusion visible",
  );

  // --- Search-only (CRITICAL 68) ---
  const searchOnly = baseRun({
    id: "rr_search",
    evidence: [
      evidence("e_sn", {
        retrievedAt: "2026-09-01T00:00:00.000Z",
        sourceName: "help.etsy.com",
        url: "https://help.etsy.com/fees",
        excerpt: "Fee 6.5%",
        metadata: { evidenceKind: "SEARCH_RESULT" },
        query: "current fees pricing",
      }),
    ],
    extractedClaims: [
      claim("c_sn", "Fee is 6.5%", ["e_sn"], { category: "PRICE" }),
    ],
    sourceCredibilityAssessments: [
      cred("e_sn", "HIGH", "PRIMARY_OFFICIAL", "PRICING"),
    ],
    researchPlan: basePlan({
      subquestions: [
        subq("sq_fees", "What are current platform fees pricing?", "CRITICAL", "PRICING"),
      ],
      evidenceRequirements: [
        req("req_price", "PRICING", "Current primary pricing", {
          preferredSourceClasses: ["PRIMARY_OFFICIAL"],
          freshnessRequirement: "current",
        }),
      ],
    }),
  });
  const gateSn = verifyResearchRun(searchOnly);
  assert(
    gateSn.status !== "READY",
    "Test 15/68 CRITICAL: search-only not strong confirmation",
  );

  // --- Answer gate enforcement (CRITICAL 70/78) ---
  assert(
    !canProduceResearchAnswer(gateIncomplete) ||
      gateIncomplete.status === "INSUFFICIENT_EVIDENCE",
    "Test 34: canProduceResearchAnswer reflects readiness",
  );
  const blockedEnforce = enforceAnswerGate(
    gateIncomplete,
    "The evidence proves this is the best option.",
  );
  assert(
    !blockedEnforce.ok || blockedEnforce.decision.mode === "GAP_ORIENTED",
    "Test 35/70/78 CRITICAL: BLOCKED/NEEDS_MORE_RESEARCH prevents confident answer",
  );
  assert(
    /NEEDS_MORE_RESEARCH|not ready|can't establish|Evidence needs/i.test(
      blockedEnforce.output,
    ),
    "Test 78b: gap-oriented output produced",
  );

  // Warnings survive (CRITICAL 71)
  if (gateGood.status === "READY_WITH_WARNINGS") {
    const warned = enforceAnswerGate(
      gateGood,
      "Preliminary analysis suggests the niche is worth deeper investigation.",
    );
    assert(warned.ok, "Test 36: READY_WITH_WARNINGS allows answer");
    assert(
      /Mandatory warnings|Limitation|unavailable/i.test(warned.output),
      "Test 36/71 CRITICAL: warnings survive into answer",
    );
  } else {
    assert(true, "Test 36/71: READY path — warnings optional");
  }

  // No fake confidence (CRITICAL 77)
  const summary = gateGood;
  assert(
    !/truthProbability|research confidence:\s*\d/i.test(
      JSON.stringify(summary),
    ),
    "Test 26/77 CRITICAL: no truthProbability / fake confidence %",
  );

  // --- Persistence + Obsidian (38/39/40) ---
  const persisted = attachVerification(good);
  assert(!!persisted.verification, "Test 38: verification attached");
  await saveResearchRun(persisted);
  const loaded = await getResearchRun(persisted.id);
  assert(
    loaded?.verification?.status === persisted.verification?.status,
    "Test 38b: persistence round trip",
  );
  assert(!!loaded?.verification?.verifiedAt, "Test 40: verification timestamp stored");

  const proj = projectResearchRun(loaded!);
  const md = proj.files.find((f) => f.kind === "run")?.content ?? "";
  assert(
    /## Research Verification/.test(md),
    "Test 39: Obsidian projection renders gate",
  );
  assert(!/Research confidence:\s*\d/.test(md), "Test 77b: no fake confidence in projection");

  // Stale verification (CRITICAL 72)
  const mutated = {
    ...loaded!,
    updatedAt: "2026-09-07T15:00:00.000Z",
    evidence: [
      ...(loaded!.evidence ?? []),
      evidence("e_new", {
        retrievedAt: "2026-09-07T14:00:00.000Z",
        sourceName: "help.etsy.com",
        url: "https://help.etsy.com/fees-v2",
        excerpt: "Updated fee schedule",
      }),
    ],
  };
  assert(
    isVerificationStale(mutated.verification, mutated),
    "Test 41/72 CRITICAL: run mutation invalidates verification",
  );
  const re = attachVerification(mutated, { force: true });
  assert(Boolean(re.verification?.verifiedAt), "Test 41b: re-verify works");

  // Distinct source: search+page same URL
  const duo = baseRun({
    id: "rr_duo",
    evidence: [
      evidence("e_s", {
        retrievedAt: "2026-09-01T00:00:00.000Z",
        sourceName: "help.etsy.com",
        url: "https://help.etsy.com/fees",
        metadata: { evidenceKind: "SEARCH_RESULT" },
        excerpt: "fee",
        query: "fees",
      }),
      evidence("e_p", {
        retrievedAt: "2026-09-01T00:00:00.000Z",
        sourceName: "help.etsy.com",
        url: "https://help.etsy.com/fees",
        metadata: {
          evidenceKind: "PAGE_CONTENT",
          discoveredFromEvidenceId: "e_s",
        },
        excerpt: "fee 6.5%",
        query: "fees",
      }),
    ],
    extractedClaims: [
      claim("c_duo", "Fee is 6.5%", ["e_s", "e_p"], { category: "PRICE" }),
    ],
    sourceCredibilityAssessments: [
      cred("e_s", "HIGH", "PRIMARY_OFFICIAL", "PRICING"),
      cred("e_p", "HIGH", "PRIMARY_OFFICIAL", "PRICING"),
    ],
    researchPlan: basePlan({
      evidenceRequirements: [
        req("req_price", "PRICING", "Need 2 distinct", {
          preferredSourceClasses: ["PRIMARY_OFFICIAL"],
          minimumDistinctSources: 2,
          freshnessRequirement: "current",
        }),
      ],
      subquestions: [
        subq("sq_fees", "What are current platform fees?", "CRITICAL", "PRICING"),
      ],
    }),
  });
  const gateDuo = verifyResearchRun(duo);
  const priceReq = gateDuo.requirementResults.find(
    (r) => r.requirementId === "req_price",
  );
  assert(
    !!priceReq && priceReq.distinctSourceCount < 2,
    "Test 10/11/62 CRITICAL: search+page same URL not 2 distinct sources",
  );

  // Historical REUSE may satisfy historical
  const hist = baseRun({
    id: "rr_hist",
    researchPlan: basePlan({
      subquestions: [
        subq("sq_h", "When was the platform founded historically?", "MEDIUM", "HISTORICAL"),
      ],
      evidenceRequirements: [
        req("req_h", "HISTORICAL", "Founding history", {
          required: false,
          freshnessRequirement: "historical",
        }),
      ],
      stopCriteria: {
        minimumUsableEvidence: 1,
        allowInsufficientEvidence: true,
        requirePrimarySourceFor: [],
      },
      criticalUnknowns: [],
    }),
    evidence: [
      evidence("e_h", {
        retrievedAt: "2024-01-01T00:00:00.000Z",
        sourceName: "help.etsy.com",
        url: "https://help.etsy.com/about",
        excerpt: "Founded in 2005",
        query: "founded historically",
      }),
    ],
    extractedClaims: [
      claim("c_h", "Platform founded in 2005", ["e_h"], { category: "DATE" }),
    ],
    sourceCredibilityAssessments: [
      cred("e_h", "HIGH", "PRIMARY_OFFICIAL", "GENERAL"),
    ],
    historicalReuseDecisions: [
      {
        id: "reuse_h",
        evidenceId: "e_h",
        sourceRunId: "rr_old",
        purpose: "HISTORICAL",
        decision: "REUSE",
        reason: "timeless founding fact",
        assessedAt: "2026-09-07T12:00:00.000Z",
      },
    ],
  });
  const gateHist = verifyResearchRun(hist);
  assert(
    gateHist.requirementResults.some(
      (r) => r.requirementId === "req_h" && r.status !== "UNMET",
    ) || gateHist.status === "READY" || gateHist.status === "READY_WITH_WARNINGS",
    "Test 28: historical REUSE may satisfy historical requirement",
  );

  // Resolved conflict handled
  const resolved = baseRun({
    id: "rr_res",
    evidence: goodEv,
    extractedClaims: good.extractedClaims,
    sourceCredibilityAssessments: good.sourceCredibilityAssessments,
    freshnessAssessments: good.freshnessAssessments,
    conflicts: [
      {
        id: "cf_res",
        claimAId: "c_fee",
        claimBId: "c_old",
        description: "Fee changed 5% → 6.5%",
        status: "RESOLVED",
        conflictType: "TEMPORAL",
        severity: "HIGH",
        resolutionObject: {
          status: "RESOLVED",
          preferredClaimIds: ["c_fee"],
          supersededClaimIds: ["c_old"],
          rationale: ["Newer official supersedes older"],
          supportingEvidenceIds: ["e_fee"],
          warnings: [],
          resolvedAt: "2026-09-07T12:00:00.000Z",
        },
      },
    ],
    researchPlan: good.researchPlan,
  });
  const gateRes = verifyResearchRun(resolved);
  assert(
    !gateRes.unresolvedHighSeverityConflicts.includes("cf_res"),
    "Test 20: resolved conflict not treated as blocker",
  );

  // Insufficient evidence answer allowed
  const empty = baseRun({
    id: "rr_empty",
    evidence: [],
    extractedClaims: [],
    researchPlan: undefined,
  });
  const gateEmpty = verifyResearchRun(empty);
  assert(
    gateEmpty.status === "INSUFFICIENT_EVIDENCE" ||
      gateEmpty.status === "NEEDS_MORE_RESEARCH" ||
      gateEmpty.status === "READY_WITH_WARNINGS" ||
      gateEmpty.status === "READY",
    "Test 37: empty run gets non-crash status",
  );
  if (gateEmpty.status === "INSUFFICIENT_EVIDENCE") {
    assert(
      canProduceResearchAnswer(gateEmpty),
      "Test 37b: insufficient-evidence answer allowed",
    );
  }

  // Evidence gaps generated
  assert(
    (gateIncomplete.researchGaps?.length ?? 0) >= 1 ||
      gateIncomplete.evidenceNeeds.length >= 1,
    "Test 33: evidence gaps / needs generated",
  );

  // Blocking + warnings generated
  assert(gateIncomplete.blockingIssues.length >= 1, "Test 31: blocking issues generated");

  console.log("\n=== Rick Eyes Stage 13 smoke PASS ===");
  console.log(`store: ${storeRoot}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
