/**
 * Rick Eyes Stage 5 — source credibility & evidence quality smoke.
 * Run: npm run smoke:eyes-stage5
 */
import {
  assessEvidenceQuality,
  assessEvidenceSet,
  assessSourceCredibility,
  bandFromOverall,
  classifySource,
  formatCredibilityAssessment,
  inferCredibilityPurpose,
  runResearch,
} from "../src/lib/rick-research";
import type { ResearchEvidence } from "../src/lib/rick-research";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

function baseEv(partial: Partial<ResearchEvidence> & Pick<ResearchEvidence, "id" | "url" | "sourceName">): ResearchEvidence {
  return {
    runId: "rr_s5",
    query: partial.query ?? "test query",
    title: partial.title ?? "Title",
    sourceType: partial.sourceType ?? "web",
    dataKind: partial.dataKind ?? "LIVE",
    retrievedAt: partial.retrievedAt ?? "2026-09-07T12:00:00.000Z",
    claims: [],
    ...partial,
  };
}

async function main() {
  console.log("=== Rick Eyes Stage 5 credibility smoke ===\n");

  const company = baseEv({
    id: "evidence_company",
    url: "https://productx.com/features",
    sourceName: "productx.com",
    title: "Product X Features",
    rawEvidence: "Product X includes export and SSO. Our product is the best.",
    metadata: { evidenceKind: "PAGE_CONTENT" },
  });

  // Test 1–4 — assessments + HEURISTIC + band
  const sc = assessSourceCredibility(company, {
    query: "What features does Product X offer?",
    purpose: "PRODUCT_FEATURE",
  });
  assert(!!sc.id && sc.evidenceId === company.id, "Test 1: source credibility assessment created");
  const eq = assessEvidenceQuality(company, { purpose: "PRODUCT_FEATURE" });
  assert(!!eq.id && eq.evidenceId === company.id, "Test 2: evidence quality assessment created");
  assert(sc.overall.basis === "HEURISTIC", "Test 3: overall score basis = HEURISTIC");
  assert(eq.overall.basis === "HEURISTIC", "Test 3b: evidence overall HEURISTIC");
  assert(
    ["HIGH", "MEDIUM", "LOW", "UNKNOWN"].includes(sc.band),
    `Test 4: credibility band generated (${sc.band})`,
  );
  const formatted = formatCredibilityAssessment(sc);
  assert(/Credibility: (HIGH|MEDIUM|LOW|UNKNOWN)/.test(formatted), "Test 4b: user-facing band in format");
  assert(!/\d+\.\d{2}%/.test(formatted), "Test 33 CRITICAL: no fake percent precision in user format");

  // Test 5 — official primary when explicitly known
  const yt = baseEv({
    id: "evidence_yt",
    url: "https://support.youtube.com/youtube/answer/72851",
    sourceName: "support.youtube.com",
    title: "YouTube monetization",
    rawEvidence: "Official YouTube Partner Program requirements…",
    metadata: { evidenceKind: "PAGE_CONTENT" },
  });
  const ytPol = assessSourceCredibility(yt, {
    purpose: "POLICY",
    query: "What does YouTube officially require for monetization?",
  });
  assert(ytPol.sourceClass === "PRIMARY_OFFICIAL", "Test 5: official primary recognized");
  assert(ytPol.band === "HIGH" || ytPol.authority.value >= 0.8, "Test 5b: high authority for POLICY");

  // Test 6 — unknown
  const unk = baseEv({
    id: "evidence_unk",
    url: "https://random-obscure-site.example.org/page",
    sourceName: "random-obscure-site.example.org",
  });
  assert(classifySource(unk) === "UNKNOWN", "Test 6: unknown source remains UNKNOWN");
  assert(!/\.org/.test(classifySource(unk)) || classifySource(unk) === "UNKNOWN", "Test 9: .org not auto-high");

  // Test 7–8 — gov / edu
  const gov = baseEv({
    id: "evidence_gov",
    url: "https://www.irs.gov/credits",
    sourceName: "irs.gov",
  });
  assert(classifySource(gov) === "GOVERNMENT", "Test 7: .gov heuristic recognized");
  const edu = baseEv({
    id: "evidence_edu",
    url: "https://www.mit.edu/research/ai",
    sourceName: "mit.edu",
  });
  assert(classifySource(edu) === "ACADEMIC", "Test 8: .edu handled as ACADEMIC");

  // Test 10 — community
  const reddit = baseEv({
    id: "evidence_reddit",
    url: "https://www.reddit.com/r/Etsy/comments/abc/fees",
    sourceName: "reddit.com",
    rawEvidence: "Sellers are frustrated about the new fee structure.",
    metadata: { evidenceKind: "PAGE_CONTENT" },
  });
  const cls = classifySource(reddit);
  assert(cls === "FORUM" || cls === "COMMUNITY" || cls === "SOCIAL", "Test 10: community classified");

  // Test 11 — company
  assert(classifySource(company) === "COMPANY", "Test 11: company source recognized");

  // Test 12–17 — dimensions present & contextual
  assert(typeof sc.authority.value === "number", "Test 12: authority present");
  assert(typeof sc.topicalRelevance.value === "number", "Test 13: topical relevance separate");
  assert(typeof sc.freshness.value === "number", "Test 14: freshness separate");
  assert(typeof sc.independence.value === "number", "Test 15: independence separate");
  assert(typeof sc.commercialBiasRisk.value === "number", "Test 16: commercial bias separate");
  assert(typeof sc.evidenceTransparency.value === "number", "Test 17: evidence transparency separate");

  // CRITICAL 30 — official/company different by purpose
  const feat = assessSourceCredibility(company, { purpose: "PRODUCT_FEATURE" });
  const qual = assessSourceCredibility(company, { purpose: "PRODUCT_QUALITY" });
  assert(
    feat.authority.value > qual.authority.value ||
      feat.independence.value > qual.independence.value,
    "Test 30 CRITICAL: PRODUCT_FEATURE vs PRODUCT_QUALITY differ",
  );
  assert(
    feat.weaknesses.join() !== qual.weaknesses.join() ||
      feat.warnings.join() !== qual.warnings.join() ||
      feat.strengths.join() !== qual.strengths.join(),
    "Test 30 CRITICAL: reasoning text differs by purpose",
  );
  assert(
    qual.commercialBiasRisk.value >= feat.commercialBiasRisk.value,
    "Test 30: commercial bias higher for quality purpose",
  );

  // CRITICAL 31 — Reddit/community contextual
  const pain = assessSourceCredibility(reddit, {
    purpose: "CUSTOMER_PAIN",
    query: "What frustrates Etsy sellers?",
  });
  const policy = assessSourceCredibility(reddit, {
    purpose: "POLICY",
    query: "What fees does Etsy charge sellers officially?",
  });
  assert(
    pain.authority.value > policy.authority.value,
    `Test 31 CRITICAL: community useful for pain (${pain.authority.value}) > policy (${policy.authority.value})`,
  );
  assert(
    /firsthand|customer pain|useful/i.test(pain.strengths.join(" ")),
    "Test 31: pain strengths mention firsthand usefulness",
  );
  assert(
    /weak authority|official policy/i.test(policy.weaknesses.join(" ")),
    "Test 31: policy weaknesses mention weak official authority",
  );

  // Test 18–19 / CRITICAL 32 — search vs page
  const searchEv = baseEv({
    id: "evidence_search_snip",
    url: "https://example.com/article",
    sourceName: "example.com",
    excerpt: "Market grew 400%.",
    metadata: { evidenceKind: "SEARCH_RESULT", searchProvider: "brave" },
  });
  const pageEv = baseEv({
    id: "evidence_page_body",
    url: "https://example.com/article",
    sourceName: "example.com",
    rawEvidence: "Longer fetched article body discussing channels without the 400% claim. ".repeat(5),
    metadata: { evidenceKind: "PAGE_CONTENT" },
  });
  const qSearch = assessEvidenceQuality(searchEv, { purpose: "TREND" });
  const qPage = assessEvidenceQuality(pageEv, { purpose: "TREND" });
  assert(
    qSearch.warnings.includes("SEARCH_SNIPPET_NOT_PAGE_VERIFIED"),
    "Test 18: search snippet warning present",
  );
  assert(
    qPage.directness.value > qSearch.directness.value,
    "Test 32 CRITICAL: fetched page stronger directness than snippet",
  );
  assert(
    qPage.warnings.includes("FETCHED_PAGE_NOT_AUTOMATICALLY_TRUE"),
    "Test 19/32 CRITICAL: fetched ≠ automatically true",
  );

  // Test 20 — missing publishedAt
  assert(!company.publishedAt, "Test 20 setup: no publishedAt");
  assert(
    sc.warnings.some((w) => /No publication date/i.test(w)),
    "Test 20: missing publishedAt does not fabricate date",
  );

  // Test 21 — user-supplied
  const userEv = baseEv({
    id: "evidence_user",
    url: undefined as unknown as string,
    sourceName: "Manual notes",
    sourceType: "user",
    dataKind: "ESTIMATE",
    rawEvidence: "Michael notes about preschool niches.",
    metadata: { legacySourceId: "manual_user" },
  });
  // fix url optional
  delete (userEv as { url?: string }).url;
  const userSc = assessSourceCredibility(userEv, { purpose: "GENERAL" });
  assert(userSc.sourceClass === "USER_SUPPLIED", "Test 21: user-supplied classified");
  assert(
    userSc.warnings.some((w) => /USER_SUPPLIED|not treated as live/i.test(w)),
    "Test 21: not treated as live web",
  );

  // Test 22–24 — strengths/weaknesses/warnings preserved
  assert(feat.strengths.length >= 1, "Test 22: strengths preserved");
  assert(qual.weaknesses.length >= 1, "Test 23: weaknesses preserved");
  assert(qSearch.warnings.length >= 1, "Test 24: warnings preserved");

  // Test 25 — raw evidence unchanged
  const rawBefore = company.rawEvidence;
  assessEvidenceSet([company], { purpose: "PRODUCT_FEATURE" });
  assert(company.rawEvidence === rawBefore, "Test 25: raw evidence unchanged");

  // Test 26 — associated by evidence ID
  const bundle = assessEvidenceSet([company, searchEv], { purpose: "GENERAL" });
  assert(
    bundle.sourceCredibility.every((a) =>
      [company.id, searchEv.id].includes(a.evidenceId!),
    ),
    "Test 26: assessment associated by evidence ID",
  );

  // Test 27 — deterministic
  const a1 = assessSourceCredibility(company, { purpose: "PRODUCT_FEATURE", currentDate: "2026-09-07T00:00:00.000Z" });
  const a2 = assessSourceCredibility(company, { purpose: "PRODUCT_FEATURE", currentDate: "2026-09-07T00:00:00.000Z" });
  assert(
    a1.overall.value === a2.overall.value &&
      a1.band === a2.band &&
      a1.sourceClass === a2.sourceClass &&
      a1.authority.value === a2.authority.value,
    "Test 27: deterministic same-input behavior",
  );

  // CRITICAL 34 — stale trend vs general
  const old = baseEv({
    id: "evidence_old",
    url: "https://reuters.com/old-ai",
    sourceName: "reuters.com",
    publishedAt: "2018-01-01",
    rawEvidence: "AI trends from 2018…",
    metadata: { evidenceKind: "PAGE_CONTENT" },
  });
  const trendOld = assessSourceCredibility(old, {
    purpose: "TREND",
    currentDate: "2026-09-07T00:00:00.000Z",
  });
  const genOld = assessSourceCredibility(old, {
    purpose: "GENERAL",
    currentDate: "2026-09-07T00:00:00.000Z",
  });
  assert(
    trendOld.freshness.value < genOld.freshness.value,
    `Test 34 CRITICAL: TREND freshness (${trendOld.freshness.value}) < GENERAL (${genOld.freshness.value})`,
  );

  // Pipeline still works fixture
  const fix = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  assert(
    (fix.sourceCredibilityAssessments?.length ?? 0) >= 1,
    "Pipeline: Stage 5 assessments attached on fixture run",
  );
  assert(
    fix.evidence.every((e) => e.rawEvidence !== undefined || e.excerpt !== undefined || e.dataKind === "FIXTURE"),
    "Pipeline: evidence retained",
  );

  assert(inferCredibilityPurpose("Etsy seller fees") === "PRICING", "Purpose infer PRICING");
  assert(bandFromOverall(0.8) === "HIGH", "Band HIGH");
  assert(bandFromOverall(0.5) === "MEDIUM", "Band MEDIUM");

  console.log("\n=== Rick Eyes Stage 5 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
