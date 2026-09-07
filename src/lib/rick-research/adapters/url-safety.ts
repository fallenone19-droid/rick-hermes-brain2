/**
 * URL validation + SSRF / private-network guards for PAGE_FETCH.
 * Stage 1 cyber: sync hostname/IP checks + async DNS rebinding defense.
 */
import type { PageFetchStatus } from "@/lib/rick-research/adapters/page-fetch-types";
import {
  hostnameLooksLocal,
  isIpv4,
  isIpv6Literal,
  isPrivateOrLocalIpv4,
  isPrivateOrLocalIpv6,
} from "@/lib/rick-cyber/ip";
import { evaluateDestination } from "@/lib/rick-cyber/policy";
import type { ResolveFn } from "@/lib/rick-cyber/dns";

const ALLOWED_SCHEMES = new Set(["http:", "https:"]);

export type UrlSafetyResult =
  | { ok: true; url: URL }
  | { ok: false; status: PageFetchStatus; reason: string };

export {
  isPrivateOrLocalIpv4,
  isPrivateOrLocalIpv6,
} from "@/lib/rick-cyber/ip";

/**
 * Validate a research page URL before fetch (sync — hostname/IP literals).
 * DNS rebinding check is in validateResearchPageUrlAsync.
 */
export function validateResearchPageUrl(raw: string): UrlSafetyResult {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { ok: false, status: "INVALID_URL", reason: "URL is empty" };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, status: "INVALID_URL", reason: "URL could not be parsed" };
  }

  if (!ALLOWED_SCHEMES.has(url.protocol)) {
    return {
      ok: false,
      status: "INVALID_URL",
      reason: `Unsupported scheme: ${url.protocol}`,
    };
  }

  const host = url.hostname.toLowerCase();
  if (!host) {
    return { ok: false, status: "INVALID_URL", reason: "Missing hostname" };
  }

  if (hostnameLooksLocal(host)) {
    return {
      ok: false,
      status: "BLOCKED_PRIVATE_TARGET",
      reason: `Blocked hostname: ${host}`,
    };
  }

  if (isIpv4(host) && isPrivateOrLocalIpv4(host)) {
    return {
      ok: false,
      status: "BLOCKED_PRIVATE_TARGET",
      reason: `Blocked private/local IPv4: ${host}`,
    };
  }

  if (isIpv6Literal(host) && isPrivateOrLocalIpv6(host)) {
    return {
      ok: false,
      status: "BLOCKED_PRIVATE_TARGET",
      reason: `Blocked private/local IPv6: ${host}`,
    };
  }

  if (url.username || url.password) {
    return {
      ok: false,
      status: "INVALID_URL",
      reason: "URLs with embedded credentials are not allowed",
    };
  }

  return { ok: true, url };
}

/**
 * Full validation including DNS resolution (rebinding defense).
 */
export async function validateResearchPageUrlAsync(
  raw: string,
  opts?: { resolveIps?: ResolveFn; skipDns?: boolean },
): Promise<UrlSafetyResult> {
  const sync = validateResearchPageUrl(raw);
  if (!sync.ok) return sync;

  const ev = await evaluateDestination({
    url: sync.url.toString(),
    policyClass: "UNTRUSTED_WEB_FETCH",
    operation: "PAGE_FETCH",
    resolveIps: opts?.resolveIps,
    skipDns: opts?.skipDns,
  });

  if (!ev.ok) {
    return {
      ok: false,
      status: "BLOCKED_PRIVATE_TARGET",
      reason: ev.reason,
    };
  }
  return { ok: true, url: sync.url };
}

/** Re-validate a redirect Location / final URL string (async + DNS). */
export async function validateRedirectTargetAsync(
  raw: string,
  opts?: { resolveIps?: ResolveFn },
): Promise<UrlSafetyResult> {
  return validateResearchPageUrlAsync(raw, opts);
}

/** Sync redirect check (literal IP / hostname) — kept for callers. */
export function validateRedirectTarget(raw: string): UrlSafetyResult {
  return validateResearchPageUrl(raw);
}

/** Normalize URL for in-run dedupe (host lowercased, strip hash/trackers, trailing slash). */
export function normalizePageUrlForDedupe(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    u.hostname = u.hostname.toLowerCase();
    for (const k of [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "fbclid",
      "gclid",
    ]) {
      u.searchParams.delete(k);
    }
    let path = u.pathname;
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    u.pathname = path || "/";
    return u.toString();
  } catch {
    return url.trim().toLowerCase();
  }
}

export function domainFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "unknown";
  }
}
