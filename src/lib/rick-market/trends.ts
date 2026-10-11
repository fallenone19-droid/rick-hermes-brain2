import { liveValue, noData, type MarketValue } from "./values";

/**
 * Google does not give this install a Trends partner API.
 * Interest-over-time uses the same unofficial endpoint the Trends site uses.
 * Every point is labeled with that source. Failure is NO DATA.
 */
export const TRENDS_SOURCE = "google-trends-interest-over-time-unofficial";

export type TrendsFetch = (url: string) => Promise<{ status: number; text: string }>;

export type TrendPoint = { date: string; interest: number };

export type TrendSeries = {
  keyword: string;
  source: string;
  observedAt: string;
  status: "LIVE" | "NO_DATA";
  reason?: string;
  points: TrendPoint[];
  average: MarketValue;
  direction: "RISING" | "FALLING" | "FLAT" | "NO_DATA";
};

function stripXssi(text: string): string {
  return text.replace(/^\)\]\}',?\s*/, "");
}

export function directionFromPoints(points: TrendPoint[]): "RISING" | "FALLING" | "FLAT" | "NO_DATA" {
  if (points.length < 4) return "NO_DATA";
  const third = Math.floor(points.length / 3);
  const avg = (slice: TrendPoint[]) => slice.reduce((sum, p) => sum + p.interest, 0) / slice.length;
  const early = avg(points.slice(0, third));
  const late = avg(points.slice(points.length - third));
  if (late > early * 1.15) return "RISING";
  if (late < early * 0.85) return "FALLING";
  return "FLAT";
}

export function createTrendsClient(opts: { fetchImpl: TrendsFetch; now?: () => string; geo?: string }) {
  const now = opts.now ?? (() => new Date().toISOString());
  const geo = opts.geo || "US";

  return {
    async interestOverTime(keyword: string): Promise<TrendSeries> {
      const observedAt = now();
      const empty = (reason: string): TrendSeries => ({
        keyword,
        source: TRENDS_SOURCE,
        observedAt,
        status: "NO_DATA",
        reason,
        points: [],
        average: noData(TRENDS_SOURCE, observedAt, reason),
        direction: "NO_DATA",
      });
      const q = keyword.trim();
      if (!q) return empty("empty keyword");
      const exploreReq = {
        comparisonItem: [{ keyword: q, geo, time: "today 12-m" }],
        category: 0,
        property: "",
      };
      const exploreUrl = `https://trends.google.com/trends/api/explore?hl=en-US&tz=300&req=${encodeURIComponent(JSON.stringify(exploreReq))}`;
      let explore: { status: number; text: string };
      try {
        explore = await opts.fetchImpl(exploreUrl);
      } catch {
        return empty("trends request failed");
      }
      if (explore.status < 200 || explore.status >= 300) return empty(`http ${explore.status}`);
      let widgets: { id?: string; token?: string; request?: unknown }[] = [];
      try {
        const parsed = JSON.parse(stripXssi(explore.text)) as { widgets?: typeof widgets };
        widgets = parsed.widgets || [];
      } catch {
        return empty("trends explore response unreadable");
      }
      const widget = widgets.find((w) => w.id === "TIMESERIES");
      if (!widget?.token || !widget.request) return empty("no TIMESERIES widget");
      const dataUrl =
        `https://trends.google.com/trends/api/widgetdata/multiline?hl=en-US&tz=300` +
        `&req=${encodeURIComponent(JSON.stringify(widget.request))}&token=${encodeURIComponent(widget.token)}`;
      let data: { status: number; text: string };
      try {
        data = await opts.fetchImpl(dataUrl);
      } catch {
        return empty("trends series request failed");
      }
      if (data.status < 200 || data.status >= 300) return empty(`http ${data.status}`);
      let timeline: { formattedTime?: string; formattedAxisTime?: string; value?: number[] }[] = [];
      try {
        const parsed = JSON.parse(stripXssi(data.text)) as {
          default?: { timelineData?: typeof timeline };
        };
        timeline = parsed.default?.timelineData || [];
      } catch {
        return empty("trends series response unreadable");
      }
      const points: TrendPoint[] = [];
      for (const row of timeline) {
        const interest = row.value?.[0];
        const date = row.formattedAxisTime || row.formattedTime || "";
        if (typeof interest !== "number" || !date) continue;
        points.push({ date, interest });
      }
      if (!points.length) return empty("no interest points");
      const average = points.reduce((sum, p) => sum + p.interest, 0) / points.length;
      return {
        keyword: q,
        source: TRENDS_SOURCE,
        observedAt,
        status: "LIVE",
        points,
        average: liveValue(Math.round(average * 10) / 10, TRENDS_SOURCE, observedAt),
        direction: directionFromPoints(points),
      };
    },
  };
}
