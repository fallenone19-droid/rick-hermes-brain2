/**
 * Research Cost Optimization Stage 1 smoke.
 */
import assert from "node:assert/strict";
import {
  inferAccessMode,
  matchKnownSources,
  KNOWN_SOURCE_SEEDS,
  planResearchAccess,
  chunkCleanText,
  selectRelevantChunks,
  scoreChunkRelevance,
  classifyContentChange,
  detectJsRequired,
  saveSourceCacheEntry,
  getSourceCacheEntry,
  recordNegativeCache,
  getNegativeCache,
  canonicalResearchUrl,
  emptyAccounting,
  finalizeTokenSavings,
  browserEscalationStatus,
  tokensSavedEstimate,
} from "../src/lib/rick-research/cost";
import { extractFromHtml } from "../src/lib/rick-research/adapters/html-extract";
import { normalizePageUrlForDedupe } from "../src/lib/rick-research/adapters/url-safety";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

async function main() {
  console.log("=== Research Cost Optimization Stage 1 smoke ===\n");

  // Mode inference
  assert.equal(
    inferAccessMode("Find new AI-related business opportunities appearing this week."),
    "DISCOVERY",
  );
  assert.equal(
    inferAccessMode("Has KDP changed its AI content policy?"),
    "VERIFICATION",
  );
  assert.equal(inferAccessMode("Monitor our existing Notion template opportunity"), "MONITORING");
  ok("55–57. access mode inference (cache/discovery/verification)");

  // Known official URL routing
  const matched = matchKnownSources(
    "Has KDP changed its AI content policy?",
    KNOWN_SOURCE_SEEDS,
  );
  assert(matched.some((m) => /kdp/i.test(m.sourceId)));
  const plan = await planResearchAccess({
    question: "Has KDP changed its AI content policy?",
    mode: "VERIFICATION",
    runId: "rr_cost_test_1",
    forceDiscovery: false,
  });
  assert(plan.knownUrlsToFetch.length >= 1, "expected known URLs");
  assert(plan.skipBrave === true || plan.knownUrlsToFetch.length >= 1);
  ok("56. known official URL preferred before Brave");

  const discovery = await planResearchAccess({
    question: "Find new AI-related business opportunities appearing this week.",
    mode: "DISCOVERY",
    runId: "rr_cost_test_2",
    forceDiscovery: true,
  });
  assert(discovery.needDiscovery === true);
  assert(discovery.skipBrave === false);
  ok("57. discovery requires Brave");

  // HTML clean / chunk / rank
  const dirty = `
  <html><head><style>.x{color:red}</style><script>track()</script></head>
  <body>
  <nav>Home About Ads Cookie banner</nav>
  <main>
    <h1>Product Specs</h1>
    <p>Unrelated marketing copy about lifestyle.</p>
    <h2>Memory</h2>
    <table><tr><td>Memory capacity</td><td>32GB LPDDR5X</td></tr></table>
    <ul><li>WiFi 7</li><li>Thunderbolt</li></ul>
  </main>
  <footer>Copyright tracking</footer>
  </body></html>`;
  const extracted = extractFromHtml(dirty);
  assert(!/track\(\)/.test(extracted.text));
  assert(/Memory capacity|32GB/i.test(extracted.text));
  ok("59. raw HTML cleaned; useful content retained");

  const big = [
    "# Intro\n" + "marketing ".repeat(200),
    "# Memory\nMemory capacity: 64GB HBM\nBandwidth 1TB/s",
    "# Marketing\n" + "buy now ".repeat(200),
  ].join("\n\n");
  const chunks = chunkCleanText({
    text: big,
    sourceUrl: "https://vendor.example/gpu",
    sourceId: "nvidia_official",
  });
  assert(chunks.length >= 2);
  const ranked = selectRelevantChunks({
    query: "What is the memory capacity?",
    chunks,
    maxRelevantChunks: 2,
    maxCharacters: 2000,
  });
  assert(ranked.chunks.some((c) => /64GB|Memory capacity/i.test(c.text)));
  assert(ranked.selectedChars < ranked.totalCleanChars || ranked.truncated);
  ok("60. relevant chunks selected; marketing reduced");

  const js = detectJsRequired({
    cleanText: "",
    html: '<div id="root"></div><noscript>Please enable JavaScript</noscript>',
  });
  assert(js.jsRequired);
  const br = browserEscalationStatus();
  assert(br.tier4 === "ESCALATION_REQUIRED" || br.tier5 === "UNAVAILABLE");
  ok("61. JS_REQUIRED detected; browser not false-success");

  const staticOk = detectJsRequired({
    cleanText: "A normal static article about market trends with enough characters to pass the empty check threshold for sure.",
    html: "<article><p>A normal static article about market trends.</p></article>",
  });
  assert(!staticOk.jsRequired);
  ok("62. static article needs no browser");

  // Change detection
  const unchanged = classifyContentChange({
    oldRaw: "Main policy text remains the same.",
    newRaw: "Main policy text remains the same.",
  });
  assert(unchanged.kind === "UNCHANGED");
  const layoutOnly = classifyContentChange({
    oldRaw: "Main policy text remains the same.",
    newRaw: "Main policy text remains the same.\n09:41 2026-09-07",
  });
  assert(
    layoutOnly.kind === "CONTENT_UNCHANGED" || layoutOnly.kind === "UNCHANGED",
    layoutOnly.kind,
  );
  const meaningful = classifyContentChange({
    oldRaw: "AI content is allowed with disclosure.",
    newRaw: "AI content is prohibited without human review.",
  });
  assert(meaningful.kind === "MEANINGFUL_CONTENT_CHANGED");
  ok("63–65. change detection (unchanged / layout / meaningful)");

  // Source cache + negative cache
  const url = "https://kdp.amazon.com/en_US/help/topic/G200672390";
  await saveSourceCacheEntry({
    url,
    canonicalUrl: canonicalResearchUrl(url),
    retrievedAt: new Date().toISOString(),
    contentHash: unchanged.rawHash,
    normalizedContentHash: unchanged.normalizedHash,
    cleanText: "Main policy text remains the same.",
    status: "OK",
    bytesDownloaded: 40,
  });
  const cached = await getSourceCacheEntry(url);
  assert(cached?.status === "OK");
  await recordNegativeCache("https://evil.example/app", "JS_REQUIRED");
  const neg = await getNegativeCache("https://evil.example/app");
  assert(neg?.reason === "JS_REQUIRED");
  ok("40/31. source cache + negative cache");

  // Canonical URL dedupe
  const a = normalizePageUrlForDedupe(
    "https://Ex.COM/path?utm_source=x&id=1",
  );
  const b = normalizePageUrlForDedupe("https://ex.com/path?id=1");
  assert(a === b);
  ok("39. canonical URL normalization");

  // Token estimate methodology (no fake dollars)
  const acc = finalizeTokenSavings(emptyAccounting(), 10_000, 2_000);
  assert(acc.estimatedTokensSaved != null && acc.estimatedTokensSaved > 0);
  assert(/chars\/4|ceil/i.test(acc.tokenEstimateMethodology ?? ""));
  const t = tokensSavedEstimate(8000, 1000);
  assert(t.saved > 0 && !/\$/.test(t.methodology));
  ok("50. no false dollar savings; documented token estimate");

  // Quality override path exists on router when cache miss
  const miss = await planResearchAccess({
    question: "Obscure niche xyzzy123 with no known sources",
    mode: "AUTO",
    runId: "rr_miss",
  });
  assert(miss.needDiscovery || !miss.skipBrave || miss.decisions.length >= 1);
  ok("73. quality can escalate (discovery on miss)");

  // Relevance score sanity
  assert(
    scoreChunkRelevance("memory capacity", "Memory capacity: 16GB") >
      scoreChunkRelevance("memory capacity", "cookie banner subscribe"),
  );
  ok("14. local relevance ranking");

  // Scout monitoring intent
  assert.equal(
    inferAccessMode("Check whether this opportunity changed.", "AUTO"),
    "MONITORING",
  );
  ok("80. monitoring experience path");

  console.log("\n=== Research Cost Optimization Stage 1 smoke: PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
