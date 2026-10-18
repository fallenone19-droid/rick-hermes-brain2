/**
 * One plain line for the routing report: how much of Cursor's free credit is left before it expires, and what the
 * jobs draw from after that. Rick cannot read Cursor's balance, so the balance comes from Michael (RICK_CURSOR_CREDIT.json);
 * without it the line says so instead of guessing. Spend figures are Rick's ESTIMATES (CursorBench cost per task).
 */
export type CreditFile = { free_credit_usd?: number; expires?: string; as_of?: string } | null;

const usd = (n: number) => `$${n.toFixed(2)}`;

export function creditLine(opts: { now: Date; creditSpentUsd: number; poolSpentUsd: number; credit: CreditFile }): string {
  const { credit } = opts;
  const expires = credit?.expires && Number.isFinite(Date.parse(credit.expires)) ? credit.expires : "2026-10-20";
  const days = Math.max(0, Math.ceil((Date.parse(expires) - opts.now.getTime()) / 86_400_000));
  const after = `After ${expires.slice(0, 10)}: models billed to credit (Gemini, Opus, Sonnet, GPT) have nothing to draw from and would use on-demand (the $20 hard limit; $0 used so far per Michael), while Composer and Grok draw from the Pro+ included usage (0% used so far). Check both on the Cursor usage page.`;
  if (typeof credit?.free_credit_usd === "number" && credit.free_credit_usd >= 0) {
    const left = Math.max(0, credit.free_credit_usd - opts.creditSpentUsd);
    return `Free credit: about ${usd(left)} left of ${usd(credit.free_credit_usd)} (balance${credit.as_of ? ` as of ${credit.as_of.slice(0, 10)}` : ""} minus ${usd(opts.creditSpentUsd)} of estimated credit-billed launches since), ${days} day(s) before it expires. ${after}`;
  }
  return `Free credit: balance unknown (Rick cannot read Cursor's balance; put it in RICK_CURSOR_CREDIT.json as {"free_credit_usd": N, "as_of": "date"}). Estimated credit-billed launches in this report: ${usd(opts.creditSpentUsd)}; pool-billed: ${usd(opts.poolSpentUsd)}. ${days} day(s) before the credit expires. ${after}`;
}
