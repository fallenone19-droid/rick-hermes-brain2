/**
 * Monthly Cursor spend cap. The doctor refuses to launch a worker once the estimated spend of the current credit
 * period reaches the cap. Cursor does not report cost per run to the loop, so spend is launches x a configured
 * estimate per launch (STATE.json "estimated_cost_per_launch_usd"), which keeps the stop on the safe side.
 */
export const DEFAULT_ESTIMATED_COST_PER_LAUNCH_USD = 0.5;

export type SpendJob = { worker_adapter?: string; created_at?: string; started_at?: string | null; provider_run_id?: string | null; result_metadata?: { cursor_est_cost_usd?: number | null } | null };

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

/** Settings from CURSOR_CREDITS.json: the monthly reset (renewsOn) and an optional one-off period with its own cap. */
export type SpendPeriodConfig = {
  renewsOn: string | null;
  specialPeriod?: { start: string; end: string; capUsd: number } | null;
};

/** The period that applies now: the one-off period while it lasts (its own cap), otherwise the monthly period at the plan cap. */
export function resolveSpendPeriod(now: Date, cfg: SpendPeriodConfig, planCapUsd: number): { start: Date; end: Date | null; capUsd: number } {
  const sp = cfg.specialPeriod;
  const spStart = sp ? new Date(sp.start) : null;
  const spEnd = sp ? new Date(sp.end) : null;
  if (sp && spStart && spEnd && !Number.isNaN(spStart.getTime()) && !Number.isNaN(spEnd.getTime())) {
    if (now.getTime() >= spStart.getTime() && now.getTime() < spEnd.getTime()) return { start: spStart, end: spEnd, capUsd: Number(sp.capUsd) || planCapUsd };
    const monthly = creditPeriodStart(now, cfg.renewsOn);
    // After the one-off period ends, its launches do not count against the plan cap.
    const start = now.getTime() >= spEnd.getTime() && monthly.getTime() < spEnd.getTime() ? spEnd : monthly;
    return { start, end: null, capUsd: planCapUsd };
  }
  return { start: creditPeriodStart(now, cfg.renewsOn), end: null, capUsd: planCapUsd };
}

export type SpendStatus = { launches: number; estimatedUsd: number; capUsd: number; reached: boolean; periodStart: string; periodEnd?: string | null };

export function monthlySpendStatus(opts: {
  jobs: SpendJob[];
  now: Date;
  renewsOn: string | null;
  capUsd: number;
  costPerLaunchUsd?: number;
  specialPeriod?: SpendPeriodConfig["specialPeriod"];
}): SpendStatus {
  const period = resolveSpendPeriod(opts.now, { renewsOn: opts.renewsOn, specialPeriod: opts.specialPeriod }, opts.capUsd);
  const start = period.start;
  const capUsd = period.capUsd;
  const cost = opts.costPerLaunchUsd && opts.costPerLaunchUsd > 0 ? opts.costPerLaunchUsd : DEFAULT_ESTIMATED_COST_PER_LAUNCH_USD;
  const counted = opts.jobs.filter(
    (j) => j.worker_adapter === "cursor-cloud" && (j.started_at || j.provider_run_id) && new Date(String(j.created_at || "")).getTime() >= start.getTime(),
  );
  const launches = counted.length;
  // Each launch counts at ITS estimated cost (the model it ran on, recorded at launch); older launches without one count at the flat estimate.
  const total = counted.reduce((sum, j) => sum + (Number(j.result_metadata?.cursor_est_cost_usd) > 0 ? Number(j.result_metadata!.cursor_est_cost_usd) : cost), 0);
  const estimatedUsd = Math.round(total * 100) / 100;
  return { launches, estimatedUsd, capUsd, reached: capUsd > 0 && estimatedUsd >= capUsd, periodStart: start.toISOString(), periodEnd: period.end ? period.end.toISOString() : null };
}

/**
 * The estimated monthly cap is RETIRED for good (Michael 2026-10-18: the credit is gone). The estimate is still counted and shown, but it
 * never stops a launch: the Pro+ buckets (stop at 100%, then the work goes to the Claude queue) and Cursor's own fixed $20 on-demand limit
 * guard spend, and Rick never uses on-demand.
 */
export const ESTIMATED_SPEND_CAP_RETIRED = true;

export function spendCapLine(s: SpendStatus): string {
  if (ESTIMATED_SPEND_CAP_RETIRED) return `Cursor spend this period: about $${s.estimatedUsd.toFixed(2)} (${s.launches} launches). The estimated cap is retired; the Pro+ buckets and the fixed on-demand limit guard spend.`;
  return s.reached
    ? `Monthly Cursor spend cap reached: about $${s.estimatedUsd.toFixed(2)} of $${s.capUsd.toFixed(2)} (${s.launches} launches). Rick launches nothing until you raise the cap or the credits renew.`
    : `Cursor spend this period: about $${s.estimatedUsd.toFixed(2)} of $${s.capUsd.toFixed(2)} (${s.launches} launches).`;
}
