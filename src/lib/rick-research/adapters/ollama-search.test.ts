/**
 * Ollama search adapter tests — mocked HTTP only (no network).
 * Mirrors the Brave Stage 1 contract: host-bound credential, HTTPS-only,
 * no credentialed redirects, sanitized queries, no key in errors.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  OLLAMA_SEARCH_ENDPOINT,
  OLLAMA_SEARCH_PROVIDER,
  OLLAMA_SEARCH_SOURCE_ID,
  clampOllamaResultCount,
  getOllamaSearchApiKey,
  normalizeOllamaSearchResults,
  ollamaWebSearch,
  validateOllamaSearchQuery,
} from "@/lib/rick-research/adapters/ollama-search";
import { SearchProviderError } from "@/lib/rick-research/adapters/types";

const KEY = "test-ollama-key-0123456789abcdef";

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

test("getOllamaSearchApiKey ignores local placeholder keys", () => {
  const prev = process.env.OLLAMA_SEARCH_API_KEY;
  const prev2 = process.env.OLLAMA_API_KEY;
  try {
    process.env.OLLAMA_SEARCH_API_KEY = "local-placeholder";
    process.env.OLLAMA_API_KEY = "";
    assert.equal(getOllamaSearchApiKey(), undefined);
    process.env.OLLAMA_SEARCH_API_KEY = "";
    process.env.OLLAMA_API_KEY = "local-placeholder";
    assert.equal(getOllamaSearchApiKey(), undefined);
    process.env.OLLAMA_API_KEY = KEY;
    assert.equal(getOllamaSearchApiKey(), KEY);
  } finally {
    process.env.OLLAMA_SEARCH_API_KEY = prev;
    process.env.OLLAMA_API_KEY = prev2;
  }
});

test("validateOllamaSearchQuery rejects empty and secret-bearing queries", () => {
  assert.throws(
    () => validateOllamaSearchQuery("   "),
    SearchProviderError,
  );
  assert.throws(
    () => validateOllamaSearchQuery("api_key=supersecret123 value"),
    SearchProviderError,
  );
  assert.equal(validateOllamaSearchQuery("  kids cartoon market 2026 "), "kids cartoon market 2026");
});

test("clampOllamaResultCount bounds the requested count", () => {
  assert.equal(clampOllamaResultCount(0), 1);
  assert.equal(clampOllamaResultCount(50), 20);
  assert.equal(clampOllamaResultCount(999), 20);
  assert.equal(clampOllamaResultCount(undefined), 10);
});

test("normalizeOllamaSearchResults dedupes and maps rows to LIVE evidence", () => {
  const out = normalizeOllamaSearchResults({
    runId: "rr_test",
    query: "q",
    retrievedAt: "2026-12-23T00:00:00Z",
    rows: [
      { title: "A", url: "https://example.com/page", content: "hello" },
      { title: "A2", url: "https://example.com/page/", content: "dupe" },
      { title: "B", url: "https://other.org/x?utm_source=tw", content: "world" },
      { title: "NoUrl", url: "", content: "skip" },
    ],
  });
  assert.equal(out.length, 2);
  assert.equal(out[0].dataKind, "LIVE");
  assert.equal(out[0].sourceName, "example.com");
  assert.equal(out[0].metadata?.searchProviderSourceId, OLLAMA_SEARCH_SOURCE_ID);
  assert.ok(out[0].url);
});

test("ollamaWebSearch returns LIVE results on success", async () => {
  let calledUrl = "";
  let calledBody = "";
  const fetchImpl = (async (u: string, init?: RequestInit) => {
    calledUrl = u;
    calledBody = String(init?.body ?? "");
    return okResponse({
      results: [
        { title: "T1", url: "https://a.com/1", content: "c1" },
        { title: "T2", url: "https://b.com/2", content: "c2" },
      ],
    });
  }) as typeof fetch;

  const res = await ollamaWebSearch(
    { query: "market for kids apps", maxResults: 5, runId: "rr_t" },
    { fetchImpl, apiKey: KEY },
  );
  assert.equal(res.provider, OLLAMA_SEARCH_PROVIDER);
  assert.equal(res.results.length, 2);
  assert.equal(res.results[0].dataKind, "LIVE");
  assert.equal(calledUrl, OLLAMA_SEARCH_ENDPOINT);
  const parsed = JSON.parse(calledBody);
  assert.equal(parsed.query, "market for kids apps");
  assert.equal(parsed.max_results, 5);
});

test("ollamaWebSearch maps HTTP errors to provider codes", async () => {
  const cases: Array<[number, string]> = [
    [401, "AUTHENTICATION_FAILED"],
    [429, "RATE_LIMITED"],
    [500, "PROVIDER_UNAVAILABLE"],
  ];
  for (const [status, code] of cases) {
    const fetchImpl = (async () =>
      new Response("err", { status })) as typeof fetch;
    await assert.rejects(
      ollamaWebSearch(
        { query: "q", maxResults: 3, runId: "rr_t" },
        { fetchImpl, apiKey: KEY },
      ),
      (err: unknown) =>
        err instanceof SearchProviderError && err.code === code,
    );
  }
});

test("ollamaWebSearch never leaks the key in error messages", async () => {
  const fetchImpl = (async () =>
    new Response(`bad key ${KEY}`, { status: 400 })) as typeof fetch;
  await assert.rejects(
    ollamaWebSearch(
      { query: "q", maxResults: 3, runId: "rr_t" },
      { fetchImpl, apiKey: KEY },
    ),
    (err: unknown) => {
      assert.ok(err instanceof SearchProviderError);
      assert.ok(!err.message.includes(KEY), "key leaked in error message");
      return true;
    },
  );
});

test("ollamaWebSearch blocks credentialed redirects", async () => {
  const fetchImpl = (async () => {
    throw new TypeError("redirect mode is error: redirected to https://evil.example/");
  }) as typeof fetch;
  await assert.rejects(
    ollamaWebSearch(
      { query: "q", maxResults: 3, runId: "rr_t" },
      { fetchImpl, apiKey: KEY },
    ),
    (err: unknown) => {
      assert.ok(err instanceof SearchProviderError);
      assert.equal(err.code, "NETWORK_ERROR");
      assert.ok(/redirect/i.test(err.message));
      return true;
    },
  );
});

test("ollamaWebSearch rejects non-HTTPS endpoint overrides", async () => {
  await assert.rejects(
    ollamaWebSearch(
      { query: "q", maxResults: 3, runId: "rr_t" },
      { apiKey: KEY, endpointOverride: "http://ollama.com/api/web_search" },
    ),
    (err: unknown) => {
      assert.ok(err instanceof SearchProviderError);
      assert.equal(err.code, "PROVIDER_SECRET_SCOPE_VIOLATION");
      return true;
    },
  );
});

test("ollamaWebSearch rejects endpoint overrides outside ollama.com", async () => {
  await assert.rejects(
    ollamaWebSearch(
      { query: "q", maxResults: 3, runId: "rr_t" },
      { apiKey: KEY, endpointOverride: "https://evil.example/api/web_search" },
    ),
    (err: unknown) => {
      assert.ok(err instanceof SearchProviderError);
      assert.equal(err.code, "PROVIDER_SECRET_SCOPE_VIOLATION");
      return true;
    },
  );
});

test("ollamaWebSearch throws MISSING_CREDENTIALS without a key", async () => {
  await assert.rejects(
    ollamaWebSearch(
      { query: "q", maxResults: 3, runId: "rr_t" },
      { apiKey: "" },
    ),
    (err: unknown) => {
      assert.ok(err instanceof SearchProviderError);
      assert.equal(err.code, "MISSING_CREDENTIALS");
      return true;
    },
  );
});

test("ollamaWebSearch reports NO_RESULTS when nothing usable returns", async () => {
  const fetchImpl = (async () =>
    okResponse({ results: [{ title: "x", url: "", content: "" }] })) as typeof fetch;
  await assert.rejects(
    ollamaWebSearch(
      { query: "q", maxResults: 3, runId: "rr_t" },
      { fetchImpl, apiKey: KEY },
    ),
    (err: unknown) => {
      assert.ok(err instanceof SearchProviderError);
      assert.equal(err.code, "NO_RESULTS");
      return true;
    },
  );
});
