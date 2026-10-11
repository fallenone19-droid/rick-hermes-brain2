/** A number Rick is allowed to show. Missing live data is NO DATA, never a sample. */
export type MarketValue = {
  status: "LIVE" | "NO_DATA";
  value: number | null;
  source: string;
  observedAt: string;
  reason?: string;
};

export function liveValue(value: number, source: string, observedAt: string): MarketValue {
  return { status: "LIVE", value, source, observedAt };
}

export function noData(source: string, observedAt: string, reason: string): MarketValue {
  return { status: "NO_DATA", value: null, source, observedAt, reason };
}

export function formatMarketValue(v: MarketValue): string {
  if (v.status !== "LIVE" || v.value == null || !Number.isFinite(v.value)) {
    return `NO DATA (${v.source}${v.reason ? `: ${v.reason}` : ""})`;
  }
  return `${v.value} (${v.source} @ ${v.observedAt})`;
}
