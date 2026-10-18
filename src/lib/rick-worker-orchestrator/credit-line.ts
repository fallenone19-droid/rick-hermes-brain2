/**
 * One plain line for the routing report: how much of Cursor's free credit is left before it expires, and what the
 * jobs draw from after that. Rick cannot read Cursor's balance, so the balance comes from Michael (RICK_CURSOR_CREDIT.json);
 * without it the line says so instead of guessing. Spend figures are Rick's ESTIMATES (CursorBench cost per task).
 */
import { MODELS } from "./model-routing";

/** The flat price the report uses for a launch that has no estimate (same as the report table). */
export const FLAT_COST_USD = 0.5;

export type LaunchRow = { model?: string; estCostUsd?: number | null; createdAt: string };

/**
 * Add up estimated spend by billing. A launch with no estimate counts at the flat price (as in the table); a model
 * missing from the routing table counts as credit-billed (as model-routing does for unknown models). Only launches at or
 * after `since` count (a balance read at `since` already includes everything before it). Returns the unknown model ids so
 * the report can say so.
 */
export function sumByBilling(rows: ReadonlyArray<LaunchRow>, since?: string | null): { credit: number; pool: number; unknownModels: string[] } {
  const cut = since && Number.isFinite(Date.parse(since)) ? Date.parse(since) : 0;
  let credit = 0;
  let pool = 0;
  const unknown = new Set<string>();
  for (const r of rows) {
    if (Date.parse(r.createdAt) < cut) continue;
    const cost = Number(r.estCostUsd) > 0 ? Number(r.estCostUsd) : FLAT_COST_USD;
    const known = r.model ? MODELS[r.model] : undefined;
    if (!known && r.model) unknown.add(r.model);
    if (known?.billing === "pool") pool += cost;
    else credit += cost;
  }
  return { credit, pool, unknownModels: [...unknown] };
}

export type CreditFile = { free_credit_usd?: number; expires?: string; as_of?: string } | null;

const usd = (n: number) => `$${n.toFixed(2)}`;

export function creditLine(opts: { now: Date; creditSpentUsd: number; poolSpentUsd: number; credit: CreditFile; unknownModels?: string[] }): string {
  const { credit } = opts;
  const note = opts.unknownModels?.length ? ` Models not in the routing table (counted as credit-billed): ${opts.unknownModels.join(", ")}.` : "";
  const expires = credit?.expires && Number.isFinite(Date.parse(credit.expires)) ? credit.expires : "2026-10-20";
  const days = Math.max(0, Math.ceil((Date.parse(expires) - opts.now.getTime()) / 86_400_000));
  const after = `After ${expires.slice(0, 10)}: launches draw from the Pro+ included usage (Cursor Models, Other Models, Grok Bot), and Rick stops at 90% of ANY bucket so on-demand (the $20 hard limit) is never used without Michael's OK. Rick cannot see the buckets, so it relies on Michael's dashboard readings.`;
  if (typeof credit?.free_credit_usd === "number" && credit.free_credit_usd >= 0) {
    const left = Math.max(0, credit.free_credit_usd - opts.creditSpentUsd);
    return `Free credit: about ${usd(left)} left of ${usd(credit.free_credit_usd)} (balance${credit.as_of ? ` as of ${credit.as_of.slice(0, 10)}` : ""} minus ${usd(opts.creditSpentUsd)} of estimated credit-billed launches since), ${days} day(s) before it expires. ${after}${note}`;
  }
  return `Free credit: balance unknown (Rick cannot read Cursor's balance; put it in RICK_CURSOR_CREDIT.json as {"free_credit_usd": N, "as_of": "date"}). Estimated credit-billed launches in this report: ${usd(opts.creditSpentUsd)}; pool-billed: ${usd(opts.poolSpentUsd)}. ${days} day(s) before the credit expires. ${after}${note}`;
}
