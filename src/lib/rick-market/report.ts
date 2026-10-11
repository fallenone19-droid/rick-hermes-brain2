import { formatMarketValue, noData, type MarketValue } from "./values";
import { createEtsyClient, type EtsyFetch, type EtsyKeywordScore } from "./etsy";
import { createTrendsClient, type TrendSeries, type TrendsFetch } from "./trends";
import { createYoutubeClient, freshYoutubeBudget, type YoutubeFetch, type YoutubeVideo } from "./youtube";

export const ETSY_PRINTABLE_NICHES = [
  "weekly planner printable",
  "budget planner printable",
  "meal planner printable",
  "teacher planner printable",
  "wedding planner printable",
  "fitness planner printable",
  "adhd planner printable",
  "student planner printable",
  "habit tracker printable",
  "gratitude journal printable",
] as const;

export const YOUTUBE_IDEA_KEYWORDS = [
  "printable planner tutorial",
  "etsy printable shop",
  "digital planner goodnotes",
  "budget planner setup",
  "teacher planner haul",
  "adhd planner",
  "wedding planner diy",
  "meal prep planner",
  "habit tracker journal",
  "small business planner",
] as const;

export const PAID_TOOLS_NOTE =
  "Paid tools such as eRank and Keepa are not connected. Rick may propose one later only through a spending gate that states the expected value. This report does not spend.";

export type VideoIdea = {
  keyword: string;
  title: string;
  channelTitle: string;
  videoId: string;
  views: MarketValue;
};

export type MarketReport = {
  generatedAt: string;
  etsy: { status: "LIVE" | "NO_DATA"; reason?: string; rows: EtsyKeywordScore[] };
  youtube: { status: "LIVE" | "NO_DATA"; reason?: string; ideas: VideoIdea[]; trendingRegion: string };
  trends: { status: "LIVE" | "NO_DATA"; reason?: string; rows: TrendSeries[] };
  paidTools: string;
};

function isScore(row: EtsyKeywordScore | MarketValue): row is EtsyKeywordScore {
  return "demandVsCompetition" in row;
}

function bestIdea(videos: YoutubeVideo[] | MarketValue, keyword: string, observedAt: string): VideoIdea {
  if (!Array.isArray(videos) || !videos.length) {
    return {
      keyword,
      title: "",
      channelTitle: "",
      videoId: "",
      views: noData("youtube/v3/videos.statistics.viewCount", observedAt, Array.isArray(videos) ? "no videos" : videos.reason || "NO DATA"),
    };
  }
  const ranked = [...videos].sort((a, b) => (b.views.value ?? -1) - (a.views.value ?? -1));
  const top = ranked[0]!;
  return {
    keyword,
    title: top.title,
    channelTitle: top.channelTitle,
    videoId: top.videoId,
    views: top.views,
  };
}

export async function buildMarketReport(opts: {
  youtubeKey?: string;
  etsyKey?: string;
  etsySharedSecret?: string;
  youtubeFetch: YoutubeFetch;
  etsyFetch: EtsyFetch;
  trendsFetch: TrendsFetch;
  now?: () => string;
  pause?: () => Promise<void>;
}): Promise<MarketReport> {
  const now = opts.now ?? (() => new Date().toISOString());
  const generatedAt = now();
  const pause = opts.pause ?? (async () => {});
  const youtube = createYoutubeClient({
    apiKey: opts.youtubeKey,
    fetchImpl: opts.youtubeFetch,
    budget: freshYoutubeBudget(1_200),
    now,
  });
  const etsy = createEtsyClient({
    apiKey: opts.etsyKey,
    sharedSecret: opts.etsySharedSecret,
    fetchImpl: opts.etsyFetch,
    now,
    maxSearches: ETSY_PRINTABLE_NICHES.length,
  });
  const trends = createTrendsClient({ fetchImpl: opts.trendsFetch, now });

  const etsyRows: EtsyKeywordScore[] = [];
  let etsyReason: string | undefined;
  for (const keyword of ETSY_PRINTABLE_NICHES) {
    const row = await etsy.searchActive(keyword);
    if (!isScore(row)) {
      etsyReason = row.reason;
      break;
    }
    etsyRows.push(row);
  }
  etsyRows.sort((a, b) => (b.demandVsCompetition.value ?? -1) - (a.demandVsCompetition.value ?? -1));

  const ideas: VideoIdea[] = [];
  let youtubeReason: string | undefined;
  for (const keyword of YOUTUBE_IDEA_KEYWORDS) {
    const videos = await youtube.searchVideos(keyword, 5);
    if (!Array.isArray(videos)) {
      youtubeReason = videos.reason;
      ideas.push(bestIdea(videos, keyword, generatedAt));
      break;
    }
    ideas.push(bestIdea(videos, keyword, generatedAt));
  }

  const trendRows: TrendSeries[] = [];
  let trendsReason: string | undefined;
  for (const keyword of ETSY_PRINTABLE_NICHES) {
    const series = await trends.interestOverTime(keyword);
    trendRows.push(series);
    if (series.status !== "LIVE" && !trendsReason) trendsReason = series.reason;
    await pause();
  }

  return {
    generatedAt,
    etsy: {
      status: etsyRows.length === ETSY_PRINTABLE_NICHES.length ? "LIVE" : "NO_DATA",
      reason: etsyRows.length === ETSY_PRINTABLE_NICHES.length ? undefined : etsyReason || "incomplete",
      rows: etsyRows,
    },
    youtube: {
      status: ideas.filter((idea) => idea.views.status === "LIVE").length === YOUTUBE_IDEA_KEYWORDS.length ? "LIVE" : "NO_DATA",
      reason: youtubeReason,
      ideas,
      trendingRegion: "US",
    },
    trends: {
      status: trendRows.every((row) => row.status === "LIVE") ? "LIVE" : "NO_DATA",
      reason: trendRows.every((row) => row.status === "LIVE") ? undefined : trendsReason,
      rows: trendRows,
    },
    paidTools: PAID_TOOLS_NOTE,
  };
}

export function renderMarketReportMarkdown(report: MarketReport): string {
  const lines = [
    "# Real market data report",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "Every number includes its source and time. Missing live data is NO DATA.",
    "",
    "## Etsy printable and planner niches",
    "",
  ];
  if (!report.etsy.rows.length) {
    lines.push(`NO DATA (${report.etsy.reason || "etsy"})`, "");
  } else {
    lines.push("Ranked by favorites per log of active listings. Higher means more favorites against the listing count.", "");
    report.etsy.rows.forEach((row, index) => {
      const example = row.examples[0];
      lines.push(
        `${index + 1}. ${row.keyword}`,
        `   demand vs competition: ${formatMarketValue(row.demandVsCompetition)}`,
        `   active listings: ${formatMarketValue(row.listingCount)}`,
        `   median favorites: ${formatMarketValue(row.medianFavorites)}`,
        `   median price USD: ${formatMarketValue(row.medianPriceUsd)}`,
        `   median listing age days: ${formatMarketValue(row.medianAgeDays)}`,
        example ? `   example: ${example.title} ${example.url}`.trimEnd() : "   example: NO DATA",
      );
    });
    lines.push("");
  }
  lines.push("## YouTube video ideas backed by view counts", "");
  if (!report.youtube.ideas.length) {
    lines.push(`NO DATA (${report.youtube.reason || "youtube"})`, "");
  } else {
    report.youtube.ideas.forEach((idea, index) => {
      lines.push(
        `${index + 1}. ${idea.keyword}`,
        `   example: ${idea.title || "NO DATA"} (${idea.channelTitle || "channel NO DATA"})`,
        `   views: ${formatMarketValue(idea.views)}`,
      );
    });
    lines.push("");
  }
  lines.push("## Google Trends interest", "");
  if (!report.trends.rows.length) {
    lines.push("NO DATA", "");
  } else {
    for (const row of report.trends.rows) {
      lines.push(
        `- ${row.keyword}: ${row.direction} average ${formatMarketValue(row.average)} source ${row.source} @ ${row.observedAt}`,
      );
    }
    lines.push("");
  }
  lines.push("## Paid tools", "", report.paidTools, "");
  return lines.join("\n");
}
