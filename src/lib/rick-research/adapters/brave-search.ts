/**
 * Brave Search API adapter — GENERAL_WEB_SEARCH only.
 * Owns all Brave-specific HTTP. Never logs or returns the API key.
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

export const BRAVE_SOURCE_ID = "brave_search";
export const BRAVE_PROVIDER = "brave";
export const BRAVE_ENV_VAR = "BRAVE_SEARCH_API_KEY";
const BRAVE_ENDPOINT = "https://api.search.brave.com/res/v1/web/search";
const TIMEOUT_MS = 12_000;

export type BraveFetch = typeof fetch;

type BraveWebResult = {
  title?: string;
  url?: string;
  description?: string;
  age?: string;
  page_age?: string;
  meta_url?: { hostname?: string; netloc?: string };
};

type BraveApiResponse = {
  web?: { results?: BraveWebResult[] };
  query?: { original?: string };
};

export function getBraveApiKey(): string | undefined {
  const v = process.env[BRAVE_ENV_VAR];
  if (typeof v !== "string") return undefined;
  const trimmed = v.trim();
  return trimmed.length ? trimmed : undefined;
}

export function validateSearchQuery(raw: string): string {
  const q = raw.trim();
  if (!q) {
    throw new SearchProviderError({
      code: "INVALID_QUERY",
      provider: BRAVE_PROVIDER,
      message: "Search query is empty",
    });
  }
  if (q.length > MAX_QUERY_LENGTH) {
    throw new SearchProviderError({
      code: "INVALID_QUERY",
      provider: BRAVE_PROVIDER,
      message: `Search query exceeds ${MAX_QUERY_LENGTH} characters`,
    });
  }
  return q;
}

export function clampResultCount(n?: number): number {
  const base = n ?? DEFAULT_SEARCH_RESULTS;
  return Math.max(1, Math.min(MAX_SEARCH_RESULTS, Math.floor(base)));
}

/** Normalize URL for dedupe: lowercase host, strip trailing slash + common trackers. */
export function normalizeResultUrl(url: string): string {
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

function mapHttpError(status: number): SearchProviderError {
  if (status === 401 || status === 403) {
    return new SearchProviderError({
      code: "AUTHENTICATION_FAILED",
      provider: BRAVE_PROVIDER,
      message: "Brave Search authentication failed",
      status,
    });
  }
  if (status === 429) {
    return new SearchProviderError({
      code: "RATE_LIMITED",
      provider: BRAVE_PROVIDER,
      message: "Brave Search rate limited",
      status,
    });
  }
  if (status >= 500) {
    return new SearchProviderError({
      code: "PROVIDER_UNAVAILABLE",
      provider: BRAVE_PROVIDER,
      message: `Brave Search unavailable (HTTP ${status})`,
      status,
    });
  }
  return new SearchProviderError({
    code: "PROVIDER_UNAVAILABLE",
    provider: BRAVE_PROVIDER,
    message: `Brave Search HTTP ${status}`,
    status,
  });
}

export function normalizeBraveResults(opts: {
  runId: string;
  query: string;
  retrievedAt: string;
  rows: BraveWebResult[];
}): ResearchEvidence[] {
  const seen = new Set<string>();
  const out: ResearchEvidence[] = [];
  let rank = 0;
  for (const row of opts.rows) {
    const url = row.url?.trim();
    if (!url) continue;
    const key = normalizeResultUrl(url);
    if (seen.has(key)) continue;
    seen.add(key);
    rank += 1;
    const domain =
      row.meta_url?.hostname ||
      row.meta_url?.netloc ||
      domainFromUrl(url);
    const excerpt = (row.description ?? "").trim().slice(0, 500);
    const title = (row.title ?? domain).trim().slice(0, 300);
    const publishedAt =
      typeof row.page_age === "string" && /^\d{4}-\d{2}-\d{2}/.test(row.page_age)
        ? row.page_age.slice(0, 10)
        : undefined;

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
      publishedAt,
      excerpt: excerpt || undefined,
      rawEvidence: excerpt || undefined,
      claims: [],
      metadata: {
        evidenceKind: "SEARCH_RESULT",
        searchProvider: BRAVE_PROVIDER,
        searchProviderSourceId: BRAVE_SOURCE_ID,
        destinationDomain: domain,
        providerRank: rank,
        ageLabel: row.age,
      },
    });
  }
  return out;
}

export type BraveSearchDeps = {
  fetchImpl?: BraveFetch;
  apiKey?: string | undefined;
  /** For tests — skip env read. */
  allowMissingKeyThrow?: boolean;
  /** Test-only: attempt alternate endpoint (must fail credential scope). */
  endpointOverride?: string;
};

/**
 * Call Brave web search and return Stage 1 LIVE evidence.
 * Injectable fetch for mocked tests.
 * Credential is host-bound — never attached outside api.search.brave.com.
 */
export async function braveWebSearch(
  req: GeneralWebSearchRequest,
  deps: BraveSearchDeps = {},
): Promise<GeneralWebSearchResult> {
  const query = validateSearchQuery(req.query);
  const count = clampResultCount(req.maxResults);
  const apiKey = deps.apiKey !== undefined ? deps.apiKey : getBraveApiKey();

  if (!apiKey) {
    throw new SearchProviderError({
      code: "MISSING_CREDENTIALS",
      provider: BRAVE_PROVIDER,
      message: `${BRAVE_ENV_VAR} is not configured`,
    });
  }

  // Optional test override of endpoint — still must pass credential scope
  const endpoint = deps.endpointOverride ?? BRAVE_ENDPOINT;
  const url = new URL(endpoint);

  const { mayAttachProviderCredential, evaluateDestination } = await import(
    "@/lib/rick-cyber"
  );
  const scope = mayAttachProviderCredential("brave", url.toString());
  if (!scope.ok) {
    throw new SearchProviderError({
      code: "NETWORK_ERROR",
      provider: BRAVE_PROVIDER,
      message: `SECRET_SCOPE_VIOLATION: Brave credential not attached. ${scope.reason}`,
    });
  }

  const net = await evaluateDestination({
    url: url.toString(),
    policyClass: "APPROVED_PROVIDER",
    operation: "PROVIDER_REQUEST",
    providerId: "brave",
    skipDns: true, // known allowlisted host; DNS optional for provider
  });
  if (!net.ok) {
    throw new SearchProviderError({
      code: "NETWORK_ERROR",
      provider: BRAVE_PROVIDER,
      message: `NETWORK_POLICY_DENIED: ${net.reason}`,
    });
  }

  url.searchParams.set("q", query);
  url.searchParams.set("count", String(count));
  if (req.country) url.searchParams.set("country", req.country);
  if (req.language) url.searchParams.set("search_lang", req.language);
  if (req.freshness) url.searchParams.set("freshness", req.freshness);
  if (req.safeSearch != null) {
    url.searchParams.set("safesearch", req.safeSearch ? "strict" : "off");
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const retrievedAt = nowIso();
  let res: Response;
  try {
    res = await fetchImpl(url.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": apiKey,
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Never include token in message
    const { scrubKnownEnvSecrets } = await import("@/lib/rick-cyber/redact");
    throw new SearchProviderError({
      code: "NETWORK_ERROR",
      provider: BRAVE_PROVIDER,
      message: `Brave Search network error: ${scrubKnownEnvSecrets(msg.replace(apiKey, "[redacted]"))}`,
    });
  }

  if (!res.ok) {
    throw mapHttpError(res.status);
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new SearchProviderError({
      code: "INVALID_RESPONSE",
      provider: BRAVE_PROVIDER,
      message: "Brave Search returned non-JSON body",
    });
  }

  if (!body || typeof body !== "object") {
    throw new SearchProviderError({
      code: "INVALID_RESPONSE",
      provider: BRAVE_PROVIDER,
      message: "Brave Search response was not an object",
    });
  }

  const parsed = body as BraveApiResponse;
  const rows = parsed.web?.results;
  if (!Array.isArray(rows)) {
    throw new SearchProviderError({
      code: "INVALID_RESPONSE",
      provider: BRAVE_PROVIDER,
      message: "Brave Search response missing web.results array",
    });
  }

  const results = normalizeBraveResults({
    runId: req.runId,
    query,
    retrievedAt,
    rows,
  });

  if (results.length === 0) {
    throw new SearchProviderError({
      code: "NO_RESULTS",
      provider: BRAVE_PROVIDER,
      message: "Brave Search returned no usable results",
    });
  }

  return {
    provider: BRAVE_PROVIDER,
    query,
    retrievedAt,
    results,
    warnings: [],
    providerMetadata: {
      endpoint: "web/search",
      requestedCount: count,
      returnedCount: results.length,
      originalQuery: parsed.query?.original,
    },
  };
}

export const braveSearchAdapter: GeneralWebSearchAdapter = {
  id: BRAVE_SOURCE_ID,
  provider: BRAVE_PROVIDER,
  search: (req) => braveWebSearch(req),
};
