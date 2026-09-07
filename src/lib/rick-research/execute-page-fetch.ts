/**
 * Multi-page PAGE_FETCH executor — routes capability then fetches with bounded concurrency.
 * Does not put HTTP details here; delegates to page-fetch adapter.
 */
import type { ResearchEvidence } from "@/lib/rick-research/types";
import { routeResearchCapability } from "@/lib/rick-research/router";
import { nowIso } from "@/lib/rick-research/ids";
import type { PageFetchResult } from "@/lib/rick-research/adapters/page-fetch-types";
import {
  PAGE_FETCH_CONCURRENCY,
  PAGE_FETCH_DEFAULT_MAX_PAGES,
  PAGE_FETCH_SOURCE_ID,
} from "@/lib/rick-research/adapters/page-fetch-types";
import {
  fetchResearchPage,
  type PageFetchDeps,
} from "@/lib/rick-research/adapters/page-fetch";
import { normalizePageUrlForDedupe } from "@/lib/rick-research/adapters/url-safety";

export type PageFetchTarget = {
  url: string;
  discoveredFromEvidenceId?: string;
  searchTitle?: string;
};

export type ExecutePageFetchOpts = {
  targets: PageFetchTarget[];
  runId: string;
  query?: string;
  mode?: "live" | "mixed" | "fixture";
  requireLive?: boolean;
  maxPages?: number;
  concurrency?: number;
  pageFetchDeps?: PageFetchDeps;
};

export type ExecutePageFetchResult = {
  status: "READY" | "PARTIAL" | "FAILED" | "UNAVAILABLE";
  routeStatus: string;
  selectedSourceIds: string[];
  results: PageFetchResult[];
  evidence: ResearchEvidence[];
  warnings: string[];
  attempted: number;
  succeeded: number;
  failed: number;
  skippedDuplicates: number;
};

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Fetch multiple pages via router → PAGE_FETCH adapter.
 * Dedupes by normalized final/requested URL within the run.
 * One page failure does not abort the batch.
 */
export async function executePageFetches(
  opts: ExecutePageFetchOpts,
): Promise<ExecutePageFetchResult> {
  const mode = opts.mode ?? "live";
  const requireLive = opts.requireLive ?? mode === "live";
  const maxPages = opts.maxPages ?? PAGE_FETCH_DEFAULT_MAX_PAGES;
  const concurrency = opts.concurrency ?? PAGE_FETCH_CONCURRENCY;
  const started = nowIso();

  const route = routeResearchCapability({
    capability: "PAGE_FETCH",
    mode,
    requireLive,
  });

  if (route.status === "UNAVAILABLE" || route.selectedSources.length === 0) {
    return {
      status: "UNAVAILABLE",
      routeStatus: route.status,
      selectedSourceIds: [],
      results: [],
      evidence: [],
      warnings: [
        ...route.warnings,
        "PAGE_FETCH UNAVAILABLE — no live page adapter.",
      ],
      attempted: 0,
      succeeded: 0,
      failed: 0,
      skippedDuplicates: 0,
    };
  }

  // Prefer general web_page_fetch; wikipedia known-URL source is fine as secondary
  const selected =
    route.selectedSources.find((s) => s.id === PAGE_FETCH_SOURCE_ID) ??
    route.selectedSources[0]!;

  const seen = new Set<string>();
  const targets: PageFetchTarget[] = [];
  let skippedDuplicates = 0;
  for (const t of opts.targets) {
    if (!t.url?.trim()) continue;
    const key = normalizePageUrlForDedupe(t.url);
    if (seen.has(key)) {
      skippedDuplicates += 1;
      continue;
    }
    seen.add(key);
    targets.push(t);
    if (targets.length >= maxPages) break;
  }

  const results = await mapPool(targets, concurrency, async (t) => {
    return fetchResearchPage(
      {
        url: t.url,
        runId: opts.runId,
        query: opts.query,
        discoveredFromEvidenceId: t.discoveredFromEvidenceId,
        searchTitle: t.searchTitle,
      },
      opts.pageFetchDeps,
    );
  });

  // Secondary dedupe by finalUrl after redirects (keep first SUCCESS only)
  const finalSeen = new Set<string>();
  const dedupedResults: PageFetchResult[] = [];
  for (const r of results) {
    if (r.status === "SUCCESS" && r.finalUrl) {
      const key = normalizePageUrlForDedupe(r.finalUrl);
      if (finalSeen.has(key)) {
        skippedDuplicates += 1;
        dedupedResults.push({
          status: "NO_CONTENT",
          provider: r.provider,
          requestedUrl: r.requestedUrl,
          finalUrl: r.finalUrl,
          retrievedAt: r.retrievedAt,
          warning: `Duplicate final URL already fetched in this run — not double-counted: ${r.finalUrl}`,
          errorMessage: "DUPLICATE_FINAL_URL",
        });
        continue;
      }
      finalSeen.add(key);
    }
    dedupedResults.push(r);
  }

  const evidence = dedupedResults
    .filter((r) => r.status === "SUCCESS" && r.evidence)
    .map((r) => r.evidence!);

  const succeeded = evidence.length;
  const attempted = targets.length;
  const failed = attempted - succeeded;
  const warnings = [
    ...route.warnings,
    ...dedupedResults
      .filter((r) => r.status !== "SUCCESS")
      .map(
        (r) =>
          `PAGE_FETCH ${r.status}: ${r.requestedUrl}${r.errorMessage ? ` — ${r.errorMessage}` : ""}`,
      ),
  ];
  if (skippedDuplicates > 0) {
    warnings.push(`Skipped ${skippedDuplicates} duplicate URL(s) in this run.`);
  }

  let status: ExecutePageFetchResult["status"];
  if (succeeded === 0 && attempted === 0) status = "FAILED";
  else if (succeeded === 0) status = "FAILED";
  else if (failed > 0) status = "PARTIAL";
  else status = "READY";

  console.info(
    JSON.stringify({
      event: "page_fetch_batch",
      runId: opts.runId,
      started,
      ended: nowIso(),
      attempted,
      succeeded,
      failed,
      skippedDuplicates,
      status,
      concurrency,
      selectedSourceId: selected.id,
    }),
  );

  return {
    status,
    routeStatus: route.status,
    selectedSourceIds: [selected.id],
    results: dedupedResults,
    evidence,
    warnings,
    attempted,
    succeeded,
    failed,
    skippedDuplicates,
  };
}
