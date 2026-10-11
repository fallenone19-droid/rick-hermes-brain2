import { liveValue, noData, type MarketValue } from "./values";

/** YouTube Data API v3 costs. Search is expensive; list calls are 1 unit. */
export const YOUTUBE_SEARCH_UNITS = 100;
export const YOUTUBE_LIST_UNITS = 1;
export const YOUTUBE_DAILY_QUOTA_UNITS = 10_000;

export type YoutubeFetch = (url: string) => Promise<{ status: number; json: unknown }>;

export type YoutubeBudget = {
  unitsLeft: number;
};

export function freshYoutubeBudget(unitsLeft = 1_200): YoutubeBudget {
  return { unitsLeft: Math.min(unitsLeft, YOUTUBE_DAILY_QUOTA_UNITS) };
}

function spend(budget: YoutubeBudget, units: number, source: string, observedAt: string): MarketValue | null {
  if (budget.unitsLeft < units) {
    return noData(source, observedAt, `QUOTA: need ${units}, left ${budget.unitsLeft}`);
  }
  budget.unitsLeft -= units;
  return null;
}

export type YoutubeVideo = {
  videoId: string;
  title: string;
  channelTitle: string;
  publishedAt: string;
  views: MarketValue;
  likes: MarketValue;
  comments: MarketValue;
};

export type YoutubeChannel = {
  channelId: string;
  title: string;
  subscriberCount: MarketValue;
  viewCount: MarketValue;
  videoCount: MarketValue;
};

function numStat(raw: unknown, source: string, observedAt: string): MarketValue {
  if (raw == null || raw === "") return noData(source, observedAt, "field missing");
  const n = Number(raw);
  if (!Number.isFinite(n)) return noData(source, observedAt, "field not a number");
  return liveValue(n, source, observedAt);
}

export function createYoutubeClient(opts: {
  apiKey?: string;
  fetchImpl: YoutubeFetch;
  budget?: YoutubeBudget;
  now?: () => string;
}) {
  const budget = opts.budget ?? freshYoutubeBudget();
  const now = opts.now ?? (() => new Date().toISOString());
  const key = opts.apiKey || "";

  async function get(path: string, units: number, source: string): Promise<
    { ok: true; json: Record<string, unknown> } | { ok: false; error: MarketValue }
  > {
    const observedAt = now();
    if (!key) return { ok: false, error: noData(source, observedAt, "RICK_YOUTUBE_API_KEY missing") };
    const blocked = spend(budget, units, source, observedAt);
    if (blocked) return { ok: false, error: blocked };
    const url = `https://www.googleapis.com/youtube/v3/${path}${path.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}`;
    const res = await opts.fetchImpl(url);
    if (res.status === 403 || res.status === 429) {
      return { ok: false, error: noData(source, observedAt, `QUOTA_OR_DENIED http ${res.status}`) };
    }
    if (res.status < 200 || res.status >= 300 || !res.json || typeof res.json !== "object") {
      return { ok: false, error: noData(source, observedAt, `http ${res.status}`) };
    }
    return { ok: true, json: res.json as Record<string, unknown> };
  }

  return {
    budget,
    async searchVideos(keyword: string, maxResults = 5): Promise<YoutubeVideo[] | MarketValue> {
      const source = "youtube/v3/search+videos";
      const q = keyword.trim();
      if (!q) return noData(source, now(), "empty keyword");
      const cap = Math.min(Math.max(maxResults, 1), 10);
      const found = await get(
        `search?part=snippet&type=video&maxResults=${cap}&q=${encodeURIComponent(q)}`,
        YOUTUBE_SEARCH_UNITS,
        source,
      );
      if (!found.ok) return found.error;
      const items = Array.isArray(found.json.items) ? found.json.items : [];
      const ids = items
        .map((item) => {
          const row = item as { id?: { videoId?: string } };
          return row.id?.videoId || "";
        })
        .filter(Boolean);
      if (!ids.length) return [];
      const stats = await get(
        `videos?part=snippet,statistics&id=${encodeURIComponent(ids.join(","))}`,
        YOUTUBE_LIST_UNITS,
        source,
      );
      if (!stats.ok) return stats.error;
      const observedAt = now();
      const rows = Array.isArray(stats.json.items) ? stats.json.items : [];
      return rows.map((item) => {
        const row = item as {
          id?: string;
          snippet?: { title?: string; channelTitle?: string; publishedAt?: string };
          statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
        };
        return {
          videoId: String(row.id || ""),
          title: row.snippet?.title || "",
          channelTitle: row.snippet?.channelTitle || "",
          publishedAt: row.snippet?.publishedAt || "",
          views: numStat(row.statistics?.viewCount, "youtube/v3/videos.statistics.viewCount", observedAt),
          likes: numStat(row.statistics?.likeCount, "youtube/v3/videos.statistics.likeCount", observedAt),
          comments: numStat(row.statistics?.commentCount, "youtube/v3/videos.statistics.commentCount", observedAt),
        };
      });
    },

    async trending(regionCode = "US", videoCategoryId?: string): Promise<YoutubeVideo[] | MarketValue> {
      const source = "youtube/v3/videos.mostPopular";
      const cat = videoCategoryId ? `&videoCategoryId=${encodeURIComponent(videoCategoryId)}` : "";
      const res = await get(
        `videos?part=snippet,statistics&chart=mostPopular&regionCode=${encodeURIComponent(regionCode)}&maxResults=10${cat}`,
        YOUTUBE_LIST_UNITS,
        source,
      );
      if (!res.ok) return res.error;
      const observedAt = now();
      const rows = Array.isArray(res.json.items) ? res.json.items : [];
      return rows.map((item) => {
        const row = item as {
          id?: string;
          snippet?: { title?: string; channelTitle?: string; publishedAt?: string };
          statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
        };
        return {
          videoId: String(row.id || ""),
          title: row.snippet?.title || "",
          channelTitle: row.snippet?.channelTitle || "",
          publishedAt: row.snippet?.publishedAt || "",
          views: numStat(row.statistics?.viewCount, source, observedAt),
          likes: numStat(row.statistics?.likeCount, source, observedAt),
          comments: numStat(row.statistics?.commentCount, source, observedAt),
        };
      });
    },

    async channelStats(channelId: string): Promise<YoutubeChannel | MarketValue> {
      const source = "youtube/v3/channels";
      const id = channelId.trim();
      if (!id) return noData(source, now(), "empty channel");
      const query = id.startsWith("@")
        ? `channels?part=snippet,statistics&forHandle=${encodeURIComponent(id.slice(1))}`
        : `channels?part=snippet,statistics&id=${encodeURIComponent(id)}`;
      const res = await get(query, YOUTUBE_LIST_UNITS, source);
      if (!res.ok) return res.error;
      const observedAt = now();
      const row = (Array.isArray(res.json.items) ? res.json.items[0] : null) as
        | {
            id?: string;
            snippet?: { title?: string };
            statistics?: { subscriberCount?: string; viewCount?: string; videoCount?: string };
          }
        | null;
      if (!row) return noData(source, observedAt, "channel not found");
      return {
        channelId: String(row.id || id),
        title: row.snippet?.title || "",
        subscriberCount: numStat(row.statistics?.subscriberCount, `${source}.subscriberCount`, observedAt),
        viewCount: numStat(row.statistics?.viewCount, `${source}.viewCount`, observedAt),
        videoCount: numStat(row.statistics?.videoCount, `${source}.videoCount`, observedAt),
      };
    },
  };
}
