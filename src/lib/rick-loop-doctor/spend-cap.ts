/**
 * Monthly Cursor spend cap. The doctor refuses to launch a worker once the estimated spend of the current credit
 * period reaches the cap. Cursor does not report cost per run to the loop, so spend is launches x a configured
 * estimate per launch (STATE.json "estimated_cost_per_launch_usd"), which keeps the stop on the safe side.
 */
export const DEFAULT_ESTIMATED_COST_PER_LAUNCH_USD = 0.5;

export type SpendJob = { worker_adapter?: string; created_at?: string; started_at?: string | null; provider_run_id?: string | null };

/** Start of the credit period that contains `now`: the latest monthly step of the renewal date that is not in the future. */
export function creditPeriodStart(now: Date, renewsOn: string | null): Date {
  const parsed = renewsOn ? new Date(`${renewsOn}T00:00:00.000Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const start = new Date(parsed);
  while (start.getTime() > now.getTime()) start.setUTCMonth(start.getUTCMonth() - 1);
  for (let next = new Date(start); ; ) {
    next.setUTCMonth(next.getUTCMonth() + 1);
    if (next.getTime() > now.getTime()) break;
    start.setTime(next.getTime());
  }
  return start;
}

export type SpendStatus = { launches: number; estimatedUsd: number; capUsd: number; reached: boolean; periodStart: string };

export function monthlySpendStatus(opts: {
  jobs: SpendJob[];
  now: Date;
  renewsOn: string | null;
  capUsd: number;
  costPerLaunchUsd?: number;
}): SpendStatus {
  const start = creditPeriodStart(opts.now, opts.renewsOn);
  const cost = opts.costPerLaunchUsd && opts.costPerLaunchUsd > 0 ? opts.costPerLaunchUsd : DEFAULT_ESTIMATED_COST_PER_LAUNCH_USD;
  const launches = opts.jobs.filter(
    (j) => j.worker_adapter === "cursor-cloud" && (j.started_at || j.provider_run_id) && new Date(String(j.created_at || "")).getTime() >= start.getTime(),
  ).length;
  const estimatedUsd = Math.round(launches * cost * 100) / 100;
  return { launches, estimatedUsd, capUsd: opts.capUsd, reached: opts.capUsd > 0 && estimatedUsd >= opts.capUsd, periodStart: start.toISOString() };
}

export function spendCapLine(s: SpendStatus): string {
  return s.reached
    ? `Monthly Cursor spend cap reached: about $${s.estimatedUsd.toFixed(2)} of $${s.capUsd.toFixed(2)} (${s.launches} launches). Rick launches nothing until you raise the cap or the credits renew.`
    : `Cursor spend this period: about $${s.estimatedUsd.toFixed(2)} of $${s.capUsd.toFixed(2)} (${s.launches} launches).`;
}
