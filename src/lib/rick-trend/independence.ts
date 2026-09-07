/**
 * Independence / syndication — copies of one article ≠ independent signals.
 */
export function normalizeIndependenceKey(opts: {
  url?: string;
  title?: string;
  sourceName?: string;
}): string {
  const url = (opts.url ?? "").trim().toLowerCase();
  if (url) {
    try {
      const u = new URL(url);
      u.hash = "";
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
      return `url:${u.hostname}${path}`;
    } catch {
      return `url:${url}`;
    }
  }
  const title = (opts.title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  const src = (opts.sourceName ?? "unknown").toLowerCase();
  if (title) return `title:${src}:${title}`;
  return `source:${src}`;
}

export function countIndependentKeys(keys: string[]): number {
  return new Set(keys.filter(Boolean)).size;
}

/** Collapse syndicated copies: keep first observation per independence key. */
export function dedupeByIndependenceKey<T extends { independenceKey: string }>(
  items: T[],
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.independenceKey)) continue;
    seen.add(item.independenceKey);
    out.push(item);
  }
  return out;
}
