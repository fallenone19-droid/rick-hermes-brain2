/**
 * Ollama Search API adapter — GENERAL_WEB_SEARCH only.
 * Mirrors the Brave Stage 1 security contract: host-bound credential, HTTPS-only,
 * no credentialed redirects, bounded timeout/retry, sanitized queries.
 * Never logs or returns the API key.
 * Michael (2026-12-23): Brave is retired for live research; Ollama is the provider.
 */
import type { ResearchEvidence } from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import {
  DEFAULT_SEARCH_RESULTS,
  MAX_QUERY_LENGTH,
  MAX_SEARCH_RESULTS,
  SearchProviderError,
  type GeneralWebSearchAdapter,
  type GeneralWebSearchRequest,
  type GeneralWebSearchResult,
} from "@/lib/rick-research/adapters/types";
import { assertSanitizedSearchQuery } from "@/lib/rick-research/query-sanitize";

export const OLLAMA_SEARCH_SOURCE_ID = "ollama_search";
export const OLLAMA_SEARCH_PROVIDER = "ollama";
export const OLLAMA_SEARCH_ENV_VAR = "OLLAMA_API_KEY";
export const OLLAMA_SEARCH_ENDPOINT = "https://ollama.com/api/web_search";
const TIMEOUT_MS = 12_000;
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 400;

export type OllamaFetch = typeof fetch;

type OllamaSearchResultRow = {
  title?: string;
  url?: string;
  content?: string;
};

type OllamaSearchResponse = {
  results?: OllamaSearchResultRow[];
};

export function getOllamaSearchApiKey(): string | undefined {
  const v =
    process.env.OLLAMA_SEARCH_API_KEY || process.env[OLLAMA_SEARCH_ENV_VAR];
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  // Morty-style local placeholder keys are never used for real search.
  if (/^local/i.test(trimmed)) return undefined;
  return trimmed.length ? trimmed : undefined;
}

export function validateOllamaSearchQuery(raw: string): string {
  const q = raw.trim();
  if (!q) {
    throw new SearchProviderError({
      code: "INVALID_QUERY",
      provider: OLLAMA_SEARCH_PROVIDER,
      message: "Search query is empty",
    });
  }
  if (q.length > MAX_QUERY_LENGTH) {
    throw new SearchProviderError({
      code: "INVALID_QUERY",
      provider: OLLAMA_SEARCH_PROVIDER,
      message: `Search query exceeds ${MAX_QUERY_LENGTH} characters`,
    });
  }
  return assertSanitizedSearchQuery(q);
}

export function clampOllamaResultCount(n?: number): number {
  const base = n ?? DEFAULT_SEARCH_RESULTS;
  return Math.max(1, Math.min(MAX_SEARCH_RESULTS, Math.floor(base)));
}

/** Normalize URL for dedupe: lowercase host, strip trailing slash + common trackers. */
export function normalizeOllamaResultUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    u.hostname = u.hostname.toLowerCase();
    const drop = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "fbclid",
      "gclid",
    ];
    for (const k of drop) u.searchParams.delete(k);
    let path = u.pathname;
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    u.pathname = path || "/";
    return u.toString();
  } catch {
    return url.trim();
  }
}

function domainFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "unknown";
  }
}

function mapHttpError(status: number, bodyText?: string): SearchProviderError {
  const detail = (bodyText ?? "").slice(0, 500);
  if (status === 401 || status === 403) {
    return new SearchProviderError({
      code: "AUTHENTICATION_FAILED",
      provider: OLLAMA_SEARCH_PROVIDER,
      message: "Ollama Search authentication failed",
      status,
    });
  }
  if (status === 429) {
    return new SearchProviderError({
      code: "RATE_LIMITED",
      provider: OLLAMA_SEARCH_PROVIDER,
      message: "Ollama Search rate limited",
      status,
    });
  }
  if (status >= 500) {
    return new SearchProviderError({
      code: "PROVIDER_UNAVAILABLE",
      provider: OLLAMA_SEARCH_PROVIDER,
      message: `Ollama Search unavailable (HTTP ${status})`,
      status,
    });
  }
  return new SearchProviderError({
    code: "PROVIDER_UNAVAILABLE",
    provider: OLLAMA_SEARCH_PROVIDER,
    message: `Ollama Search HTTP ${status}${detail ? `: ${detail}` : ""}`,
    status,
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function isRetryable(err: SearchProviderError): boolean {
  return (
    err.code === "RATE_LIMITED" ||
    err.code === "PROVIDER_UNAVAILABLE" ||
    err.code === "NETWORK_ERROR"
  );
}

export function normalizeOllamaSearchResults(opts: {
  runId: string;
  query: string;
  retrievedAt: string;
  rows: OllamaSearchResultRow[];
}): ResearchEvidence[] {
  const seen = new Set<string>();
  const out: ResearchEvidence[] = [];
  let rank = 0;
  for (const row of opts.rows) {
    const url = row.url?.trim();
    if (!url) continue;
    const key = normalizeOllamaResultUrl(url);
    if (seen.has(key)) continue;
    seen.add(key);
    rank += 1;
    const domain = domainFromUrl(url);
    const excerpt = (row.content ?? "").trim().slice(0, 500);
    const title = (row.title ?? domain).trim().slice(0, 300);

    out.push({
      id: newResearchId("evidence"),
      runId: opts.runId,
      query: opts.query,
      title,
      sourceName: domain,
      sourceType: "web",
      url,
      dataKind: "LIVE",
      retrievedAt: opts.retrievedAt,
      excerpt: excerpt || undefined,
      rawEvidence: excerpt || undefined,
      claims: [],
      metadata: {
        searchProviderSourceId: OLLAMA_SEARCH_SOURCE_ID,
        destinationDomain: domain,
        providerRank: rank,
        mode: "LIVE",
      },
    });
  }
  return out;
}

export type OllamaSearchDeps = {
  fetchImpl?: OllamaFetch;
  apiKey?: string | undefined;
  /** Test-only: attempt alternate endpoint (must fail credential scope). */
  endpointOverride?: string;
};

/**
 * Call Ollama web search and return LIVE evidence.
 * Credential is host-bound — never attached outside ollama.com.
 * Credentials never follow redirects (`redirect: "error"`).
 */
export async function ollamaWebSearch(
  req: GeneralWebSearchRequest,
  deps: OllamaSearchDeps = {},
): Promise<GeneralWebSearchResult> {
  const query = validateOllamaSearchQuery(req.query);
  const count = clampOllamaResultCount(req.maxResults);
  const apiKey =
    deps.apiKey !== undefined ? deps.apiKey : getOllamaSearchApiKey();

  if (!apiKey) {
    throw new SearchProviderError({
      code: "MISSING_CREDENTIALS",
      provider: OLLAMA_SEARCH_PROVIDER,
      message: `${OLLAMA_SEARCH_ENV_VAR} is not configured`,
    });
  }

  const endpoint = deps.endpointOverride ?? OLLAMA_SEARCH_ENDPOINT;
  const url = new URL(endpoint);

  const { mayAttachProviderCredential, evaluateDestination } = await import(
    "@/lib/rick-cyber"
  );
  const scope = mayAttachProviderCredential("ollama_cloud", url.toString());
  if (!scope.ok) {
    throw new SearchProviderError({
      code: "PROVIDER_SECRET_SCOPE_VIOLATION",
      provider: OLLAMA_SEARCH_PROVIDER,
      message: `PROVIDER_SECRET_SCOPE_VIOLATION: Ollama credential not attached. ${scope.reason}`,
    });
  }

  if (url.protocol !== "https:") {
    throw new SearchProviderError({
      code: "PROVIDER_SECRET_SCOPE_VIOLATION",
      provider: OLLAMA_SEARCH_PROVIDER,
      message: "HTTPS REQUIRED for Ollama provider requests",
    });
  }

  const net = await evaluateDestination({
    url: url.toString(),
    policyClass: "APPROVED_PROVIDER",
    operation: "PROVIDER_REQUEST",
    providerId: "ollama_cloud",
    skipDns: true,
  });
  if (!net.ok) {
    throw new SearchProviderError({
      code: "NETWORK_ERROR",
      provider: OLLAMA_SEARCH_PROVIDER,
      message: `NETWORK_POLICY_DENIED: ${net.reason}`,
    });
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const retrievedAt = nowIso();

  let attempt = 0;
  let lastErr: SearchProviderError | undefined;
  let res: Response | undefined;

  while (attempt <= MAX_RETRIES) {
    try {
      res = await fetchImpl(url.toString(), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ query, max_results: count }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // Never follow redirects with credentials attached
        redirect: "error",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const { scrubKnownEnvSecrets } = await import("@/lib/rick-cyber/redact");
      const safe = scrubKnownEnvSecrets(msg.replaceAll(apiKey, "[redacted]"));
      if (/redirect/i.test(safe)) {
        lastErr = new SearchProviderError({
          code: "NETWORK_ERROR",
          provider: OLLAMA_SEARCH_PROVIDER,
          message: `Ollama redirect blocked (credentials never follow redirects): ${safe}`,
        });
        break;
      }
      lastErr = new SearchProviderError({
        code: "NETWORK_ERROR",
        provider: OLLAMA_SEARCH_PROVIDER,
        message: `Ollama Search network error: ${safe}`,
      });
      if (attempt < MAX_RETRIES && /timeout|aborted|AbortError/i.test(safe)) {
        attempt += 1;
        await sleep(RETRY_BASE_MS * attempt);
        continue;
      }
      break;
    }

    if (!res.ok) {
      let errBody = "";
      try {
        errBody = await res.text();
      } catch {
        errBody = "";
      }
      const { scrubKnownEnvSecrets } = await import("@/lib/rick-cyber/redact");
      errBody = scrubKnownEnvSecrets(errBody.replaceAll(apiKey, "[redacted]"));
      lastErr = mapHttpError(res.status, errBody);
      if (lastErr.code === "AUTHENTICATION_FAILED") {
        break; // never retry auth failures
      }
      if (attempt < MAX_RETRIES && isRetryable(lastErr)) {
        attempt += 1;
        await sleep(RETRY_BASE_MS * attempt);
        continue;
      }
      break;
    }

    // success path
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      lastErr = new SearchProviderError({
        code: "INVALID_RESPONSE",
        provider: OLLAMA_SEARCH_PROVIDER,
        message: "Ollama Search returned non-JSON body",
      });
      break;
    }

    if (!body || typeof body !== "object") {
      lastErr = new SearchProviderError({
        code: "INVALID_RESPONSE",
        provider: OLLAMA_SEARCH_PROVIDER,
        message: "Ollama Search response was not an object",
      });
      break;
    }

    const parsed = body as OllamaSearchResponse;
    const rows = parsed.results;
    if (!Array.isArray(rows)) {
      lastErr = new SearchProviderError({
        code: "INVALID_RESPONSE",
        provider: OLLAMA_SEARCH_PROVIDER,
        message: "Ollama Search response missing results array",
      });
      break;
    }

    const results = normalizeOllamaSearchResults({
      runId: req.runId,
      query,
      retrievedAt,
      rows,
    });

    if (results.length === 0) {
      lastErr = new SearchProviderError({
        code: "NO_RESULTS",
        provider: OLLAMA_SEARCH_PROVIDER,
        message: "Ollama Search returned no usable results",
      });
      break;
    }

    return {
      provider: OLLAMA_SEARCH_PROVIDER,
      query,
      retrievedAt,
      results,
      warnings: [],
      providerMetadata: {
        endpoint: "api/web_search",
        requestedCount: count,
        returnedCount: results.length,
        attempt: attempt + 1,
        externalProviderUsed: true,
      },
    };
  }

  const err =
    lastErr ??
    new SearchProviderError({
      code: "PROVIDER_UNAVAILABLE",
      provider: OLLAMA_SEARCH_PROVIDER,
      message: "Ollama Search failed without detail",
    });

  throw err;
}

export const ollamaSearchAdapter: GeneralWebSearchAdapter = {
  id: OLLAMA_SEARCH_SOURCE_ID,
  provider: OLLAMA_SEARCH_PROVIDER,
  search: (req) => ollamaWebSearch(req),
};
