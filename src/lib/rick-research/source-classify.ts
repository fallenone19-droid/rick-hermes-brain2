/**
 * Stage 5 — conservative domain / source classification heuristics.
 * Classification is metadata, not proof of truth.
 */
import type { ResearchEvidence, SourceClass } from "@/lib/rick-research/types";

/** Explicitly known official platform domains (small allowlist — not "sounds official"). */
const OFFICIAL_PLATFORM_HOSTS: Record<string, string> = {
  "etsy.com": "etsy",
  "www.etsy.com": "etsy",
  "help.etsy.com": "etsy",
  "support.google.com": "google",
  "support.youtube.com": "youtube",
  "www.youtube.com": "youtube",
  "youtube.com": "youtube",
  "policies.google.com": "google",
  "irs.gov": "irs",
  "www.irs.gov": "irs",
};

const COMMUNITY_HOSTS = new Set([
  "reddit.com",
  "www.reddit.com",
  "old.reddit.com",
  "news.ycombinator.com",
  "quora.com",
  "www.quora.com",
  "stackexchange.com",
  "stackoverflow.com",
  "www.stackoverflow.com",
]);

const SOCIAL_HOSTS = new Set([
  "twitter.com",
  "x.com",
  "www.twitter.com",
  "facebook.com",
  "www.facebook.com",
  "instagram.com",
  "www.instagram.com",
  "tiktok.com",
  "www.tiktok.com",
  "linkedin.com",
  "www.linkedin.com",
]);

const MAJOR_NEWS_HOSTS = new Set([
  "nytimes.com",
  "www.nytimes.com",
  "reuters.com",
  "www.reuters.com",
  "bbc.com",
  "www.bbc.com",
  "bbc.co.uk",
  "apnews.com",
  "www.apnews.com",
  "theguardian.com",
  "www.theguardian.com",
  "wsj.com",
  "www.wsj.com",
  "bloomberg.com",
  "www.bloomberg.com",
]);

const MARKETPLACE_HOSTS = new Set([
  "amazon.com",
  "www.amazon.com",
  "ebay.com",
  "www.ebay.com",
  "etsy.com",
  "www.etsy.com",
]);

export function hostFromEvidence(ev: ResearchEvidence): string | undefined {
  const url = ev.url ?? (typeof ev.metadata?.finalUrl === "string" ? ev.metadata.finalUrl : undefined);
  if (!url) return undefined;
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return undefined;
  }
}

export function registrableHint(host: string): string {
  const parts = host.split(".");
  if (parts.length <= 2) return host;
  return parts.slice(-2).join(".");
}

export type ClassifyOpts = {
  /** Registry source kind when known. */
  registryKind?: "fixture" | "web" | "manual" | "queue";
  /** Explicit official platform id from allowlist / registry metadata. */
  officialPlatformId?: string;
};

/**
 * Classify a source. Prefer UNKNOWN over guessing prestige.
 * `.org` is NOT automatically authoritative.
 */
export function classifySource(
  ev: ResearchEvidence,
  opts: ClassifyOpts = {},
): SourceClass {
  if (ev.dataKind === "FIXTURE" || opts.registryKind === "fixture") {
    return "INTERNAL_FIXTURE";
  }
  if (
    ev.sourceType === "user" ||
    opts.registryKind === "manual" ||
    ev.metadata?.legacySourceId === "manual_user"
  ) {
    return "USER_SUPPLIED";
  }

  const host = hostFromEvidence(ev);
  if (!host) return "UNKNOWN";

  // Public suffixes before small official allowlist
  if (host.endsWith(".gov") || host.includes(".gov.")) return "GOVERNMENT";
  if (host.endsWith(".edu") || host.includes(".edu.")) return "ACADEMIC";

  if (opts.officialPlatformId || OFFICIAL_PLATFORM_HOSTS[host]) {
    if (OFFICIAL_PLATFORM_HOSTS[host] || opts.officialPlatformId) {
      return "PRIMARY_OFFICIAL";
    }
  }

  if (COMMUNITY_HOSTS.has(host) || host.endsWith(".reddit.com")) return "FORUM";
  if (SOCIAL_HOSTS.has(host)) return "SOCIAL";
  if (MAJOR_NEWS_HOSTS.has(host)) return "MAJOR_NEWS";

  const root = registrableHint(host);
  if (MARKETPLACE_HOSTS.has(host) || MARKETPLACE_HOSTS.has(root)) {
    return "MARKETPLACE";
  }

  // Blog / medium / subdomain patterns
  if (
    host.includes("blog.") ||
    host.endsWith("medium.com") ||
    host.endsWith("substack.com") ||
    host.endsWith("wordpress.com") ||
    host.endsWith("blogspot.com")
  ) {
    return "BLOG";
  }

  // Aggregators
  if (
    host.includes("news.google") ||
    host.endsWith("feedly.com") ||
    host.includes("aggregator")
  ) {
    return "AGGREGATOR";
  }

  // Generic company site: has a clear commercial TLD host, not .org alone
  if (host.endsWith(".com") || host.endsWith(".io") || host.endsWith(".co")) {
    return "COMPANY";
  }

  // .org and everything else → UNKNOWN (do not auto-elevate .org)
  return "UNKNOWN";
}

export function officialPlatformIdForHost(host: string | undefined): string | undefined {
  if (!host) return undefined;
  return OFFICIAL_PLATFORM_HOSTS[host];
}

export function isCommunityClass(c: SourceClass): boolean {
  return c === "COMMUNITY" || c === "FORUM" || c === "SOCIAL";
}
