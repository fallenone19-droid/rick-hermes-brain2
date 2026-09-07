/**
 * HTTP PAGE_FETCH adapter — Stage 4.
 * Owns fetch, redirect safety, content-type gate, extraction → LIVE evidence.
 * Injectable fetch for mocked tests. Never logs secrets / full page bodies.
 */
import type { ResearchEvidence } from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import {
  PAGE_FETCH_MAX_BYTES,
  PAGE_FETCH_MAX_REDIRECTS,
  PAGE_FETCH_MAX_TEXT_CHARS,
  PAGE_FETCH_PROVIDER,
  PAGE_FETCH_SOURCE_ID,
  PAGE_FETCH_TIMEOUT_MS,
  type PageFetchAdapter,
  type PageFetchRequest,
  type PageFetchResult,
  type PageFetchStatus,
} from "@/lib/rick-research/adapters/page-fetch-types";
import {
  domainFromUrl,
  validateResearchPageUrlAsync,
} from "@/lib/rick-research/adapters/url-safety";
import type { ResolveFn } from "@/lib/rick-cyber/dns";
import { NETWORK_POLICY_DENIED_MESSAGE } from "@/lib/rick-cyber/policy";
import {
  extractFromHtml,
  extractFromPlainText,
  isHtmlContentType,
  isPlainTextContentType,
  isUnsupportedContentType,
  isUsefulText,
} from "@/lib/rick-research/adapters/html-extract";

export type PageFetchDeps = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  maxTextChars?: number;
  /** Injectable DNS resolver (tests / rebinding mocks). */
  resolveIps?: ResolveFn;
  /**
   * Skip DNS rebinding check. Default: skip when a mock fetchImpl is injected
   * without resolveIps (unit tests). Production (real fetch) always checks DNS.
   */
  skipDns?: boolean;
};

function mapHttpStatus(status: number): PageFetchStatus {
  if (status === 401 || status === 403) return "BLOCKED";
  if (status === 429) return "RATE_LIMITED";
  if (status === 404 || status === 410) return "NO_CONTENT";
  if (status >= 500) return "NETWORK_ERROR";
  return "INVALID_RESPONSE";
}

async function readBoundedBody(
  res: Response,
  maxBytes: number,
): Promise<{ text: string; bytes: number; truncatedBytes: boolean }> {
  const reader = res.body?.getReader();
  if (!reader) {
    const text = await res.text();
    const enc = new TextEncoder();
    const bytes = enc.encode(text).length;
    if (bytes > maxBytes) {
      // Decode truncated view
      const sliced = text.slice(0, Math.floor(maxBytes));
      return { text: sliced, bytes: maxBytes, truncatedBytes: true };
    }
    return { text, bytes, truncatedBytes: false };
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncatedBytes = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    if (total + value.length > maxBytes) {
      const remain = maxBytes - total;
      if (remain > 0) chunks.push(value.slice(0, remain));
      total = maxBytes;
      truncatedBytes = true;
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      break;
    }
    chunks.push(value);
    total += value.length;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  const text = new TextDecoder("utf-8", { fatal: false }).decode(merged);
  return { text, bytes: total, truncatedBytes };
}

function toEvidence(opts: {
  req: PageFetchRequest;
  finalUrl: string;
  title?: string;
  text: string;
  retrievedAt: string;
  contentType?: string;
  truncated: boolean;
  httpStatus?: number;
  bytesRetrieved?: number;
  extractMethod?: string;
}): ResearchEvidence {
  const domain = domainFromUrl(opts.finalUrl);
  const excerpt = opts.text.slice(0, 500);
  return {
    id: newResearchId("evidence"),
    runId: opts.req.runId,
    query: opts.req.query ?? "",
    title: opts.title || domain,
    sourceName: domain,
    sourceType: "web",
    url: opts.finalUrl,
    dataKind: "LIVE",
    retrievedAt: opts.retrievedAt,
    rawEvidence: opts.text,
    excerpt,
    claims: [],
    metadata: {
      evidenceKind: "PAGE_CONTENT",
      searchProvider: undefined,
      pageFetchProvider: PAGE_FETCH_PROVIDER,
      pageFetchSourceId: PAGE_FETCH_SOURCE_ID,
      requestedUrl: opts.req.url,
      finalUrl: opts.finalUrl,
      contentType: opts.contentType,
      truncated: opts.truncated,
      httpStatus: opts.httpStatus,
      bytesRetrieved: opts.bytesRetrieved,
      extractMethod: opts.extractMethod,
      discoveredFromEvidenceId: opts.req.discoveredFromEvidenceId,
      searchTitle: opts.req.searchTitle,
      destinationDomain: domain,
      contentTrust: "UNTRUSTED_EXTERNAL_CONTENT",
    },
  };
}

/**
 * Manual redirect following so each hop can be SSRF-checked.
 * fetch redirect:"manual" — never auto-follow into private targets.
 */
export async function fetchResearchPage(
  req: PageFetchRequest,
  deps: PageFetchDeps = {},
): Promise<PageFetchResult> {
  const started = Date.now();
  const retrievedAt = nowIso();
  const timeoutMs = deps.timeoutMs ?? req.timeoutMs ?? PAGE_FETCH_TIMEOUT_MS;
  const maxBytes = deps.maxBytes ?? PAGE_FETCH_MAX_BYTES;
  const maxRedirects = deps.maxRedirects ?? PAGE_FETCH_MAX_REDIRECTS;
  const maxTextChars = deps.maxTextChars ?? PAGE_FETCH_MAX_TEXT_CHARS;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const skipDns =
    deps.skipDns ??
    (deps.fetchImpl != null && deps.resolveIps == null);

  const safety = await validateResearchPageUrlAsync(req.url, {
    resolveIps: deps.resolveIps,
    skipDns,
  });
  if (!safety.ok) {
    console.info(
      JSON.stringify({
        event: "page_fetch",
        runId: req.runId,
        requestedUrl: req.url,
        finalDomain: null,
        status: safety.status,
        httpStatus: null,
        contentType: null,
        bytesRetrieved: 0,
        textLength: 0,
        truncated: false,
        durationMs: Date.now() - started,
        networkPolicy: "DENIED",
      }),
    );
    return {
      status: safety.status,
      provider: PAGE_FETCH_PROVIDER,
      requestedUrl: req.url,
      retrievedAt,
      durationMs: Date.now() - started,
      errorMessage: safety.reason,
      warning: `${NETWORK_POLICY_DENIED_MESSAGE}\n${safety.reason}`,
    };
  }

  let current = safety.url.toString();
  let redirects = 0;
  let res: Response | undefined;

  try {
    while (redirects <= maxRedirects) {
      const hopSafety = await validateResearchPageUrlAsync(current, {
        resolveIps: deps.resolveIps,
        skipDns,
      });
      if (!hopSafety.ok) {
        return {
          status: hopSafety.status,
          provider: PAGE_FETCH_PROVIDER,
          requestedUrl: req.url,
          finalUrl: current,
          retrievedAt,
          durationMs: Date.now() - started,
          errorMessage: hopSafety.reason,
          warning: `Redirect target blocked: ${hopSafety.reason}`,
        };
      }

      try {
        res = await fetchImpl(current, {
          method: "GET",
          redirect: "manual",
          headers: {
            Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1",
            "User-Agent": "RickResearchBot/0.4 (+local; PAGE_FETCH)",
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isTimeout =
          /timeout|aborted|TimeoutError/i.test(msg) ||
          (err instanceof Error && err.name === "TimeoutError");
        const status: PageFetchStatus = isTimeout ? "TIMEOUT" : "NETWORK_ERROR";
        console.info(
          JSON.stringify({
            event: "page_fetch",
            runId: req.runId,
            requestedUrl: req.url,
            finalDomain: domainFromUrl(current),
            status,
            httpStatus: null,
            contentType: null,
            bytesRetrieved: 0,
            textLength: 0,
            truncated: false,
            durationMs: Date.now() - started,
          }),
        );
        return {
          status,
          provider: PAGE_FETCH_PROVIDER,
          requestedUrl: req.url,
          finalUrl: current,
          retrievedAt,
          durationMs: Date.now() - started,
          errorMessage: msg,
          warning: msg,
        };
      }

      // Redirect
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get("location");
        if (!loc) {
          return {
            status: "INVALID_RESPONSE",
            provider: PAGE_FETCH_PROVIDER,
            requestedUrl: req.url,
            finalUrl: current,
            retrievedAt,
            httpStatus: res.status,
            durationMs: Date.now() - started,
            errorMessage: "Redirect without Location header",
          };
        }
        let next: string;
        try {
          next = new URL(loc, current).toString();
        } catch {
          return {
            status: "INVALID_URL",
            provider: PAGE_FETCH_PROVIDER,
            requestedUrl: req.url,
            finalUrl: current,
            retrievedAt,
            httpStatus: res.status,
            durationMs: Date.now() - started,
            errorMessage: `Invalid redirect Location: ${loc}`,
          };
        }
        const redirSafe = await validateResearchPageUrlAsync(next, {
          resolveIps: deps.resolveIps,
          skipDns,
        });
        if (!redirSafe.ok) {
          return {
            status: redirSafe.status,
            provider: PAGE_FETCH_PROVIDER,
            requestedUrl: req.url,
            finalUrl: next,
            retrievedAt,
            httpStatus: res.status,
            durationMs: Date.now() - started,
            errorMessage: redirSafe.reason,
            warning: `Blocked redirect to private/invalid target`,
          };
        }
        redirects += 1;
        if (redirects > maxRedirects) {
          return {
            status: "INVALID_RESPONSE",
            provider: PAGE_FETCH_PROVIDER,
            requestedUrl: req.url,
            finalUrl: next,
            retrievedAt,
            httpStatus: res.status,
            durationMs: Date.now() - started,
            errorMessage: `Exceeded max redirects (${maxRedirects})`,
          };
        }
        current = next;
        continue;
      }

      break;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      status: "NETWORK_ERROR",
      provider: PAGE_FETCH_PROVIDER,
      requestedUrl: req.url,
      retrievedAt,
      durationMs: Date.now() - started,
      errorMessage: msg,
    };
  }

  if (!res) {
    return {
      status: "NETWORK_ERROR",
      provider: PAGE_FETCH_PROVIDER,
      requestedUrl: req.url,
      retrievedAt,
      durationMs: Date.now() - started,
      errorMessage: "No response",
    };
  }

  const finalUrl = current;
  const contentType = res.headers.get("content-type") ?? undefined;

  if (!res.ok) {
    const status = mapHttpStatus(res.status);
    console.info(
      JSON.stringify({
        event: "page_fetch",
        runId: req.runId,
        requestedUrl: req.url,
        finalDomain: domainFromUrl(finalUrl),
        status,
        httpStatus: res.status,
        contentType: contentType ?? null,
        bytesRetrieved: 0,
        textLength: 0,
        truncated: false,
        durationMs: Date.now() - started,
      }),
    );
    return {
      status,
      provider: PAGE_FETCH_PROVIDER,
      requestedUrl: req.url,
      finalUrl,
      retrievedAt,
      httpStatus: res.status,
      contentType,
      durationMs: Date.now() - started,
      errorMessage: `HTTP ${res.status}`,
      warning: `Page fetch ${status} (HTTP ${res.status})`,
    };
  }

  if (isUnsupportedContentType(contentType)) {
    return {
      status: "UNSUPPORTED_CONTENT",
      provider: PAGE_FETCH_PROVIDER,
      requestedUrl: req.url,
      finalUrl,
      retrievedAt,
      httpStatus: res.status,
      contentType,
      durationMs: Date.now() - started,
      errorMessage: `Unsupported content-type: ${contentType}`,
      warning: `UNSUPPORTED_CONTENT: ${contentType}`,
    };
  }

  const body = await readBoundedBody(res, maxBytes);
  const looksHtml =
    isHtmlContentType(contentType) ||
    (!contentType && /<html[\s>]/i.test(body.text.slice(0, 500)));
  const looksPlain = isPlainTextContentType(contentType) || !looksHtml;

  const extracted = looksHtml
    ? extractFromHtml(body.text, maxTextChars)
    : extractFromPlainText(body.text, maxTextChars);

  const truncated = extracted.truncated || body.truncatedBytes;

  if (!isUsefulText(extracted.text)) {
    console.info(
      JSON.stringify({
        event: "page_fetch",
        runId: req.runId,
        requestedUrl: req.url,
        finalDomain: domainFromUrl(finalUrl),
        status: "NO_CONTENT",
        httpStatus: res.status,
        contentType: contentType ?? null,
        bytesRetrieved: body.bytes,
        textLength: extracted.textLength,
        truncated,
        durationMs: Date.now() - started,
      }),
    );
    return {
      status: "NO_CONTENT",
      provider: PAGE_FETCH_PROVIDER,
      requestedUrl: req.url,
      finalUrl,
      retrievedAt,
      httpStatus: res.status,
      contentType,
      bytesRetrieved: body.bytes,
      durationMs: Date.now() - started,
      warning: "HTTP OK but extraction produced no usable text",
      errorMessage: "NO_CONTENT",
    };
  }

  const page = {
    url: req.url,
    finalUrl,
    title: extracted.title,
    retrievedAt,
    contentType,
    text: extracted.text,
    textLength: extracted.textLength,
    truncated,
    metadata: {
      extractMethod: extracted.method,
      bytesRetrieved: body.bytes,
      httpStatus: res.status,
      redirects,
    },
  };

  const evidence = toEvidence({
    req,
    finalUrl,
    title: extracted.title,
    text: extracted.text,
    retrievedAt,
    contentType,
    truncated,
    httpStatus: res.status,
    bytesRetrieved: body.bytes,
    extractMethod: extracted.method,
  });

  console.info(
    JSON.stringify({
      event: "page_fetch",
      runId: req.runId,
      requestedUrl: req.url,
      finalDomain: domainFromUrl(finalUrl),
      status: "SUCCESS",
      httpStatus: res.status,
      contentType: contentType ?? null,
      bytesRetrieved: body.bytes,
      textLength: extracted.textLength,
      truncated,
      durationMs: Date.now() - started,
    }),
  );

  return {
    status: "SUCCESS",
    provider: PAGE_FETCH_PROVIDER,
    requestedUrl: req.url,
    finalUrl,
    retrievedAt,
    httpStatus: res.status,
    contentType,
    bytesRetrieved: body.bytes,
    durationMs: Date.now() - started,
    page,
    evidence,
  };
}

export const pageFetchAdapter: PageFetchAdapter = {
  id: PAGE_FETCH_SOURCE_ID,
  provider: PAGE_FETCH_PROVIDER,
  fetchPage: (req) => fetchResearchPage(req),
};
