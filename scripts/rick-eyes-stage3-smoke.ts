/**
 * Rick Eyes Stage 3 — Brave GENERAL_WEB_SEARCH smoke (mocked HTTP).
 * Run: npm run smoke:eyes-stage3
 */
import {
  BRAVE_ENV_VAR,
  BRAVE_PROVIDER,
  BRAVE_SOURCE_ID,
  SearchProviderError,
  braveWebSearch,
  checkSourceAvailability,
  executeResearchSearch,
  getSourceDescriptor,
  introspectCapability,
  listSourceDescriptors,
  normalizeBraveResults,
  runResearch,
  validateSearchQuery,
} from "../src/lib/rick-research";
import { createBookProject } from "../src/lib/rick-books/store";
import { runBookMarket } from "../src/lib/rick-books/opportunity";
import { createVideoProject } from "../src/lib/rick-video/store";
import { runVideoResearch } from "../src/lib/rick-video/research";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

function mockBraveOk(results: Array<Record<string, unknown>>) {
  return async (): Promise<Response> =>
    new Response(JSON.stringify({ web: { results }, query: { original: "q" } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
}

function mockBraveStatus(status: number) {
  return async (): Promise<Response> =>
    new Response("err", { status, headers: { "Content-Type": "text/plain" } });
}

async function main() {
  console.log("=== Rick Eyes Stage 3 Brave smoke ===\n");

  const prevKey = process.env[BRAVE_ENV_VAR];
  delete process.env[BRAVE_ENV_VAR];

  // Test 1 — Brave source in registry
  const brave = getSourceDescriptor(BRAVE_SOURCE_ID);
  assert(!!brave, "Test 1: brave_search appears in registry");

  // Test 2 — GENERAL_WEB_SEARCH
  assert(
    brave!.capabilities.includes("GENERAL_WEB_SEARCH"),
    "Test 2: advertises GENERAL_WEB_SEARCH",
  );

  // Test 3 — LIVE output
  assert(brave!.outputDataKinds.includes("LIVE"), "Test 3: advertises LIVE output");

  // Test 4 — missing API key → unavailable
  const avail = checkSourceAvailability(brave!, {
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  assert(!avail.available, "Test 4: missing API key → unavailable");
  assert(
    avail.reasons.includes("MISSING_CREDENTIALS"),
    "Test 4: Reason MISSING_CREDENTIALS",
  );

  // Test 5 — API key value never in introspection
  process.env[BRAVE_ENV_VAR] = "secret-test-key-should-never-leak";
  const intro = introspectCapability("GENERAL_WEB_SEARCH", "live");
  const blob = JSON.stringify({
    intro,
    descriptors: listSourceDescriptors(),
    avail: checkSourceAvailability(brave!, {
      capability: "GENERAL_WEB_SEARCH",
      mode: "live",
      requireLive: true,
    }),
  });
  assert(
    !blob.includes("secret-test-key-should-never-leak"),
    "Test 5: API key value never appears in introspection",
  );
  assert(
    JSON.stringify(brave!.credentialEnvVars) === `["${BRAVE_ENV_VAR}"]`,
    "Test 5: only env var NAME stored",
  );

  // Test 6–11 — mocked search
  const runId = "rr_stage3_test";
  const mockRows = [
    {
      title: "AI video trends 2026",
      url: "https://www.forbes.com/ai-video/?utm_source=x",
      description: "Snippet about AI video.",
      meta_url: { hostname: "forbes.com" },
    },
    {
      title: "Dup",
      url: "https://www.forbes.com/ai-video/",
      description: "Duplicate URL after normalize",
    },
    {
      title: "YouTube roundup",
      url: "https://www.youtube.com/watch?v=abc",
      description: "Video trends",
      meta_url: { hostname: "youtube.com" },
    },
  ];

  const search = await braveWebSearch(
    { query: "AI video trends", maxResults: 10, runId },
    { apiKey: "mock-key", fetchImpl: mockBraveOk(mockRows) },
  );

  assert(search.results.length >= 1, "Test 6: mocked search creates ResearchEvidence");
  assert(
    search.results.every((e) => e.dataKind === "LIVE"),
    "Test 7: Evidence dataKind === LIVE",
  );
  assert(
    search.results.every((e) => typeof e.retrievedAt === "string" && e.retrievedAt.length > 10),
    "Test 8: every result has retrievedAt",
  );
  assert(
    search.results.every((e) => typeof e.url === "string" && e.url.startsWith("http")),
    "Test 9: every result preserves destination URL",
  );
  assert(
    search.provider === BRAVE_PROVIDER &&
      search.results.every((e) => e.metadata?.searchProvider === BRAVE_PROVIDER),
    "Test 10: provider identity preserved separately from destination",
  );
  assert(
    search.results.length === 2,
    `Test 11: duplicate URL results deduped (got ${search.results.length})`,
  );

  // Test 12 — empty query
  try {
    validateSearchQuery("   ");
    assert(false, "Test 12: empty query should throw");
  } catch (e) {
    assert(
      e instanceof SearchProviderError && e.code === "INVALID_QUERY",
      "Test 12: empty query rejected",
    );
  }

  // Test 13 — auth error
  try {
    await braveWebSearch(
      { query: "x", runId },
      { apiKey: "bad", fetchImpl: mockBraveStatus(401) },
    );
    assert(false, "Test 13: should throw");
  } catch (e) {
    assert(
      e instanceof SearchProviderError && e.code === "AUTHENTICATION_FAILED",
      "Test 13: authentication error mapped",
    );
  }

  // Test 14 — rate limit
  try {
    await braveWebSearch(
      { query: "x", runId },
      { apiKey: "k", fetchImpl: mockBraveStatus(429) },
    );
    assert(false, "Test 14: should throw");
  } catch (e) {
    assert(
      e instanceof SearchProviderError && e.code === "RATE_LIMITED",
      "Test 14: rate limit mapped",
    );
  }

  // Test 15 — network failure
  try {
    await braveWebSearch(
      { query: "x", runId },
      {
        apiKey: "k",
        fetchImpl: async () => {
          throw new Error("ECONNRESET");
        },
      },
    );
    assert(false, "Test 15: should throw");
  } catch (e) {
    assert(
      e instanceof SearchProviderError && e.code === "NETWORK_ERROR",
      "Test 15: network failure mapped",
    );
  }

  // Test 16 — malformed
  try {
    await braveWebSearch(
      { query: "x", runId },
      {
        apiKey: "k",
        fetchImpl: async () =>
          new Response(JSON.stringify({ weird: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      },
    );
    assert(false, "Test 16: should throw");
  } catch (e) {
    assert(
      e instanceof SearchProviderError && e.code === "INVALID_RESPONSE",
      "Test 16: malformed API response rejected",
    );
  }

  // Test 17 — NO_RESULTS distinct
  try {
    await braveWebSearch(
      { query: "x", runId },
      { apiKey: "k", fetchImpl: mockBraveOk([]) },
    );
    assert(false, "Test 17: should throw NO_RESULTS");
  } catch (e) {
    assert(
      e instanceof SearchProviderError && e.code === "NO_RESULTS",
      "Test 17: NO_RESULTS distinct from provider failure",
    );
  }
  const noResExec = await executeResearchSearch({
    query: "empty",
    mode: "live",
    requireLive: true,
    runId: "rr_nores",
    braveDeps: { apiKey: "k", fetchImpl: mockBraveOk([]) },
  });
  assert(noResExec.status === "NO_RESULTS", "Test 17b: executor status NO_RESULTS");
  assert(noResExec.errorCode === "NO_RESULTS", "Test 17b: errorCode NO_RESULTS");

  // Test 18 — CRITICAL: live failure never invokes fixture fallback
  process.env[BRAVE_ENV_VAR] = "routing-key-not-logged";
  const failedLive = await runResearch({
    question: "AI video trends",
    mode: "live",
    braveDeps: {
      apiKey: "adapter-key",
      fetchImpl: mockBraveStatus(503),
    },
  });
  assert(failedLive.status === "failed", "Test 18: live failure → failed status");
  assert(
    failedLive.evidence.every((e) => e.dataKind !== "FIXTURE"),
    "Test 18: no FIXTURE evidence on live failure",
  );
  assert(
    !failedLive.evidence.some((e) => e.dataKind === "LIVE"),
    "Test 18: no LIVE evidence invented from fixtures",
  );
  assert(
    /LIVE RESEARCH FAILED/i.test(failedLive.error ?? "") ||
      failedLive.warnings.some((w) => /LIVE RESEARCH FAILED/i.test(w)),
    "Test 18: LIVE RESEARCH FAILED surfaced",
  );
  assert(
    /PROVIDER_UNAVAILABLE|LIVE RESEARCH FAILED/i.test(
      `${failedLive.error ?? ""} ${failedLive.warnings.join(" ")}`,
    ),
    "Test 18: PROVIDER_UNAVAILABLE (or LIVE FAILED) — not fixture success",
  );

  // Also: missing credentials live run
  delete process.env[BRAVE_ENV_VAR];
  const missing = await runResearch({
    question: "AI video trends",
    mode: "live",
  });
  assert(missing.status === "failed", "Test 18b: missing credentials → failed");
  assert(
    missing.evidence.length === 0 ||
      missing.evidence.every((e) => e.dataKind !== "FIXTURE"),
    "Test 18b: fixtures not used",
  );

  // Test 19 — fixture research still works
  const fixtureRun = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  assert(
    fixtureRun.status === "completed" || fixtureRun.status === "partial",
    "Test 19: fixture research still works",
  );
  assert(
    fixtureRun.evidence.some((e) => e.dataKind === "FIXTURE"),
    "Test 19: fixture evidence present",
  );

  // Test 20 — book fixture consumer
  let book = createBookProject({ seedIdea: "stage3 robot bedtime", lane: "books" });
  book = {
    ...book,
    discovery: [
      { questionId: "audience", question: "a", answer: "kids" },
      { questionId: "promise", question: "p", answer: "calm" },
      { questionId: "format", question: "f", answer: "picture" },
    ],
  };
  book = await runBookMarket(book, { mode: "fixture" });
  assert(/LONG TERM SCORE:/i.test(book.marketSummary ?? ""), "Test 20: book fixture consumer works");

  // Test 21 — video fixture consumer
  let video = createVideoProject({ seedIdea: "stage3 robot shorts", lane: "videos" });
  video = {
    ...video,
    discovery: [
      { questionId: "audience", question: "a", answer: "kids" },
      { questionId: "channel", question: "c", answer: "yt" },
      { questionId: "series", question: "s", answer: "yes" },
    ],
  };
  video = await runVideoResearch(video, { mode: "fixture" });
  assert(
    /LONG TERM SCORE:/i.test(video.researchSummary ?? ""),
    "Test 21: video fixture consumer works",
  );

  // Bonus: successful mocked live run
  process.env[BRAVE_ENV_VAR] = "mock-live-key";
  const liveOk = await runResearch({
    question: "AI video trends",
    mode: "live",
    fetchPages: false, // Stage 3 smoke: search-only; Stage 4 owns page fetch
    braveDeps: {
      apiKey: "mock-live-key",
      fetchImpl: mockBraveOk(mockRows),
    },
  });
  assert(
    liveOk.status === "completed" || liveOk.status === "partial",
    `Test liveOK: status ${liveOk.status}`,
  );
  assert(
    liveOk.evidence.some((e) => e.dataKind === "LIVE" && e.metadata?.searchProvider === "brave"),
    "Test liveOK: LIVE Brave evidence present",
  );
  assert(
    !liveOk.evidence.some((e) => e.dataKind === "FIXTURE"),
    "Test liveOK: no fixture mixed into pure live success path from fixtures",
  );

  // normalizeBraveResults direct dedupe check
  const deduped = normalizeBraveResults({
    runId: "r",
    query: "q",
    retrievedAt: new Date().toISOString(),
    rows: mockRows as never[],
  });
  assert(deduped.length === 2, "Bonus: normalizeBraveResults dedupes");

  // Restore env
  if (prevKey === undefined) delete process.env[BRAVE_ENV_VAR];
  else process.env[BRAVE_ENV_VAR] = prevKey;

  console.log("\n=== Rick Eyes Stage 3 smoke PASS ===");
  console.log("(Tests 22–23: run smoke/audit eyes-stage1 + eyes-stage2 in regression)");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
