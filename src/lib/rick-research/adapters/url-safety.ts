/**
 * URL validation + SSRF / private-network guards for PAGE_FETCH.
 * Reject before any HTTP request when possible; re-check redirect targets.
 */
import type { PageFetchStatus } from "@/lib/rick-research/adapters/page-fetch-types";

const ALLOWED_SCHEMES = new Set(["http:", "https:"]);

/** Hostnames that must never be fetched for research. */
const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.google",
]);

export type UrlSafetyResult =
  | { ok: true; url: URL }
  | { ok: false; status: PageFetchStatus; reason: string };

function isIpv4(host: string): boolean {
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host);
}

function parseIpv4(host: string): number[] | null {
  if (!isIpv4(host)) return null;
  const parts = host.split(".").map((p) => Number(p));
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return parts;
}

/** True if IPv4 is loopback, private, link-local, or unspecified. */
export function isPrivateOrLocalIpv4(host: string): boolean {
  const parts = parseIpv4(host);
  if (!parts) return false;
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  return false;
}

function isIpv6Literal(host: string): boolean {
  return host.includes(":");
}

/** Conservative IPv6 local/private checks (incl. ::1, fc/fd ULA, fe80 link-local). */
export function isPrivateOrLocalIpv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "::1" || h === "::" || h === "0:0:0:0:0:0:0:1") return true;
  if (h.startsWith("fc") || h.startsWith("fd")) return true; // ULA
  if (h.startsWith("fe80")) return true; // link-local
  // IPv4-mapped ::ffff:127.0.0.1 etc.
  const mapped = h.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped?.[1] && isPrivateOrLocalIpv4(mapped[1])) return true;
  return false;
}

function hostnameLooksLocal(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  if (BLOCKED_HOSTNAMES.has(h)) return true;
  if (h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) {
    return true;
  }
  if (h === "metadata" || h.endsWith(".metadata")) return true;
  return false;
}

/**
 * Validate a research page URL before fetch.
 * Does not perform DNS — blocks literal private IPs and localhost hostnames.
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

  // Userinfo in URL can hide targets; reject credentials in research URLs
  if (url.username || url.password) {
    return {
      ok: false,
      status: "INVALID_URL",
      reason: "URLs with embedded credentials are not allowed",
    };
  }

  return { ok: true, url };
}

/** Re-validate a redirect Location / final URL string. */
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
