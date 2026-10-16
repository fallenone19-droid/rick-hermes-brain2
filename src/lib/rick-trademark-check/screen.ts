import {
  ROADMAP_ITEM,
  type ListingTrademarkCheckInput,
  type ListingTrademarkCheckResult,
  type TrademarkCheckStatus,
} from "./contracts";
import { allListSources, loadMarkTermsBundle } from "./lists";
import {
  findHitsInText,
  mergeHits,
  uniqueMatchedTerms,
} from "./match";

function hasOfficialMarkers(...parts: string[]): boolean {
  const joined = parts.filter(Boolean).join(" ");
  return /™|®|\bofficial\b/i.test(joined);
}

export function runListingTrademarkCheck(
  opts: ListingTrademarkCheckInput,
): ListingTrademarkCheckResult {
  const bundle = loadMarkTermsBundle();
  const entries = bundle.entries;
  const subtitle = opts.subtitle ?? null;
  const niche = opts.niche ?? null;
  const keywords = opts.keywords ?? [];

  const rawHits = [
    ...findHitsInText(opts.title, "title", entries),
    ...(subtitle
      ? findHitsInText(subtitle, "subtitle", entries)
      : []),
    ...(niche ? findHitsInText(niche, "niche", entries) : []),
    ...keywords.flatMap((kw, i) =>
      findHitsInText(kw, "keyword", entries, i),
    ),
  ];
  const hits = mergeHits(rawHits);
  const matchedTerms = uniqueMatchedTerms(hits);

  let status: TrademarkCheckStatus = "REVIEW_REQUIRED";
  let note =
    "Automated list screen only — Michael must confirm clearance before any listing.";

  if (matchedTerms.length) {
    status = "BLOCKED";
    const sourceSet = new Set<string>();
    for (const h of hits) {
      for (const s of h.sources) sourceSet.add(s);
    }
    note =
      `Matched ${matchedTerms.length} mark(s) on the built-in watch list (${[...sourceSet].sort().join(", ")}). Do not list until manual clearance.`;
  } else if (hasOfficialMarkers(opts.title, subtitle ?? "", niche ?? "")) {
    status = "REVIEW_REQUIRED";
    note = "Copy contains ™, ®, or “official” — human trademark review required.";
  } else {
    status = "PASS";
    note =
      `No hits on the built-in watch list of ${entries.length} well-known marks (a short hand-made list, not the USPTO, Etsy or Amazon databases); still not legal clearance or a live USPTO search.`;
  }

  return {
    schemaVersion: 1,
    roadmapItem: ROADMAP_ITEM,
    status,
    title: opts.title,
    subtitle,
    niche,
    keywords: [...keywords],
    matchedTerms,
    hits,
    sourcesChecked: allListSources(),
    listSnapshotDate: bundle.snapshotDate,
    checkedAt: (opts.now || new Date()).toISOString(),
    note,
    liveUsptoEnabled: false,
  };
}

/** Narrow result for legacy draft pipelines (title + subtitle only). */
export function toTitleOnlyTrademarkResult(
  r: ListingTrademarkCheckResult,
): Pick<
  ListingTrademarkCheckResult,
  "status" | "title" | "subtitle" | "matchedTerms" | "checkedAt" | "note"
> {
  return {
    status: r.status,
    title: r.title,
    subtitle: r.subtitle,
    matchedTerms: r.matchedTerms,
    checkedAt: r.checkedAt,
    note: r.note,
  };
}
