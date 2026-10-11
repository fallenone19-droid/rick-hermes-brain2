import { liveValue, noData, type MarketValue } from "./values";

export type EtsyFetch = (
  url: string,
  headers: Record<string, string>,
) => Promise<{ status: number; json: unknown }>;

export type EtsyListing = {
  listingId: string;
  title: string;
  url: string;
  price: MarketValue;
  favorites: MarketValue;
  ageDays: MarketValue;
};

export type EtsyKeywordScore = {
  keyword: string;
  listingCount: MarketValue;
  medianFavorites: MarketValue;
  medianPriceUsd: MarketValue;
  medianAgeDays: MarketValue;
  /** Favorites divided by log10(listing count + 10). Both inputs must be live. */
  demandVsCompetition: MarketValue;
  examples: EtsyListing[];
};

function median(nums: number[]): number | null {
  if (!nums.length) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function scoreKeyword(opts: {
  keyword: string;
  count: number | null;
  listings: EtsyListing[];
  observedAt: string;
  source: string;
}): EtsyKeywordScore {
  const favorites = opts.listings
    .filter((row) => row.favorites.status === "LIVE" && row.favorites.value != null)
    .map((row) => row.favorites.value!);
  const prices = opts.listings
    .filter((row) => row.price.status === "LIVE" && row.price.value != null)
    .map((row) => row.price.value!);
  const ages = opts.listings
    .filter((row) => row.ageDays.status === "LIVE" && row.ageDays.value != null)
    .map((row) => row.ageDays.value!);
  const listingCount =
    opts.count != null && Number.isFinite(opts.count)
      ? liveValue(opts.count, `${opts.source}.count`, opts.observedAt)
      : noData(opts.source, opts.observedAt, "listing count missing");
  const medFav = median(favorites);
  const medPrice = median(prices);
  const medAge = median(ages);
  const medianFavorites =
    medFav == null
      ? noData(opts.source, opts.observedAt, "no favorite counts")
      : liveValue(medFav, `${opts.source}.num_favorers`, opts.observedAt);
  const medianPriceUsd =
    medPrice == null
      ? noData(opts.source, opts.observedAt, "no USD prices")
      : liveValue(medPrice, `${opts.source}.price`, opts.observedAt);
  const medianAgeDays =
    medAge == null
      ? noData(opts.source, opts.observedAt, "no listing ages")
      : liveValue(medAge, `${opts.source}.original_creation_timestamp`, opts.observedAt);
  let demandVsCompetition: MarketValue = noData(
    opts.source,
    opts.observedAt,
    "need live listing count and favorites",
  );
  if (listingCount.status === "LIVE" && medianFavorites.status === "LIVE" && listingCount.value != null && medianFavorites.value != null) {
    const score = medianFavorites.value / Math.log10(listingCount.value + 10);
    demandVsCompetition = liveValue(
      Math.round(score * 100) / 100,
      `${opts.source}.favorites_per_log_listings`,
      opts.observedAt,
    );
  }
  return {
    keyword: opts.keyword,
    listingCount,
    medianFavorites,
    medianPriceUsd,
    medianAgeDays,
    demandVsCompetition,
    examples: opts.listings.slice(0, 3),
  };
}

export function createEtsyClient(opts: {
  apiKey?: string;
  sharedSecret?: string;
  fetchImpl: EtsyFetch;
  now?: () => string;
  maxSearches?: number;
}) {
  const now = opts.now ?? (() => new Date().toISOString());
  let searchesLeft = opts.maxSearches ?? 10;
  const key = (opts.apiKey || "").trim();
  const secret = (opts.sharedSecret || "").trim();
  const headerKey = secret && !key.includes(":") ? `${key}:${secret}` : key;
  const source = "etsy/v3/application/listings/active";

  return {
    async searchActive(keyword: string, limit = 25): Promise<EtsyKeywordScore | MarketValue> {
      const observedAt = now();
      const q = keyword.trim();
      if (!q) return noData(source, observedAt, "empty keyword");
      if (!headerKey) return noData(source, observedAt, "RICK_ETSY_API_KEY missing");
      if (searchesLeft <= 0) return noData(source, observedAt, "QUOTA: etsy search cap for this report");
      searchesLeft -= 1;
      const cap = Math.min(Math.max(limit, 1), 25);
      const url = `https://openapi.etsy.com/v3/application/listings/active?keywords=${encodeURIComponent(q)}&limit=${cap}&sort_on=score`;
      const res = await opts.fetchImpl(url, { "x-api-key": headerKey });
      if (res.status === 429) return noData(source, observedAt, "QUOTA http 429");
      if (res.status < 200 || res.status >= 300 || !res.json || typeof res.json !== "object") {
        return noData(source, observedAt, `http ${res.status}`);
      }
      const body = res.json as { count?: number; results?: unknown[] };
      const results = Array.isArray(body.results) ? body.results : [];
      const listings: EtsyListing[] = results.map((item) => {
        const row = item as {
          listing_id?: number;
          title?: string;
          url?: string;
          num_favorers?: number;
          price?: { amount?: number; divisor?: number; currency_code?: string };
          original_creation_timestamp?: number;
          created_timestamp?: number;
        };
        const currency = row.price?.currency_code || "";
        const divisor = row.price?.divisor || 100;
        const price =
          currency === "USD" && row.price?.amount != null
            ? liveValue(row.price.amount / divisor, `${source}.price`, observedAt)
            : noData(source, observedAt, currency ? `currency ${currency}` : "price missing");
        const created = row.original_creation_timestamp || row.created_timestamp;
        const ageDays =
          created != null
            ? liveValue(
                Math.max(0, Math.round((Date.parse(observedAt) - created * 1000) / 86400000)),
                `${source}.original_creation_timestamp`,
                observedAt,
              )
            : noData(source, observedAt, "created timestamp missing");
        return {
          listingId: String(row.listing_id || ""),
          title: row.title || "",
          url: row.url || "",
          price,
          favorites:
            row.num_favorers != null
              ? liveValue(Number(row.num_favorers), `${source}.num_favorers`, observedAt)
              : noData(source, observedAt, "favorites missing"),
          ageDays,
        };
      });
      return scoreKeyword({
        keyword: q,
        count: typeof body.count === "number" ? body.count : null,
        listings,
        observedAt,
        source,
      });
    },
  };
}
