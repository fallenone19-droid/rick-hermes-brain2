export type PricingBand = {
  label: string;
  singleUsd: number;
  bundleUsd: number;
  note: string;
};

/** Draft-only bands — `[ESTIMATE]` until section 9 has sales proof. */
export function suggestBundlePricing(
  singleUsd: number,
  unitsInBundle: number,
): PricingBand {
  const single = Number(singleUsd);
  if (!Number.isFinite(single) || single <= 0) {
    throw new Error("singleUsd must be a positive number");
  }
  const units = Math.max(2, Math.floor(Number(unitsInBundle) || 2));
  const discount = units >= 5 ? 0.55 : units >= 3 ? 0.65 : 0.75;
  const bundleUsd = Math.round(single * units * discount * 100) / 100;
  return {
    label: `${units}-pack bundle`,
    singleUsd: single,
    bundleUsd,
    note: `[ESTIMATE] Bundle at ~${Math.round(discount * 100)}% of list × count; confirm after 14-day listing data.`,
  };
}

export function launchPriceTestProposal(opts: {
  currentUsd: number;
  testUsd: number;
  minDaysLive: number;
}): string {
  const cur = Number(opts.currentUsd);
  const test = Number(opts.testUsd);
  const days = Math.max(14, Math.floor(opts.minDaysLive || 14));
  if (!Number.isFinite(cur) || !Number.isFinite(test)) {
    throw new Error("prices must be numbers");
  }
  return (
    `Price A/B draft: keep $${cur.toFixed(2)} vs test $${test.toFixed(2)}. ` +
    `Run one variant at a time for ≥${days} days with stable title/thumb. ` +
    `Record views/favorites/sales in income-experiments; no silent platform edits — Michael approves.`
  );
}
