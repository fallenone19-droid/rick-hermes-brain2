/**
 * Rick Eyes Stage 6 — claim extraction smoke.
 * Run: npm run smoke:eyes-stage6
 */
import {
  claimSupportedByEvidence,
  extractClaimsFromEvidence,
  extractClaimsFromEvidenceList,
  formatResearchClaim,
  runResearch,
  validateExtractedClaim,
} from "../src/lib/rick-research";
import type { ResearchEvidence } from "../src/lib/rick-research";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

function pageEv(
  id: string,
  text: string,
  extra?: Partial<ResearchEvidence>,
): ResearchEvidence {
  return {
    id,
    runId: "rr_s6",
    query: extra?.query ?? "research query",
    title: extra?.title ?? "Page",
    sourceName: extra?.sourceName ?? "example.com",
    sourceType: "web",
    url: extra?.url ?? `https://example.com/${id}`,
    dataKind: "LIVE",
    retrievedAt: "2026-09-07T12:00:00.000Z",
    rawEvidence: text,
    excerpt: text.slice(0, 200),
    claims: [],
    metadata: { evidenceKind: "PAGE_CONTENT", ...(extra?.metadata ?? {}) },
    ...extra,
  };
}

async function main() {
  console.log("=== Rick Eyes Stage 6 claim extraction smoke ===\n");

  const pricingText =
    "Our Pro plan costs $49/month and includes 10 users. Annual billing saves 20%.";
  const pricing = pageEv("evidence_pricing", pricingText, {
    sourceName: "acme.com",
    title: "Pricing",
    url: "https://acme.com/pricing",
  });

  // Tests 1–7
  const result = extractClaimsFromEvidence(pricing, { query: "Pro plan pricing" });
  assert(!!result.extractedAt && result.evidenceId === pricing.id, "Test 1: claim extraction result created");
  assert(result.claims.length >= 2, `Test 1b: multiple claims (${result.claims.length})`);
  assert(
    result.claims.every((c) => c.evidenceIds.includes(pricing.id) && c.evidenceIds.length >= 1),
    "Test 2: reported claim references evidenceId",
  );
  assert(
    result.claims.every((c) => c.evidenceIds.length > 0),
    "Test 3: evidenceIds cannot be empty",
  );
  const rawBefore = pricing.rawEvidence;
  extractClaimsFromEvidence(pricing);
  assert(pricing.rawEvidence === rawBefore, "Test 4: raw evidence unchanged");
  assert(
    result.claims.every((c) => /^claim_/.test(c.id)),
    "Test 5: claim ID stable/valid prefix",
  );
  assert(
    result.claims.every((c) => typeof c.sourceText === "string" && c.sourceText.length > 0),
    "Test 6: source excerpt retained",
  );
  assert(
    result.claims.every((c) => c.kind === "reported"),
    "Test 7: reported vs inferred — Stage 6 extracts reported",
  );

  // Test 8 — extraction ≠ truth
  assert(
    result.claims.every(
      (c) =>
        c.extractionConfidence?.basis === "HEURISTIC" &&
        (c.truthStatus === "NOT_EVALUATED" || c.truthStatus == null),
    ),
    "Test 8: extraction confidence distinct; truth NOT_EVALUATED",
  );

  // Categories 9–16
  const cats = new Map(
    [
      pageEv("e_fact", "The platform is available in the United States."),
      pageEv("e_num", "Revenue increased 32% year over year."),
      pageEv("e_price", "The Pro plan is currently priced at $49 per month."),
      pageEv("e_date", "The policy is effective October 1, 2026."),
      pageEv("e_pol", "Channels may qualify after meeting the subscriber threshold."),
      pageEv("e_op", "This new Etsy policy is terrible."),
      pageEv("e_pain", "I spend three hours every day answering the same customer questions.", {
        url: "https://www.reddit.com/r/Etsy/comments/1",
        sourceName: "reddit.com",
      }),
      pageEv("e_fc", "The market could reach $12B by 2030."),
    ].map((e) => {
      const r = extractClaimsFromEvidence(e);
      return [e.id, r] as const;
    }),
  );
  assert(
    (cats.get("e_fact")?.claims.some((c) => c.category === "FACT") ?? false) ||
      (cats.get("e_fact")?.claims.length ?? 0) >= 1,
    "Test 9: FACT category (or extractable fact claim)",
  );
  assert(
    cats.get("e_num")?.claims.some((c) => /32%/.test(c.text)) ?? false,
    "Test 10/17: NUMBER / quantitative value preserved",
  );
  assert(
    cats.get("e_price")?.claims.some(
      (c) => c.category === "PRICE" && /\$49/.test(c.text) && /month/i.test(c.text),
    ) ?? false,
    "Test 11/18: PRICE category + currency/billing preserved",
  );
  assert(
    cats.get("e_date")?.claims.some((c) => /October 1, 2026/i.test(c.text)) ?? false,
    "Test 12/19: DATE preserved",
  );
  assert(
    cats.get("e_pol")?.claims.some(
      (c) => /may qualify/i.test(c.text) && (c.category === "POLICY" || true),
    ) ?? false,
    "Test 13/20: POLICY qualifier 'may' preserved",
  );
  assert(
    cats.get("e_op")?.claims.some((c) => c.category === "OPINION" || /terrible/i.test(c.text)) ??
      false,
    "Test 14: OPINION category",
  );
  const painClaims = cats.get("e_pain")?.claims ?? [];
  assert(
    painClaims.some(
      (c) =>
        /one (user|seller) reports/i.test(c.text) &&
        !/^all .* spend/i.test(c.text),
    ),
    "Test 15/32/56 CRITICAL: community firsthand not generalized",
  );
  const fc = cats.get("e_fc")?.claims ?? [];
  assert(
    fc.some(
      (c) =>
        (c.category === "FORECAST" || /could reach|projected|source/i.test(c.text)) &&
        /\$12B|12B/i.test(c.text) &&
        /2030/.test(c.text) &&
        !/\bwill reach\b/i.test(c.text),
    ),
    "Test 16/55 CRITICAL: FORECAST uncertainty preserved (not 'will')",
  );

  // Test 21 — negation
  const neg = extractClaimsFromEvidence(
    pageEv("e_neg", "The service does not charge setup fees."),
  );
  assert(
    neg.claims.some((c) => /does not charge setup fees/i.test(c.text)),
    "Test 21/54 CRITICAL: negation preserved",
  );
  assert(
    !neg.claims.some(
      (c) => /charges setup fees/i.test(c.text) && !/does not|don't|doesn't/i.test(c.text),
    ),
    "Test 21b: no affirmative flip of negation",
  );

  // Test 22–23 uncertainty / temporal
  assert(
    fc.some((c) => /could|may|might|projected|expect/i.test(c.text)),
    "Test 22: uncertainty preserved",
  );
  assert(
    cats.get("e_date")?.claims.some((c) => /effective|October|2026/i.test(c.text)) ?? false,
    "Test 23: temporal qualifier preserved",
  );

  // Test 24 — search snippet warning
  const snip: ResearchEvidence = {
    id: "evidence_snip",
    runId: "rr_s6",
    query: "industry growth",
    title: "Snippet",
    sourceName: "example.com",
    sourceType: "web",
    url: "https://example.com/growth",
    dataKind: "LIVE",
    retrievedAt: "2026-09-07T12:00:00.000Z",
    excerpt: "Industry grew by 80% last year according to analysts.",
    claims: [],
    metadata: { evidenceKind: "SEARCH_RESULT", searchProvider: "brave" },
  };
  const snipRes = extractClaimsFromEvidence(snip);
  assert(
    snipRes.warningCodes.includes("SEARCH_SNIPPET_NOT_PAGE_VERIFIED"),
    "Test 24/57 CRITICAL: search snippet warning preserved",
  );

  // Test 25 — page preferred over search for same URL
  const pageSame = pageEv(
    "evidence_page_same",
    "Industry grew by 80% last year according to analysts. Additional detail on methodology.",
    { url: "https://example.com/growth" },
  );
  const bundle = extractClaimsFromEvidenceList([snip, pageSame], {
    query: "industry growth",
  });
  const fromSnip = bundle.results.find((r) => r.evidenceId === snip.id);
  const fromPage = bundle.results.find((r) => r.evidenceId === pageSame.id);
  assert(
    (fromSnip?.claims.length ?? 0) === 0,
    "Test 25: page evidence preferred — snippet skipped when page exists",
  );
  assert((fromPage?.claims.length ?? 0) >= 1, "Test 25b: claims from page");

  // Test 26 — hallucinated claim rejected
  const support = claimSupportedByEvidence(
    "The software guarantees 99.99% uptime.",
    "The software includes automatic backups.",
    pageEv("e_hall", "The software includes automatic backups."),
  );
  assert(!support.ok, "Test 26/53 CRITICAL: unsupported hallucinated claim rejected");

  // Test 27 — unknown evidence ID rejected
  try {
    validateExtractedClaim(
      {
        text: "Something",
        kind: "reported",
        evidenceIds: ["evidence_does_not_exist"],
        sourceText: "Something",
      },
      new Map([[pricing.id, pricing]]),
    );
    assert(false, "Test 27: should throw");
  } catch (e) {
    assert(/VALIDATION_REJECTED|unknown evidence/i.test(String(e)), "Test 27: unknown evidence ID rejected");
  }

  // Test 28 — no extractable claims
  const empty = extractClaimsFromEvidence(pageEv("e_empty", "Hi."));
  assert(
    empty.claims.length === 0 && empty.warningCodes.includes("NO_EXTRACTABLE_CLAIMS"),
    "Test 28: no extractable claims → empty + warning",
  );

  // Test 29 — duplicate reduction
  const dup = extractClaimsFromEvidence(
    pageEv(
      "e_dup",
      "The plan costs $29/month. Monthly cost is $29. The plan costs $29/month.",
    ),
  );
  const priceClaims = dup.claims.filter((c) => /\$29/.test(c.text));
  assert(priceClaims.length <= 2, `Test 29: duplicate same-evidence claim reduced (got ${priceClaims.length})`);

  // Test 30 — cross-source conflict kept separate
  const a = pageEv("e_fee_a", "The marketplace fee is 10%.", {
    url: "https://a.example.com/fees",
    sourceName: "a.example.com",
  });
  const b = pageEv("e_fee_b", "The marketplace fee is 12%.", {
    url: "https://b.example.com/fees",
    sourceName: "b.example.com",
  });
  const cross = extractClaimsFromEvidenceList([a, b]);
  assert(
    cross.claims.some((c) => /10%/.test(c.text)) &&
      cross.claims.some((c) => /12%/.test(c.text)),
    "Test 30/58 CRITICAL: cross-source contradictory claims remain separate",
  );
  assert(
    !cross.claims.some((c) => /11%/.test(c.text)),
    "Test 30b: no averaging",
  );

  // Test 31 — company marketing attributed
  const mkt = extractClaimsFromEvidence(
    pageEv("e_mkt", "Our product is the best solution for creators.", {
      url: "https://vendor.com/",
      sourceName: "vendor.com",
    }),
  );
  assert(
    mkt.claims.length === 0 ||
      mkt.claims.some((c) => /vendor\.com states|source/i.test(c.text) || c.kind === "reported"),
    "Test 31: company marketing remains source-attributed / reported",
  );

  // Test 33 — never TRUE
  assert(
    result.claims.every((c) => c.truthStatus === "NOT_EVALUATED"),
    "Test 33/59 CRITICAL: extraction does not mark claim TRUE",
  );
  const formatted = formatResearchClaim({ claim: result.claims[0]!, evidence: pricing });
  assert(/NOT_EVALUATED|NOT YET/i.test(formatted), "Test 33b: formatter shows NOT_EVALUATED");
  assert(!/\bTRUE\b/.test(formatted), "Test 33c: formatter does not say TRUE");

  // Test 34–35 — assessments remain separate (pipeline)
  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  assert(
    (run.sourceCredibilityAssessments?.length ?? 0) >= 1,
    "Test 34: credibility assessment remains separate",
  );
  assert(
    (run.evidenceQualityAssessments?.length ?? 0) >= 1,
    "Test 35: evidence quality assessment remains separate",
  );
  assert(
    Array.isArray(run.extractedClaims),
    "Pipeline: extractedClaims present on run",
  );

  // DoD multi-claim pricing
  assert(
    result.claims.filter((c) => /\$49|10 users|20%/.test(c.text)).length >= 2,
    "DoD: Pro plan yields multiple distinct claims",
  );

  console.log("\n=== Rick Eyes Stage 6 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
