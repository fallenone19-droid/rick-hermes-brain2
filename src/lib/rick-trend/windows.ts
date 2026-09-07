/**
 * Explicit time windows and bucketing — never invent missing observations.
 */
import type { TrendBucketGranularity, TrendPeriod, TrendTimeWindow } from "./types";

const DAY_MS = 86_400_000;

export function windowToMs(window: TrendTimeWindow): number | null {
  switch (window) {
    case "LAST_7_DAYS":
      return 7 * DAY_MS;
    case "LAST_30_DAYS":
      return 30 * DAY_MS;
    case "LAST_90_DAYS":
      return 90 * DAY_MS;
    case "LAST_12_MONTHS":
      return 365 * DAY_MS;
    case "YEAR_OVER_YEAR":
      return 365 * DAY_MS;
    case "CUSTOM":
      return null;
  }
}

export function buildPeriod(
  window: TrendTimeWindow,
  opts?: { now?: Date; from?: string; to?: string },
): TrendPeriod {
  const now = opts?.now ?? new Date();
  if (window === "CUSTOM" && opts?.from && opts?.to) {
    return {
      window,
      from: opts.from,
      to: opts.to,
      label: `CUSTOM ${opts.from.slice(0, 10)} → ${opts.to.slice(0, 10)}`,
    };
  }
  const ms = windowToMs(window) ?? 90 * DAY_MS;
  const to = now.toISOString();
  const from = new Date(now.getTime() - ms).toISOString();
  return {
    window,
    from,
    to,
    label: `${window} (${from.slice(0, 10)} → ${to.slice(0, 10)})`,
  };
}

/** Pick granularity from available dated observations — do not invent empty buckets. */
export function chooseGranularity(
  datedIso: string[],
): TrendBucketGranularity {
  if (datedIso.length < 2) return "month";
  const times = datedIso
    .map((d) => Date.parse(d))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (times.length < 2) return "month";
  const span = times[times.length - 1]! - times[0]!;
  if (span <= 14 * DAY_MS) return "day";
  if (span <= 90 * DAY_MS) return "week";
  if (span <= 400 * DAY_MS) return "month";
  if (span <= 900 * DAY_MS) return "quarter";
  return "year";
}

export function bucketKey(
  iso: string,
  granularity: TrendBucketGranularity,
): string | undefined {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return undefined;
  const d = new Date(t);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  if (granularity === "day") {
    return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  if (granularity === "week") {
    const tmp = new Date(Date.UTC(y, m - 1, day));
    const onejan = new Date(Date.UTC(y, 0, 1));
    const week = Math.ceil(
      ((tmp.getTime() - onejan.getTime()) / DAY_MS + onejan.getUTCDay() + 1) / 7,
    );
    return `${y}-W${String(week).padStart(2, "0")}`;
  }
  if (granularity === "month") {
    return `${y}-${String(m).padStart(2, "0")}`;
  }
  if (granularity === "quarter") {
    const q = Math.floor((m - 1) / 3) + 1;
    return `${y}-Q${q}`;
  }
  return `${y}`;
}

/**
 * Group dated values into buckets that actually have observations.
 * Does NOT fill empty buckets with zeros.
 */
export function bucketObservations<T extends { date: string }>(
  items: T[],
  granularity?: TrendBucketGranularity,
): Map<string, T[]> {
  const dates = items.map((i) => i.date);
  const g = granularity ?? chooseGranularity(dates);
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = bucketKey(item.date, g);
    if (!key) continue;
    const arr = map.get(key) ?? [];
    arr.push(item);
    map.set(key, arr);
  }
  return map;
}

/** Prefer eventDate → publishedAt; never use retrieval alone as event date. */
export function resolveObservationDate(opts: {
  eventDate?: string;
  publishedAt?: string;
  retrievedAt?: string;
  queryDateTerm?: string;
}): { date?: string; kind: "event" | "published" | "retrieval_only" | "query_term" | "none"; warning?: string } {
  if (opts.eventDate && /^\d{4}/.test(opts.eventDate)) {
    return { date: opts.eventDate, kind: "event" };
  }
  if (opts.publishedAt && /^\d{4}/.test(opts.publishedAt)) {
    return { date: opts.publishedAt, kind: "published" };
  }
  if (opts.queryDateTerm && /^\d{4}/.test(opts.queryDateTerm)) {
    return {
      date: opts.queryDateTerm,
      kind: "query_term",
      warning:
        "Date came from query text only — not proof of publication/event date",
    };
  }
  if (opts.retrievedAt) {
    return {
      date: undefined,
      kind: "retrieval_only",
      warning:
        "Retrieval date must not be treated as event/publication date for trend",
    };
  }
  return { date: undefined, kind: "none" };
}
