/**
 * Rick Eyes Stage 4 — PAGE_FETCH smoke (mocked HTTP).
 * Run: npm run smoke:eyes-stage4
 */
import {
  PAGE_FETCH_CONCURRENCY,
  PAGE_FETCH_SOURCE_ID,
  executePageFetches,
  extractFromHtml,
  fetchResearchPage,
  getSourceDescriptor,
  runResearch,
  validateResearchPageUrl,
} from "../src/lib/rick-research";
import type { ResearchEvidence } from "../src/lib/rick-research";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

function htmlResponse(html: string, init?: ResponseInit & { url?: string }) {
  return new Response(html, {
    status: init?.status ?? 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
}

function mockFetchMap(
  handlers: Record<string, (reqUrl: string) => Promise<Response> | Response>,
): typeof fetch {
  return async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    for (const [prefix, fn] of Object.entries(handlers)) {
      if (url.startsWith(prefix) || url === prefix) return fn(url);
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
}

async function main() {
  console.log("=== Rick Eyes Stage 4 PAGE_FETCH smoke ===\n");

  // Test 1 — PAGE_FETCH adapter registered
  const desc = getSourceDescriptor(PAGE_FETCH_SOURCE_ID);
  assert(!!desc, "Test 1: PAGE_FETCH adapter registered (web_page_fetch)");
  assert(desc!.capabilities.includes("PAGE_FETCH"), "Test 1b: capability PAGE_FETCH");

  // Test 2 — valid HTTPS accepted
  const httpsOk = validateResearchPageUrl("https://example.com/article");
  assert(httpsOk.ok === true, "Test 2: valid HTTPS accepted");

  // Test 3 — invalid scheme rejected
  const js = validateResearchPageUrl("javascript:alert(1)");
  assert(js.ok === false && js.status === "INVALID_URL", "Test 3: invalid scheme rejected");
  const file = validateResearchPageUrl("file:///etc/passwd");
  assert(file.ok === false, "Test 3b: file: rejected");

  // Test 4 — localhost rejected (no HTTP)
  let fetched = false;
  const local = await fetchResearchPage(
    { url: "http://127.0.0.1:9/secret", runId: "rr_ssrf" },
    {
      fetchImpl: async () => {
        fetched = true;
        return new Response("nope");
      },
    },
  );
  assert(
    local.status === "BLOCKED_PRIVATE_TARGET" || local.status === "INVALID_URL",
    `Test 4: localhost rejected (got ${local.status})`,
  );
  assert(!fetched, "Test 4 CRITICAL: no HTTP request for 127.0.0.1");

  // Test 5 — private/internal rejected
  const priv = validateResearchPageUrl("http://192.168.1.10/x");
  assert(
    priv.ok === false && priv.status === "BLOCKED_PRIVATE_TARGET",
    "Test 5: private IPv4 rejected",
  );
  const meta = validateResearchPageUrl("http://169.254.169.254/latest/meta-data/");
  assert(
    meta.ok === false && meta.status === "BLOCKED_PRIVATE_TARGET",
    "Test 5b: cloud metadata IP rejected",
  );

  // Test 6 — redirect preserves requested/final URL
  const redir = await fetchResearchPage(
    { url: "https://example.com/start", runId: "rr_redir", query: "q" },
    {
      fetchImpl: mockFetchMap({
        "https://example.com/start": () =>
          new Response(null, {
            status: 302,
            headers: { Location: "https://example.com/final-article" },
          }),
        "https://example.com/final-article": () =>
          htmlResponse(
            "<html><head><title>Final Title</title></head><body><article><p>Redirected article body with enough text for usefulness.</p></article></body></html>",
          ),
      }),
    },
  );
  assert(redir.status === "SUCCESS", `Test 6: redirect SUCCESS (got ${redir.status})`);
  assert(redir.requestedUrl === "https://example.com/start", "Test 6: requested URL preserved");
  assert(redir.finalUrl === "https://example.com/final-article", "Test 6: final URL after redirect");
  assert(
    redir.evidence?.metadata?.requestedUrl === "https://example.com/start",
    "Test 6: metadata requestedUrl",
  );
  assert(
    redir.evidence?.metadata?.finalUrl === "https://example.com/final-article",
    "Test 6: metadata finalUrl",
  );

  // Test 7 — normal HTML extracted
  const article = await fetchResearchPage(
    { url: "https://news.example.com/a", runId: "rr_html", query: "trends" },
    {
      fetchImpl: async () =>
        htmlResponse(`<!doctype html><html><head><title>AI Trends 2026</title></head>
<body><nav>Menu Home About</nav>
<main><h1>AI Trends</h1><p>Artificial intelligence video channels are growing across education niches.</p>
<ul><li>Short form</li><li>Series formats</li></ul></main>
<script>window.SECRET="leak"</script>
<style>.x{color:red}</style>
<footer>Cookie accept all</footer></body></html>`),
    },
  );
  assert(article.status === "SUCCESS", "Test 7: normal HTML extracted");
  assert(/AI Trends/i.test(article.page?.title ?? ""), "Test 7: page title");
  assert(/Artificial intelligence video/i.test(article.page?.text ?? ""), "Test 7: paragraph text");

  // Test 8 — script/style excluded
  assert(!/SECRET/i.test(article.page?.text ?? ""), "Test 8: script content excluded");
  assert(!/color:red/i.test(article.page?.text ?? ""), "Test 8: style content excluded");

  // Direct extract check
  const ex = extractFromHtml(
    "<html><body><script>evil()</script><p>Hello world content here for length.</p></body></html>",
  );
  assert(!/evil/i.test(ex.text), "Test 8b: extractFromHtml drops script");

  // Test 9 — plain text supported
  const plain = await fetchResearchPage(
    { url: "https://example.com/notes.txt", runId: "rr_txt" },
    {
      fetchImpl: async () =>
        new Response(
          "Plain text research notes about online business trends and channels. Enough chars.",
          { status: 200, headers: { "Content-Type": "text/plain" } },
        ),
    },
  );
  assert(plain.status === "SUCCESS", "Test 9: plain text supported");
  assert(/online business trends/i.test(plain.page?.text ?? ""), "Test 9: plain body");

  // Test 10 — unsupported binary rejected
  const bin = await fetchResearchPage(
    { url: "https://example.com/file.pdf", runId: "rr_bin" },
    {
      fetchImpl: async () =>
        new Response("%PDF-1.4", {
          status: 200,
          headers: { "Content-Type": "application/pdf" },
        }),
    },
  );
  assert(bin.status === "UNSUPPORTED_CONTENT", "Test 10: unsupported binary rejected");

  // Test 11 — empty extraction → NO_CONTENT
  const empty = await fetchResearchPage(
    { url: "https://example.com/empty", runId: "rr_empty" },
    {
      fetchImpl: async () =>
        htmlResponse("<html><head><title>x</title></head><body><script>a()</script></body></html>"),
    },
  );
  assert(empty.status === "NO_CONTENT", "Test 11: empty extraction → NO_CONTENT");
  assert(!empty.evidence, "Test 11: no fake evidence");

  // Test 12 — timeout mapped
  const timeout = await fetchResearchPage(
    { url: "https://example.com/slow", runId: "rr_to", timeoutMs: 50 },
    {
      timeoutMs: 50,
      fetchImpl: async () => {
        const err = new Error("The operation was aborted due to timeout");
        err.name = "TimeoutError";
        throw err;
      },
    },
  );
  assert(timeout.status === "TIMEOUT", `Test 12: timeout mapped (got ${timeout.status})`);

  // Test 13 — 403 mapped
  const forbidden = await fetchResearchPage(
    { url: "https://example.com/paywall", runId: "rr_403" },
    { fetchImpl: async () => new Response("no", { status: 403 }) },
  );
  assert(forbidden.status === "BLOCKED", "Test 13: 403 mapped to BLOCKED");

  // Test 14 — 429 mapped
  const rate = await fetchResearchPage(
    { url: "https://example.com/rl", runId: "rr_429" },
    { fetchImpl: async () => new Response("slow down", { status: 429 }) },
  );
  assert(rate.status === "RATE_LIMITED", "Test 14: 429 mapped to RATE_LIMITED");

  // Test 15 — oversized content handled safely
  const huge = "A".repeat(2_000_000);
  const oversized = await fetchResearchPage(
    { url: "https://example.com/huge", runId: "rr_huge" },
    {
      maxBytes: 50_000,
      maxTextChars: 5_000,
      fetchImpl: async () =>
        htmlResponse(
          `<html><body><p>${huge}</p></body></html>`,
        ),
    },
  );
  assert(
    oversized.status === "SUCCESS" || oversized.status === "NO_CONTENT",
    `Test 15: oversized handled (got ${oversized.status})`,
  );
  if (oversized.status === "SUCCESS") {
    assert(
      (oversized.bytesRetrieved ?? 0) <= 50_000,
      "Test 15: bytes capped",
    );
  }

  // Test 16 — truncation explicitly labeled
  const trunc = await fetchResearchPage(
    { url: "https://example.com/long", runId: "rr_trunc" },
    {
      maxTextChars: 120,
      fetchImpl: async () =>
        htmlResponse(
          `<html><body><p>${"Useful research paragraph. ".repeat(40)}</p></body></html>`,
        ),
    },
  );
  assert(trunc.status === "SUCCESS", "Test 16: long page SUCCESS");
  assert(trunc.page?.truncated === true, "Test 16: truncation explicitly labeled");
  assert(trunc.evidence?.metadata?.truncated === true, "Test 16: evidence metadata truncated");

  // Test 17–19 — LIVE evidence
  assert(article.evidence?.dataKind === "LIVE", "Test 17: successful page creates LIVE evidence");
  assert(
    typeof article.evidence?.retrievedAt === "string" &&
      article.evidence.retrievedAt.includes("T"),
    "Test 18: retrievedAt present",
  );
  assert(
    typeof article.evidence?.rawEvidence === "string" &&
      /Artificial intelligence video/i.test(article.evidence.rawEvidence),
    "Test 19: rawEvidence contains extracted page text",
  );

  // Test 20–21 — search vs page + provenance
  const searchEvidence: ResearchEvidence = {
    id: "evidence_search_123",
    runId: "rr_prov",
    query: "AI history YouTube channel trends",
    title: "Search says Market grew 400%",
    sourceName: "example.com",
    sourceType: "web",
    url: "https://example.com/article-real",
    dataKind: "LIVE",
    retrievedAt: new Date().toISOString(),
    excerpt: "Market grew 400%.",
    claims: [],
    metadata: {
      evidenceKind: "SEARCH_RESULT",
      searchProvider: "brave",
    },
  };

  const pageFromSearch = await fetchResearchPage(
    {
      url: searchEvidence.url!,
      runId: "rr_prov",
      query: searchEvidence.query,
      discoveredFromEvidenceId: searchEvidence.id,
      searchTitle: searchEvidence.title,
    },
    {
      fetchImpl: async () =>
        htmlResponse(
          `<html><head><title>Actual Page Title</title></head>
<body><main><p>This page discusses channel formats but does not claim a 400 percent market growth figure at all.</p></main></body></html>`,
        ),
    },
  );
  assert(pageFromSearch.status === "SUCCESS", "Test 20 setup: page fetch ok");
  assert(
    pageFromSearch.evidence?.metadata?.evidenceKind === "PAGE_CONTENT",
    "Test 20: page evidence kind PAGE_CONTENT (separate from search)",
  );
  assert(
    pageFromSearch.evidence?.metadata?.discoveredFromEvidenceId ===
      "evidence_search_123",
    "Test 21 CRITICAL: provenance link search→page retained",
  );
  assert(
    !/400%/i.test(pageFromSearch.evidence?.rawEvidence ?? ""),
    "Test 34 CRITICAL: snippet claim not injected into page evidence",
  );
  assert(
    searchEvidence.excerpt === "Market grew 400%.",
    "Test 34: search snippet evidence unchanged",
  );
  assert(
    pageFromSearch.evidence?.title === "Actual Page Title",
    "Test 15b: prefer fetched page title over search title",
  );
  assert(
    pageFromSearch.evidence?.metadata?.searchTitle === searchEvidence.title,
    "Test 15c: search title preserved separately",
  );

  // Test 22 — duplicate final URL not fetched repeatedly
  let fetchCount = 0;
  const batchDup = await executePageFetches({
    runId: "rr_dup",
    query: "q",
    maxPages: 5,
    concurrency: 2,
    targets: [
      { url: "https://example.com/same", discoveredFromEvidenceId: "a" },
      { url: "https://example.com/same/", discoveredFromEvidenceId: "b" },
      { url: "https://example.com/same?utm_source=x", discoveredFromEvidenceId: "c" },
    ],
    pageFetchDeps: {
      fetchImpl: async () => {
        fetchCount += 1;
        return htmlResponse(
          "<html><body><p>Same page content with enough characters for usefulness here.</p></body></html>",
        );
      },
    },
  });
  assert(fetchCount === 1, `Test 22: duplicate URL fetched once (got ${fetchCount})`);
  assert(batchDup.skippedDuplicates >= 1, "Test 22: skippedDuplicates counted");
  assert(batchDup.succeeded === 1, "Test 22: one SUCCESS evidence");

  // Test 23–24 — multiple pages + concurrency
  let concurrent = 0;
  let maxConcurrent = 0;
  const multi = await executePageFetches({
    runId: "rr_multi",
    query: "q",
    maxPages: 5,
    concurrency: 3,
    targets: [1, 2, 3, 4, 5].map((n) => ({
      url: `https://example.com/p${n}`,
      discoveredFromEvidenceId: `ev_${n}`,
    })),
    pageFetchDeps: {
      fetchImpl: async (input) => {
        concurrent += 1;
        maxConcurrent = Math.max(maxConcurrent, concurrent);
        await new Promise((r) => setTimeout(r, 30));
        concurrent -= 1;
        const url = String(input);
        if (url.includes("p3")) return new Response("no", { status: 403 });
        if (url.includes("p5")) {
          const err = new Error("timeout");
          err.name = "TimeoutError";
          throw err;
        }
        return htmlResponse(
          `<html><body><p>Page body for ${url} with enough useful text content.</p></body></html>`,
        );
      },
    },
  });
  assert(multi.attempted === 5, "Test 23: multiple pages supported (5 attempted)");
  assert(multi.succeeded === 3, `Test 23: 3 succeed (got ${multi.succeeded})`);
  assert(multi.failed === 2, `Test 23: 2 fail (got ${multi.failed})`);
  assert(multi.status === "PARTIAL", "Test 25: partial fetch set → PARTIAL");
  assert(
    maxConcurrent <= 3 && maxConcurrent <= PAGE_FETCH_CONCURRENCY,
    `Test 24: bounded concurrency enforced (maxConcurrent=${maxConcurrent})`,
  );

  // Test 26 — zero successful pages → FAILED
  const zero = await executePageFetches({
    runId: "rr_zero",
    targets: [{ url: "https://example.com/x" }],
    pageFetchDeps: {
      fetchImpl: async () => new Response("no", { status: 403 }),
    },
  });
  assert(zero.status === "FAILED", "Test 26: zero successful pages → FAILED");
  assert(zero.evidence.length === 0, "Test 26: no evidence");

  // Test 27 — search-only fallback labeled via runResearch
  process.env.BRAVE_SEARCH_API_KEY = "stage4-test-key";
  const searchOnly = await runResearch({
    question: "AI history YouTube channel trends",
    mode: "live",
    maxPages: 2,
    braveDeps: {
      apiKey: "stage4-test-key",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            web: {
              results: [
                {
                  title: "A",
                  url: "https://example.com/a",
                  description: "snippet A",
                },
                {
                  title: "B",
                  url: "https://example.com/b",
                  description: "snippet B",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    },
    pageFetchDeps: {
      fetchImpl: async () => new Response("blocked", { status: 403 }),
    },
  });
  assert(searchOnly.status === "partial", "Test 27: search-only → partial status");
  assert(
    searchOnly.evidence.some((e) => e.metadata?.evidenceKind === "SEARCH_RESULT"),
    "Test 27: search evidence retained",
  );
  assert(
    !searchOnly.evidence.some((e) => e.metadata?.evidenceKind === "PAGE_CONTENT"),
    "Test 27: no page evidence when all blocked",
  );
  assert(
    searchOnly.warnings.some((w) =>
      /could not be verified\/read|source pages could not/i.test(w),
    ),
    "Test 27: search-only fallback explicitly labeled",
  );

  // Partial success run
  const partialRun = await runResearch({
    question: "AI history YouTube channel trends",
    mode: "live",
    maxPages: 3,
    braveDeps: {
      apiKey: "stage4-test-key",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            web: {
              results: [
                { title: "A", url: "https://example.com/ok1", description: "s" },
                { title: "B", url: "https://example.com/ok2", description: "s" },
                { title: "C", url: "https://example.com/block", description: "s" },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    },
    pageFetchDeps: {
      fetchImpl: async (input) => {
        const u = String(input);
        if (u.includes("block")) return new Response("no", { status: 403 });
        return htmlResponse(
          `<html><head><title>Opened</title></head><body><p>Extracted page content about channels for ${u}.</p></body></html>`,
        );
      },
    },
  });
  assert(partialRun.status === "partial", "DoD: partial when one page blocked");
  assert(
    partialRun.evidence.filter((e) => e.metadata?.evidenceKind === "PAGE_CONTENT").length === 2,
    "DoD: 2 pages extracted",
  );
  assert(
    partialRun.evidence.filter((e) => e.metadata?.evidenceKind === "SEARCH_RESULT").length >= 3,
    "DoD: search snippets remain separate",
  );

  delete process.env.BRAVE_SEARCH_API_KEY;

  // Test 28 — fixture research still works
  const fixtureRun = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  assert(
    fixtureRun.status === "completed" || fixtureRun.status === "partial",
    "Test 28: fixture research still works",
  );
  assert(
    fixtureRun.evidence.some((e) => e.dataKind === "FIXTURE"),
    "Test 28: FIXTURE evidence present",
  );

  // Redirect to private target blocked
  let privateHopFetch = false;
  const redirPrivate = await fetchResearchPage(
    { url: "https://example.com/jump", runId: "rr_redir_priv" },
    {
      fetchImpl: mockFetchMap({
        "https://example.com/jump": () =>
          new Response(null, {
            status: 302,
            headers: { Location: "http://127.0.0.1/admin" },
          }),
        "http://127.0.0.1/admin": () => {
          privateHopFetch = true;
          return new Response("pwn");
        },
      }),
    },
  );
  assert(
    redirPrivate.status === "BLOCKED_PRIVATE_TARGET",
    `Test SSRF redirect: blocked (got ${redirPrivate.status})`,
  );
  assert(!privateHopFetch, "Test SSRF redirect: never fetched private hop");

  console.log("\n=== Rick Eyes Stage 4 smoke PASS ===");
  console.log("(Tests 29–31: run eyes-stage1/2/3 audits in regression)");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
