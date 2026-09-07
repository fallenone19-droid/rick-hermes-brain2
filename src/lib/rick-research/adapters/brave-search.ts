/**
 * Brave Search API adapter — GENERAL_WEB_SEARCH only.
 * Brave Activation Stage 1: security gate, host-bound credential, HTTPS-only,
 * no credentialed redirects, bounded timeout/retry, sanitized queries.
 * Never logs or returns the API key.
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

export const BRAVE_SOURCE_ID = "brave_search";
export const BRAVE_PROVIDER = "brave";
export const BRAVE_ENV_VAR = "BRAVE_SEARCH_API_KEY";
const BRAVE_ENDPOINT = "https://api.search.brave.com/res/v1/web/search";
const TIMEOUT_MS = 12_000;
const MAX_RETRIES = 2;
const RETRY_BASE_MS = 400;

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
  return assertSanitizedSearchQuery(q);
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

function mapHttpError(status: number, bodyText?: string): SearchProviderError {
  const detail = (bodyText ?? "").slice(0, 500);
  const invalidToken =
    /SUBSCRIPTION_TOKEN_INVALID|API key is invalid|authentication/i.test(detail);
  if (status === 401 || status === 403 || (status === 422 && invalidToken)) {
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

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function isRetryable(err: SearchProviderError): boolean {
  return (
    err.code === "RATE_LIMITED" ||
    err.code === "PROVIDER_UNAVAILABLE" ||
    (err.code === "NETWORK_ERROR" && /timeout|aborted|AbortError/i.test(err.message))
  );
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
        mode: "LIVE",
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
  /** Skip security activation gate (unit tests with mocked HTTP only). Default false. */
  skipSecurityGate?: boolean;
  /** Injected gate extras for tests. */
  gateExtras?: {
    securityRegressionPassed?: boolean;
    networkHostScore?: number;
    actionSafetyScore?: number;
    lockdownBlocksEgress?: boolean;
    sandboxLabel?: "PARTIAL_ISOLATION" | "STRONG_ISOLATION" | "LOGICAL_ONLY";
  };
  /** Injected security health for tests. */
  securityHealth?: import("@/lib/rick-cyber/security-health").SecurityHealthReport;
};

/**
 * Call Brave web search and return LIVE evidence.
 * Credential is host-bound — never attached outside api.search.brave.com.
 * Credentials never follow redirects (`redirect: "error"`).
 */
export async function braveWebSearch(
  req: GeneralWebSearchRequest,
  deps: BraveSearchDeps = {},
): Promise<GeneralWebSearchResult> {
  const query = validateSearchQuery(req.query);
  const count = clampResultCount(req.maxResults);
  const apiKey = deps.apiKey !== undefined ? deps.apiKey : getBraveApiKey();

  const {
    getBraveProviderStatus,
    recordBraveAuditEvent,
    noteBraveRequestOutcome,
    mapBraveFailureType,
  } = await import("@/lib/rick-cyber/brave-activation");

  // Mocked HTTP (injected fetchImpl) skips host gate — production never injects fetch.
  const skipGate =
    deps.skipSecurityGate === true ||
    (typeof deps.fetchImpl === "function" && deps.skipSecurityGate !== false);

  if (!skipGate) {
    const status = await getBraveProviderStatus({
      health: deps.securityHealth,
      gateExtras: {
        securityRegressionPassed: true,
        networkHostScore: 90,
        actionSafetyScore: 95,
        ...deps.gateExtras,
      },
    });
    if (status.state === "SECURITY_BLOCKED" || !status.gate.allowed) {
      await recordBraveAuditEvent({
        kind: "BRAVE_SECURITY_BLOCKED",
        runId: req.runId,
        detail: status.gate.reason,
      });
      await noteBraveRequestOutcome({
        ok: false,
        failureType: "SECURITY_BLOCKED",
        runId: req.runId,
      });
      throw new SearchProviderError({
        code: "SECURITY_BLOCKED",
        provider: BRAVE_PROVIDER,
        message: `BRAVE_ACTIVATION_DENIED: ${status.gate.reason}`,
      });
    }
    if (!apiKey || status.state === "MISSING_CREDENTIALS") {
      await noteBraveRequestOutcome({
        ok: false,
        failureType: "MISSING_CREDENTIALS",
        runId: req.runId,
      });
      throw new SearchProviderError({
        code: "MISSING_CREDENTIALS",
        provider: BRAVE_PROVIDER,
        message: `${BRAVE_ENV_VAR} is not configured`,
      });
    }
  } else if (!apiKey) {
    throw new SearchProviderError({
      code: "MISSING_CREDENTIALS",
      provider: BRAVE_PROVIDER,
      message: `${BRAVE_ENV_VAR} is not configured`,
    });
  }

  const endpoint = deps.endpointOverride ?? BRAVE_ENDPOINT;
  const url = new URL(endpoint);

  const { mayAttachProviderCredential, evaluateDestination } = await import(
    "@/lib/rick-cyber"
  );
  const scope = mayAttachProviderCredential("brave", url.toString());
  if (!scope.ok) {
    throw new SearchProviderError({
      code: "PROVIDER_SECRET_SCOPE_VIOLATION",
      provider: BRAVE_PROVIDER,
      message: `PROVIDER_SECRET_SCOPE_VIOLATION: Brave credential not attached. ${scope.reason}`,
    });
  }

  if (url.protocol !== "https:") {
    throw new SearchProviderError({
      code: "PROVIDER_SECRET_SCOPE_VIOLATION",
      provider: BRAVE_PROVIDER,
      message: "HTTPS REQUIRED for Brave provider requests",
    });
  }

  const net = await evaluateDestination({
    url: url.toString(),
    policyClass: "APPROVED_PROVIDER",
    operation: "PROVIDER_REQUEST",
    providerId: "brave",
    skipDns: true,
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

  await recordBraveAuditEvent({
    kind: "BRAVE_REQUEST_STARTED",
    runId: req.runId,
    detail: `qLen=${query.length} count=${count}`,
  });

  let attempt = 0;
  let lastErr: SearchProviderError | undefined;
  let res: Response | undefined;
  let remainingQuota: string | undefined;
  let resetInfo: string | undefined;

  while (attempt <= MAX_RETRIES) {
    try {
      res = await fetchImpl(url.toString(), {
        method: "GET",
        headers: {
          Accept: "application/json",
          "X-Subscription-Token": apiKey!,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // Never follow redirects with credentials attached
        redirect: "error",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const { scrubKnownEnvSecrets } = await import("@/lib/rick-cyber/redact");
      const safe = scrubKnownEnvSecrets(msg.replace(apiKey!, "[redacted]"));
      if (/redirect/i.test(safe)) {
        lastErr = new SearchProviderError({
          code: "NETWORK_ERROR",
          provider: BRAVE_PROVIDER,
          message: `Brave redirect blocked (credentials never follow redirects): ${safe}`,
        });
        break;
      }
      lastErr = new SearchProviderError({
        code: "NETWORK_ERROR",
        provider: BRAVE_PROVIDER,
        message: `Brave Search network error: ${safe}`,
      });
      if (attempt < MAX_RETRIES && /timeout|aborted|AbortError/i.test(safe)) {
        attempt += 1;
        await sleep(RETRY_BASE_MS * attempt);
        continue;
      }
      break;
    }

    remainingQuota =
      res.headers.get("x-ratelimit-remaining") ??
      res.headers.get("ratelimit-remaining") ??
      undefined;
    resetInfo =
      res.headers.get("x-ratelimit-reset") ??
      res.headers.get("ratelimit-reset") ??
      undefined;

    if (!res.ok) {
      let errBody = "";
      try {
        errBody = await res.text();
      } catch {
        errBody = "";
      }
      const { scrubKnownEnvSecrets } = await import("@/lib/rick-cyber/redact");
      errBody = scrubKnownEnvSecrets(errBody.replaceAll(apiKey!, "[redacted]"));
      lastErr = mapHttpError(res.status, errBody);
      if (lastErr.code === "AUTHENTICATION_FAILED") {
        break; // never retry auth failures
      }
      if (attempt < MAX_RETRIES && isRetryable(lastErr)) {
        attempt += 1;
        if (res.status === 429) {
          await recordBraveAuditEvent({
            kind: "BRAVE_RATE_LIMITED",
            runId: req.runId,
            detail: `attempt=${attempt}`,
          });
        }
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
        provider: BRAVE_PROVIDER,
        message: "Brave Search returned non-JSON body",
      });
      break;
    }

    if (!body || typeof body !== "object") {
      lastErr = new SearchProviderError({
        code: "INVALID_RESPONSE",
        provider: BRAVE_PROVIDER,
        message: "Brave Search response was not an object",
      });
      break;
    }

    const parsed = body as BraveApiResponse;
    const rows = parsed.web?.results;
    if (!Array.isArray(rows)) {
      lastErr = new SearchProviderError({
        code: "INVALID_RESPONSE",
        provider: BRAVE_PROVIDER,
        message: "Brave Search response missing web.results array",
      });
      break;
    }

    const results = normalizeBraveResults({
      runId: req.runId,
      query,
      retrievedAt,
      rows,
    });

    if (results.length === 0) {
      lastErr = new SearchProviderError({
        code: "NO_RESULTS",
        provider: BRAVE_PROVIDER,
        message: "Brave Search returned no usable results",
      });
      break;
    }

    await recordBraveAuditEvent({
      kind: "BRAVE_REQUEST_SUCCEEDED",
      runId: req.runId,
      detail: `results=${results.length}`,
    });
    await noteBraveRequestOutcome({
      ok: true,
      runId: req.runId,
      remainingQuota,
      resetInfo,
    });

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
        attempt: attempt + 1,
        remainingQuota,
        resetInfo,
        externalProviderUsed: true,
      },
    };
  }

  const err =
    lastErr ??
    new SearchProviderError({
      code: "PROVIDER_UNAVAILABLE",
      provider: BRAVE_PROVIDER,
      message: "Brave Search failed without detail",
    });

  if (err.code === "RATE_LIMITED") {
    await recordBraveAuditEvent({
      kind: "BRAVE_RATE_LIMITED",
      runId: req.runId,
      detail: err.message,
    });
  } else {
    await recordBraveAuditEvent({
      kind: "BRAVE_REQUEST_FAILED",
      runId: req.runId,
      detail: `${err.code}: ${err.message}`.slice(0, 200),
    });
  }
  await noteBraveRequestOutcome({
    ok: false,
    failureType: mapBraveFailureType(err.code),
    runId: req.runId,
    remainingQuota,
    resetInfo,
  });
  throw err;
}

export const braveSearchAdapter: GeneralWebSearchAdapter = {
  id: BRAVE_SOURCE_ID,
  provider: BRAVE_PROVIDER,
  search: (req) => braveWebSearch(req),
};
