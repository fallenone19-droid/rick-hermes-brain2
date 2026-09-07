/**
 * Time window helpers — UTC consistent.
 */
import type { TimeWindow } from "./types";

export function resolveWindow(
  window: TimeWindow,
  custom?: { start: string; end: string },
  now = new Date(),
): { periodStart: string; periodEnd: string } {
  if (window === "CUSTOM" && custom) {
    return { periodStart: custom.start, periodEnd: custom.end };
  }
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59),
  );
  const start = new Date(end);

  switch (window) {
    case "TODAY":
      start.setUTCHours(0, 0, 0, 0);
      break;
    case "YESTERDAY":
      start.setUTCDate(start.getUTCDate() - 1);
      start.setUTCHours(0, 0, 0, 0);
      end.setUTCDate(end.getUTCDate() - 1);
      end.setUTCHours(23, 59, 59, 999);
      break;
    case "LAST_7_DAYS":
      start.setUTCDate(start.getUTCDate() - 6);
      start.setUTCHours(0, 0, 0, 0);
      break;
    case "LAST_30_DAYS":
      start.setUTCDate(start.getUTCDate() - 29);
      start.setUTCHours(0, 0, 0, 0);
      break;
    case "THIS_MONTH":
      start.setUTCDate(1);
      start.setUTCHours(0, 0, 0, 0);
      break;
    case "LAST_MONTH": {
      start.setUTCMonth(start.getUTCMonth() - 1, 1);
      start.setUTCHours(0, 0, 0, 0);
      end.setUTCDate(0); // last day of previous month
      end.setUTCHours(23, 59, 59, 999);
      break;
    }
    case "QUARTER": {
      const q = Math.floor(now.getUTCMonth() / 3) * 3;
      start.setUTCMonth(q, 1);
      start.setUTCHours(0, 0, 0, 0);
      break;
    }
    case "YEAR_TO_DATE":
      start.setUTCMonth(0, 1);
      start.setUTCHours(0, 0, 0, 0);
      break;
    default:
      start.setUTCDate(start.getUTCDate() - 6);
      start.setUTCHours(0, 0, 0, 0);
  }

  return {
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
  };
}

export function previousComparablePeriod(opts: {
  periodStart: string;
  periodEnd: string;
}): { periodStart: string; periodEnd: string } {
  const s = new Date(opts.periodStart).getTime();
  const e = new Date(opts.periodEnd).getTime();
  const dur = e - s;
  return {
    periodStart: new Date(s - dur - 1).toISOString(),
    periodEnd: new Date(s - 1).toISOString(),
  };
}

export function inPeriod(
  obs: { periodStart?: string; periodEnd?: string; observedAt: string },
  periodStart: string,
  periodEnd: string,
): boolean {
  const t = new Date(obs.periodStart ?? obs.observedAt).getTime();
  return t >= new Date(periodStart).getTime() && t <= new Date(periodEnd).getTime();
}
