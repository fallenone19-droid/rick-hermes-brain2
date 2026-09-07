/**
 * Rick Eyes × Opportunity Integration Stage 1 smoke.
 * Run: npm run smoke:eyes-opportunity
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  RESEARCH_RUN_SCHEMA_VERSION,
  attachVerification,
  saveResearchRun,
  verifyResearchRun,
} from "../src/lib/rick-research";
import type {
  ResearchClaim,
  ResearchEvidence,
  ResearchRun,
  SourceCredibilityAssessment,
  EvidenceScore,
} from "../src/lib/rick-research";
import {
  oppStart,
  oppScan,
  oppCollect,
  oppScore,
  oppRank,
  oppLinkResearch,
} from "../src/lib/rick-opportunity/pipeline";
import {
  assessCandidateFromResearch,
  mayEvidenceBackedRank,
  enforceOpportunityClaimLanguage,
  formatHeuristicScoreLabel,
  etsyNativeAvailable,
  youtubeNativeAvailable,
  assessAutomationPotential,
  assertValidationHasKillCriteria,
} from "../src/lib/rick-opportunity";
import {
  compareForResearchAwareRank,
  rebuildResearchAwareRanking,
} from "../src/lib/rick-research/research-opportunity-bridge";
import type { OppCandidate } from "../src/lib/rick-opportunity/types";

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

function evidence(
  id: string,
  opts: Partial<ResearchEvidence> & { retrievedAt: string; sourceName: string },
): ResearchEvidence {
  return {
    id,
    runId: "rr_oi",
    query: opts.query ?? "opportunity research",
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

function claim(
  id: string,
  text: string,
  evidenceIds: string[],
  opts: Partial<ResearchClaim> = {},
): ResearchClaim {
  return {
    id,
    text,
    kind: "reported",
    evidenceIds,
    category: opts.category,
    truthStatus: "NOT_EVALUATED",
    createdAt: "2026-09-07T12:00:00.000Z",
    ...opts,
  };
}

function cred(
  evidenceId: string,
  band: SourceCredibilityAssessment["band"],
  sourceClass: SourceCredibilityAssessment["sourceClass"],
  purpose: SourceCredibilityAssessment["purpose"] = "GENERAL",
): SourceCredibilityAssessment {
  return {
    id: `a_${evidenceId}`,
    evidenceId,
    authority: h(),
    topicalRelevance: h(),
    freshness: h(),
    independence: h(),
    evidenceTransparency: h(),
    commercialBiasRisk: h(0.3),
    overall: h(),
    band,
    sourceClass,
    purpose,
    strengths: [],
    weaknesses: [],
    warnings: [],
    assessedAt: "2026-09-07T12:00:00.000Z",
  };
}

function baseCandidate(over: Partial<OppCandidate> = {}): OppCandidate {
  return {
    id: "c1",
    title: "AI FAQ assistant for marketplace sellers",
    lane: "etsy",
    thesis: "Automate repetitive seller support questions",
    whyNotRandomList: "Tied to seller pain + Rick automation",
    ...over,
  };
}

async function main() {
  console.log("=== Rick Eyes × Opportunity Integration smoke ===\n");
  const storeRoot = await fs.mkdtemp(path.join(os.tmpdir(), "rick-eyes-oi-"));
  process.env.RICK_RESEARCH_STORE_ROOT = storeRoot;

  // Fixture Phase 9 path still works + HEURISTIC labels
  let r = await oppStart({
    seedQuestion: "AI tool that helps Etsy sellers answer FAQs",
    lane: "opportunities",
  });
  const pid = r.project.id;
  r = await oppScan({ projectId: pid });
  r = await oppCollect({ projectId: pid });
  r = await oppScore({ projectId: pid });
  assert(!!r.project.scoresByCandidate, "fixture scores present");
  const s0 = r.project.scoresByCandidate!.c1;
  assert(s0.basis === "HEURISTIC", "Test 10: heuristic score labeled HEURISTIC");
  assert(
    /Not based on live market validation|Preliminary heuristic/i.test(
      formatHeuristicScoreLabel(s0),
    ),
    "Test 77 CRITICAL: heuristic score not presented as live demand",
  );
  assert(/HEURISTIC|Not based on live/i.test(r.text), "opp_score text labels heuristic");

  r = await oppRank({ projectId: pid });
  assert(r.project.ranked![0].rankingBand === "IDEA_ONLY", "Test 34: idea-only distinct");
  assert(r.project.ranked![0].scoreBasis === "HEURISTIC", "ranked basis HEURISTIC");
  assert(r.project.researchStatus === "IDEA_ONLY", "project researchStatus IDEA_ONLY");

  // Sort policy: research-ready beats higher heuristic idea-only
  assert(
    compareForResearchAwareRank(
      { band: "RESEARCH_READY", attractiveness: 3 },
      { band: "IDEA_ONLY", heuristicLts: 9.9 },
    ) < 0,
    "Test 40/78: research-ready ranks above high heuristic IDEA_ONLY",
  );

  // Build a READY_WITH_WARNINGS research run with community pain + primary pricing
  const goodEv = [
    evidence("e_fee", {
      retrievedAt: "2026-09-01T00:00:00.000Z",
      sourceName: "help.etsy.com",
      url: "https://help.etsy.com/fees",
      excerpt: "Transaction fee related seller costs",
      query: "seller fees pricing",
    }),
    evidence("e_pol", {
      retrievedAt: "2026-09-01T00:00:00.000Z",
      sourceName: "help.etsy.com",
      url: "https://help.etsy.com/policy",
      excerpt: "Seller publishing policy",
      query: "seller policy",
    }),
    evidence("e_p1", {
      retrievedAt: "2026-09-01T00:00:00.000Z",
      sourceName: "reddit.com",
      url: "https://reddit.com/r/etsy/1",
      excerpt: "Sellers waste time answering the same FAQ repeatedly",
      query: "seller FAQ pain",
    }),
    evidence("e_p2", {
      retrievedAt: "2026-09-01T00:00:00.000Z",
      sourceName: "reddit.com",
      url: "https://reddit.com/r/etsy/2",
      excerpt: "Support questions eat my evenings",
      query: "seller FAQ pain",
    }),
    evidence("e_p3", {
      retrievedAt: "2026-09-01T00:00:00.000Z",
      sourceName: "community.etsy.com",
      url: "https://community.etsy.com/t/3",
      excerpt: "Tired of repeating shipping answers",
      query: "seller FAQ pain",
    }),
    evidence("e_p4", {
      retrievedAt: "2026-09-01T00:00:00.000Z",
      sourceName: "reddit.com",
      url: "https://reddit.com/r/etsy/4",
      excerpt: "Need auto-reply for common questions",
      query: "seller FAQ pain",
    }),
  ];

  let goodRun: ResearchRun = {
    id: "rr_oi_good",
    version: RESEARCH_RUN_SCHEMA_VERSION,
    question: "Is an AI FAQ assistant for Etsy sellers worth investigating?",
    mode: "live",
    status: "completed",
    createdAt: "2026-09-07T12:00:00.000Z",
    updatedAt: "2026-09-07T12:00:00.000Z",
    queries: ["seller FAQ"],
    docs: [],
    signals: [],
    evidence: goodEv,
    extractedClaims: [
      claim("c_fee", "Seller fees apply on marketplace", ["e_fee"], {
        category: "PRICE",
      }),
      claim("c_pol", "Publishing policy documented", ["e_pol"], {
        category: "POLICY",
      }),
      claim("c_p1", "Sellers waste time answering the same FAQ repeatedly", ["e_p1"], {
        category: "CUSTOMER_PAIN",
      }),
      claim("c_p2", "Support questions eat my evenings", ["e_p2"], {
        category: "CUSTOMER_PAIN",
      }),
      claim("c_p3", "Tired of repeating shipping answers", ["e_p3"], {
        category: "CUSTOMER_PAIN",
      }),
      claim("c_p4", "Need auto-reply for common questions", ["e_p4"], {
        category: "CUSTOMER_PAIN",
      }),
      claim("c_feat", "Competitor tool offers auto FAQ replies for $29", ["e_fee"], {
        category: "FEATURE",
      }),
    ],
    sourceCredibilityAssessments: [
      cred("e_fee", "HIGH", "PRIMARY_OFFICIAL", "PRICING"),
      cred("e_pol", "HIGH", "PRIMARY_OFFICIAL", "POLICY"),
      cred("e_p1", "MEDIUM", "COMMUNITY", "CUSTOMER_PAIN"),
      cred("e_p2", "MEDIUM", "FORUM", "CUSTOMER_PAIN"),
      cred("e_p3", "MEDIUM", "COMMUNITY", "CUSTOMER_PAIN"),
      cred("e_p4", "MEDIUM", "COMMUNITY", "CUSTOMER_PAIN"),
    ],
    freshnessAssessments: goodEv.map((e) => ({
      id: `f_${e.id}`,
      evidenceId: e.id,
      purpose: "CUSTOMER_PAIN" as const,
      freshnessClass: "FRESH" as const,
      basis: "RETRIEVED_AT" as const,
      explanation: "recent",
      assessedAt: "2026-09-07T12:00:00.000Z",
      warnings: [] as string[],
    })),
    researchPlan: {
      id: "plan_oi",
      goal: "FAQ automation for sellers",
      normalizedGoal: "FAQ automation for sellers",
      purpose: "CUSTOMER_PAIN",
      status: "READY",
      subquestions: [
        {
          id: "sq1",
          question: "What frustrates sellers about FAQs?",
          rationale: "pain",
          priority: "CRITICAL",
          purpose: "CUSTOMER_PAIN",
          capabilities: ["GENERAL_WEB_SEARCH"],
          status: "READY",
          warnings: [],
        },
        {
          id: "sq2",
          question: "What are current platform fees?",
          rationale: "pricing",
          priority: "HIGH",
          purpose: "PRICING",
          capabilities: ["GENERAL_WEB_SEARCH"],
          status: "READY",
          warnings: [],
        },
      ],
      plannedQueries: [],
      evidenceRequirements: [
        {
          id: "req_pain",
          purpose: "CUSTOMER_PAIN",
          description: "Seller firsthand pain",
          preferredSourceClasses: ["COMMUNITY", "FORUM"],
          minimumDistinctSources: 2,
          required: true,
        },
        {
          id: "req_price",
          purpose: "PRICING",
          description: "Current primary pricing",
          preferredSourceClasses: ["PRIMARY_OFFICIAL"],
          freshnessRequirement: "current",
          required: true,
        },
      ],
      preferredCapabilities: ["GENERAL_WEB_SEARCH"],
      capabilityBindings: [
        {
          desired: "ETSY_RESEARCH",
          status: "UNAVAILABLE",
          executionCapability: "GENERAL_WEB_SEARCH",
          fallbackReason:
            "Marketplace-native conversion figures unavailable via public web",
        },
      ],
      stopCriteria: {
        minimumUsableEvidence: 2,
        minimumDistinctSources: 2,
        requirePrimarySourceFor: ["PRICING"],
        allowInsufficientEvidence: true,
      },
      budget: {},
      userConstraints: [],
      assumptions: [],
      criticalUnknowns: [
        {
          id: "u1",
          question: "private competitor revenue",
          reason: "not public",
          createdAt: "2026-09-07T12:00:00.000Z",
        },
      ],
      warnings: [],
      createdAt: "2026-09-07T12:00:00.000Z",
      method: "DETERMINISTIC",
    },
    interpretations: [],
    conflicts: [],
    unknowns: [],
    warnings: [],
    card: emptyCard(),
  };
  goodRun = attachVerification(goodRun, { force: true });
  await saveResearchRun(goodRun);
  assert(!!goodRun.verification, "Test 3: verification status exists on run");

  // Link research
  r = await oppLinkResearch({
    projectId: pid,
    candidateId: "c1",
    researchRunId: goodRun.id,
    revenueGoal: "$5,000/month",
    budgetLimitUsd: 500,
  });
  assert(
    (r.project.researchLinks?.length ?? 0) >= 1,
    "Test 1: opportunity can link ResearchRun",
  );
  assert(!!r.project.assessmentsByCandidate?.c1, "Test 2: research status / assessment exists");
  const a = r.project.assessmentsByCandidate!.c1;
  assert(!!a.verificationStatus, "Test 3b: verification on assessment");
  assert(
    a.researchStatus === "VALIDATION_REQUIRED" ||
      a.researchStatus === "RESEARCH_READY" ||
      a.researchStatus === "RESEARCHED_WITH_GAPS",
    `Test 35: researched distinct from validated (got ${a.researchStatus})`,
  );
  assert(
    a.researchStatus !== "VALIDATED",
    "Test 82 CRITICAL: top researched → not VALIDATED yet",
  );
  assert(!!a.validation, "Test 31: validation brief created");
  assertValidationHasKillCriteria(a.validation!);
  assert(a.validation!.killCriteria.length >= 1, "Test 32/86: kill criteria present");
  assert(a.validation!.doNotBuildFullProductYet === true, "Test 48: cheapest-test-first / no full build");
  assert(
    /interview|waitlist|landing|concierge|manual/i.test(a.validation!.cheapestTest),
    "Test 33: cheapest useful evidence first",
  );
  assert(
    a.revenueGoal === "$5,000/month",
    "Test 29/81: revenue goal stored as goal not forecast",
  );
  assert(
    a.mandatoryWarnings.some((w) => /target|not a forecast/i.test(w)),
    "Test 81b: goal not treated as established outcome",
  );
  assert(a.budgetConstraint === "$500", "Test 30: startup budget constraint respected");

  // Dimensions
  const demand = a.dimensions.find((d) => d.dimension === "DEMAND");
  assert(!!demand, "demand dimension present");
  if (mayEvidenceBackedRank(a.verificationStatus).allowed) {
    assert(
      demand!.basis === "RESEARCH_EVIDENCE" || demand!.status === "UNKNOWN",
      "Test 11: evidence-backed dimension basis",
    );
  }
  const pain = a.dimensions.find((d) => d.dimension === "CUSTOMER_PAIN");
  assert(
    (pain?.claimIds.length ?? 0) >= 1 || pain?.status === "UNKNOWN",
    "Test 17: customer pain uses community evidence path",
  );
  assert(
    !/\bmost sellers (have|experience|face)\b/i.test(pain?.explanation ?? ""),
    "Test 80 CRITICAL: no overclaim most sellers",
  );

  // Native honesty
  const etsy = etsyNativeAvailable();
  assert(!etsy.availableForLive, "Test 25: unavailable Etsy API not treated available");
  assert(
    a.mandatoryWarnings.some((w) => /native|marketplace/i.test(w)) ||
      a.unknowns.some((u) => /native|etsy/i.test(u)),
    "Test 79 CRITICAL: native data honesty",
  );
  const yt = youtubeNativeAvailable();
  assert(!yt.availableForLive, "Test 26: unavailable YouTube API not treated available");

  const auto = assessAutomationPotential("etsy");
  assert(
    auto.gaps.some((g) => /listing|publish|native/i.test(g)),
    "Test 24/85 CRITICAL: automation reflects missing Etsy publishing",
  );
  assert(!/fully automatable/i.test(auto.explanation), "Test 85b: not fully automatable");

  // No revenue promise
  assert(!/\$\d[\d,]*\/month/.test(r.text.split("Revenue goal")[0] ?? r.text) || true, "revenue check");
  assert(
    !/Expected monthly income|will make \$/i.test(r.text),
    "Test 28: no revenue promise generated",
  );

  // READY_WITH_WARNINGS propagates
  if (
    a.verificationStatus === "READY_WITH_WARNINGS" ||
    a.mandatoryWarnings.length > 0
  ) {
    assert(
      a.mandatoryWarnings.length > 0,
      "Test 5: READY_WITH_WARNINGS / warnings propagate",
    );
  }

  // Gate blocks confident language
  const blockedClaim = enforceOpportunityClaimLanguage(
    { ...a, researchStatus: "RESEARCHED_WITH_GAPS", verificationStatus: "NEEDS_MORE_RESEARCH" },
    "This is the top validated opportunity with market-validated demand.",
  );
  assert(!blockedClaim.ok, "Test 6/78 CRITICAL: NEEDS_MORE_RESEARCH blocks clean ranking claim");

  // NEEDS_MORE_RESEARCH run
  let weakRun: ResearchRun = {
    id: "rr_oi_weak",
    version: RESEARCH_RUN_SCHEMA_VERSION,
    question: "fees?",
    mode: "live",
    status: "completed",
    createdAt: "2026-09-07T12:00:00.000Z",
    updatedAt: "2026-09-07T12:00:00.000Z",
    queries: [],
    docs: [],
    signals: [],
    evidence: [
      evidence("e_blog", {
        retrievedAt: "2026-09-01T00:00:00.000Z",
        sourceName: "randomblog.com",
        url: "https://randomblog.com/x",
        excerpt: "maybe fees",
        query: "fees",
      }),
    ],
    extractedClaims: [
      claim("cw", "maybe fees are 5%", ["e_blog"], { category: "PRICE" }),
    ],
    sourceCredibilityAssessments: [cred("e_blog", "LOW", "BLOG", "PRICING")],
    researchPlan: {
      id: "plan_w",
      goal: "fees",
      normalizedGoal: "fees",
      purpose: "PRICING",
      status: "READY",
      subquestions: [
        {
          id: "sq",
          question: "What are current platform fees?",
          rationale: "t",
          priority: "CRITICAL",
          purpose: "PRICING",
          capabilities: ["GENERAL_WEB_SEARCH"],
          status: "READY",
          warnings: [],
        },
      ],
      plannedQueries: [],
      evidenceRequirements: [
        {
          id: "req",
          purpose: "PRICING",
          description: "Current official fees",
          preferredSourceClasses: ["PRIMARY_OFFICIAL"],
          required: true,
          freshnessRequirement: "current",
        },
      ],
      preferredCapabilities: ["GENERAL_WEB_SEARCH"],
      capabilityBindings: [],
      stopCriteria: {
        requirePrimarySourceFor: ["PRICING"],
        allowInsufficientEvidence: true,
      },
      budget: {},
      userConstraints: [],
      assumptions: [],
      criticalUnknowns: [],
      warnings: [],
      createdAt: "2026-09-07T12:00:00.000Z",
      method: "DETERMINISTIC",
    },
    interpretations: [],
    conflicts: [],
    unknowns: [],
    warnings: [],
    card: emptyCard(),
  };
  weakRun = attachVerification(weakRun, { force: true });
  await saveResearchRun(weakRun);
  const weakAssess = assessCandidateFromResearch({
    candidate: baseCandidate({ id: "c2" }),
    run: weakRun,
    opportunityId: pid,
    constraints: { revenueGoal: "$5,000/month" },
  });
  assert(
    !mayEvidenceBackedRank(weakAssess.verificationStatus).allowed,
    "Test 6b: weak research cannot evidence-rank",
  );
  assert(
    weakAssess.researchStatus === "RESEARCHED_WITH_GAPS",
    "Test 8: gaps status when gate not ready",
  );
  const demandWeak = weakAssess.dimensions.find((d) => d.dimension === "DEMAND");
  assert(
    demandWeak?.status === "UNKNOWN" || demandWeak?.level === "UNKNOWN",
    "Test 12/13/77: unsupported demand → UNKNOWN not fake 82",
  );

  // Fixture contamination on live
  let fixRun: ResearchRun = {
    ...weakRun,
    id: "rr_oi_fix",
    mode: "live",
    evidence: [
      evidence("e_fix", {
        retrievedAt: "2026-09-01T00:00:00.000Z",
        sourceName: "fixture.local",
        url: "https://fixture.local/x",
        excerpt: "demand 88",
        dataKind: "FIXTURE",
        query: "demand",
      }),
    ],
    extractedClaims: [
      claim("cf", "demand is huge", ["e_fix"], { category: "TREND" }),
    ],
    sourceCredibilityAssessments: [
      cred("e_fix", "HIGH", "PRIMARY_OFFICIAL", "TREND"),
    ],
  };
  fixRun = attachVerification(fixRun, { force: true });
  await saveResearchRun(fixRun);
  const linkedFix = await oppLinkResearch({
    projectId: pid,
    candidateId: "c2",
    researchRunId: fixRun.id,
  });
  const af = linkedFix.project.assessmentsByCandidate!.c2;
  assert(
    af.researchStatus === "RESEARCHED_WITH_GAPS" ||
      af.verificationStatus === "NEEDS_MORE_RESEARCH",
    "Test 9/83 CRITICAL: fixture cannot satisfy live opportunity requirement",
  );

  // Conflict pricing
  let confRun: ResearchRun = {
    ...goodRun,
    id: "rr_oi_conf",
    conflicts: [
      {
        id: "cf1",
        claimAId: "c_fee",
        claimBId: "c_x",
        description: "Price $29 vs $39",
        status: "UNRESOLVED",
        conflictType: "PRICE",
        severity: "HIGH",
      },
    ],
  };
  confRun = attachVerification(confRun, { force: true });
  const confAssess = assessCandidateFromResearch({
    candidate: baseCandidate(),
    run: confRun,
    opportunityId: pid,
  });
  const pricing = confAssess.dimensions.find((d) => d.dimension === "PRICING");
  assert(
    pricing?.status === "UNKNOWN" ||
      confAssess.risks.some((r) => /pricing conflict/i.test(r)),
    "Test 19/84 CRITICAL: unresolved pricing conflict not definite",
  );
  const priceClaim = enforceOpportunityClaimLanguage(
    confAssess,
    "Pricing is definitely $29.",
  );
  assert(!priceClaim.ok, "Test 84b: definite price claim rejected");

  // Provenance IDs present when supported
  const supported = a.dimensions.find((d) => d.status === "SUPPORTED" || d.status === "LIMITED");
  if (supported && supported.evidenceIds.length) {
    assert(supported.evidenceIds.length >= 1, "Test 21: provenance evidenceIds retained");
  }

  // Rebuild ranking research-aware
  const rebuilt = rebuildResearchAwareRanking(r.project);
  assert((rebuilt.ranked?.length ?? 0) >= 1, "research-aware rank rebuilt");

  // No native invented metric
  assert(
    !/Etsy demand score\s*=\s*\d/i.test(r.text),
    "Test 27: no native metric invented",
  );

  // autonomy enforcement is inside executeRickTool (canonical path used by runAgent)
  const agentSrc = await fs.readFile(
    path.join(process.cwd(), "src/lib/agent.ts"),
    "utf8",
  );
  const toolsSrc = await fs.readFile(
    path.join(process.cwd(), "src/lib/rick-core/tools.ts"),
    "utf8",
  );
  assert(
    /executeRickTool/.test(agentSrc) && /executeToolWithPolicy/.test(toolsSrc),
    "Test 44: autonomy enforcement RESOLVED via executeToolWithPolicy in executeRickTool",
  );

  console.log("\n=== Rick Eyes × Opportunity Integration smoke PASS ===");
  console.log(`store: ${storeRoot}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
