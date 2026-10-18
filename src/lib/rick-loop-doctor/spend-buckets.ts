/**
 * Cursor spend as Michael's dashboard shows it: the free credit, the three Pro+ included buckets (Cursor Models, Other Models,
 * Grok Bot) and the on-demand limit. Cursor's API exposes none of this (checked 2026-10-18: no usage or billing endpoint), so the
 * numbers are READINGS Michael gives (RICK_CURSOR_SPEND.json) and everything Rick adds on top is an ESTIMATE, labelled as one.
 *
 * Rules (Michael 2026-10-18, revised): the estimated $45 cap stays until the credit expires. Rick keeps launching on its calibrated
 * (x1.3) estimates, because Cursor's own $20 on-demand hard limit is the real-money backstop. It ASKS Michael for a fresh dashboard reading
 * (a notice in the app) when the last reading is more than 7 days old or an estimated bucket passes 70%. It PAUSES only when an
 * estimated bucket reaches 90%, the reading is more than 10 days old, or on-demand is already in use.
 */
import fs from "node:fs";
import path from "node:path";

/** Michael 2026-10-18: Rick keeps using a bucket until it is full (100%); then Cursor launches stop and the work goes to the Claude queue. On-demand is never used. */
export const BUCKET_STOP_PCT = 100;
/** Buckets nothing is routed to (Michael 2026-10-18: Other Models is 100% used until Nov 15 and every ladder uses Cursor Models only), so a full one stops nothing and asks for nothing. */
export const BUCKET_ASK_PCT = 70;
export const READING_ASK_DAYS = 7;
export const READING_STOP_DAYS = 10;

export type SpendReading = {
  as_of: string;
  source?: string;
  free_credit?: { total_usd?: number; left_usd?: number; expires?: string };
  pro_plus_pct?: { cursor_models?: number; other_models?: number; grok_bot?: number };
  /** Optional dollar size of each included bucket, so launches since the reading can move the estimated percentage. */
  pro_plus_allowance_usd?: { cursor_models?: number; other_models?: number; grok_bot?: number };
  on_demand?: { used_usd?: number; limit_usd?: number; /** On-demand dollars Michael has seen and accepted (2026-10-18: $0.07 of Other Models overflow). Rick stops only when used_usd rises ABOVE this. */ accepted_usd?: number };
};

export const BUCKETS = [
  { id: "cursor_models", label: "Cursor Models" },
  { id: "other_models", label: "Other Models" },
  { id: "grok_bot", label: "Grok Bot" },
] as const;
export type BucketId = (typeof BUCKETS)[number]["id"];
/** Buckets nothing is routed to (Michael 2026-10-18: Other Models is 100% used until Nov 15 and every ladder uses Cursor Models only), so a full one stops nothing and asks for nothing. Its figure is still shown. */
export const UNROUTED_BUCKETS: ReadonlySet<BucketId> = new Set<BucketId>(["other_models"]);

export type SpendBlock = { code: "ON_DEMAND_IN_USE" | "BUCKET_AT_STOP" | "READING_TOO_OLD"; reason: string };
/** Not a stop: Michael is asked for a fresh reading. */
export type SpendAsk = { code: "READING_OLD" | "BUCKET_HIGH"; reason: string };

export type SpendEvaluation = {
  asOf: string;
  ageHours: number;
  label: "estimate";
  realSpendUsdAtReading: number | null;
  credit: { totalUsd: number | null; leftAtReadingUsd: number | null; leftEstUsd: number | null; expires: string | null; exhausted: boolean };
  estimatedSinceUsd: number;
  /** pct = the ESTIMATED percentage (reading plus launches since, when the allowance is known); readingPct = what the dashboard said. */
  buckets: Array<{ id: BucketId; label: string; pct: number | null; readingPct: number | null }>;
  onDemand: { usedUsd: number; limitUsd: number | null };
  blocked: SpendBlock | null;
  ask: SpendAsk | null;
  /** One plain sentence for the log, the Spend tile and the phone. */
  summary: string;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const usd = (n: number) => `$${n.toFixed(2)}`;

/** The reading file, or null when it is missing or unreadable (then bucket gating does not apply and the old cap still does). */
export function readSpendReading(hermesHome: string): SpendReading | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(hermesHome, "RICK_CURSOR_SPEND.json"), "utf8").replace(/^﻿/, "")) as SpendReading;
    return raw && Number.isFinite(Date.parse(String(raw.as_of))) ? raw : null;
  } catch {
    return null;
  }
}

/** Which bucket a model draws from (Michael's dashboard: "Cursor Models: includes Cursor Grok and Composer"). Auto counts as Cursor Models unless proven otherwise; Grok Bot has its own; everything else is Other Models. */
export function bucketOfModel(modelId: string | null | undefined): BucketId {
  const id = String(modelId || "");
  if (id === "grok-bot") return "grok_bot";
  if (id === "default" || id.startsWith("composer") || id.startsWith("grok")) return "cursor_models";
  return "other_models";
}

/**
 * Pure. `estimatedSinceUsd` = estimated cost of the Cursor launches made after the reading (Rick's estimates, calibrated).
 * The first matching block wins: on-demand in use, then a bucket at the stop level, then a reading too old once the credit is gone.
 */
export function evaluateSpend(opts: { reading: SpendReading; now: Date; estimatedSinceUsd: number; estimatedSinceByBucket?: Partial<Record<BucketId, number>> }): SpendEvaluation {
  const { reading, now } = opts;
  const asOfMs = Date.parse(reading.as_of);
  const ageHours = Math.max(0, (now.getTime() - asOfMs) / 3_600_000);
  const ageDays = ageHours / 24;
  const total = num(reading.free_credit?.total_usd);
  const left = num(reading.free_credit?.left_usd);
  const expires = reading.free_credit?.expires && Number.isFinite(Date.parse(reading.free_credit.expires)) ? reading.free_credit.expires : null;
  const leftEst = left == null ? null : Math.max(0, Math.round((left - opts.estimatedSinceUsd) * 100) / 100);
  const expired = expires != null && now.getTime() >= Date.parse(expires);
  const exhausted = left != null && (leftEst === 0 || expired);

  // Launches use the free credit first; only what goes beyond it can move a Pro+ bucket. Share it out by what each bucket was asked for.
  const overflow = left == null ? opts.estimatedSinceUsd : Math.max(0, opts.estimatedSinceUsd - left);
  const share = opts.estimatedSinceUsd > 0 ? overflow / opts.estimatedSinceUsd : 0;
  const buckets = BUCKETS.map((b) => {
    const readingPct = num(reading.pro_plus_pct?.[b.id]);
    const allowance = num(reading.pro_plus_allowance_usd?.[b.id]);
    const addedUsd = (opts.estimatedSinceByBucket?.[b.id] ?? 0) * share;
    const pct = readingPct == null ? null : allowance && allowance > 0 ? Math.min(100, Math.round((readingPct + (addedUsd / allowance) * 100) * 10) / 10) : readingPct;
    return { id: b.id, label: b.label, pct, readingPct };
  });
  const onDemand = { usedUsd: num(reading.on_demand?.used_usd) ?? 0, limitUsd: num(reading.on_demand?.limit_usd) };
  const acceptedUsd = num(reading.on_demand?.accepted_usd) ?? 0;

  let blocked: SpendBlock | null = null;
  if (onDemand.usedUsd > acceptedUsd) {
    blocked = { code: "ON_DEMAND_IN_USE", reason: `on-demand is in use (${usd(onDemand.usedUsd)}${onDemand.limitUsd != null ? ` of ${usd(onDemand.limitUsd)}` : ""}); Rick stops until Michael says OK` };
  }
  const hot = buckets.find((b) => !UNROUTED_BUCKETS.has(b.id) && b.pct != null && b.pct >= BUCKET_STOP_PCT);
  if (!blocked && hot) blocked = { code: "BUCKET_AT_STOP", reason: `${hot.label} is estimated at ${hot.pct}% of the Pro+ included usage (Rick stops Cursor launches at ${BUCKET_STOP_PCT}% and sends the work to the Claude queue, so on-demand is never used)` };
  if (!blocked && ageDays > READING_STOP_DAYS) blocked = { code: "READING_TOO_OLD", reason: `the last Cursor usage reading is ${Math.floor(ageDays)} days old (more than ${READING_STOP_DAYS}); Rick cannot see the Pro+ buckets, so it needs a fresh reading from the dashboard` };

  let ask: SpendAsk | null = null;
  if (!blocked) {
    const warm = buckets.find((b) => !UNROUTED_BUCKETS.has(b.id) && b.pct != null && b.pct > BUCKET_ASK_PCT);
    if (warm) ask = { code: "BUCKET_HIGH", reason: `${warm.label} is estimated at ${warm.pct}% (more than ${BUCKET_ASK_PCT}%). Please send a fresh Cursor dashboard reading` };
    else if (ageDays > READING_ASK_DAYS) ask = { code: "READING_OLD", reason: `the last Cursor usage reading is ${Math.floor(ageDays)} days old (more than ${READING_ASK_DAYS}). Please send a fresh dashboard reading` };
  }

  const bucketText = buckets.map((b) => `${b.label} ${b.pct == null ? "?" : `${b.pct}%`}`).join(", ");
  const creditText = left == null ? "free credit unknown" : exhausted ? `free credit ${expired ? "expired" : "used up"}` : `free credit about ${usd(leftEst ?? left)} left (estimate: reading ${usd(left)} minus ${usd(opts.estimatedSinceUsd)} of estimated launches since)`;
  const summary = `Cursor spend (estimate; Cursor shows Rick no live usage): ${creditText}; Pro+ included usage ${bucketText} (ask at ${BUCKET_ASK_PCT}%, stop at ${BUCKET_STOP_PCT}%); on-demand ${usd(onDemand.usedUsd)}${onDemand.limitUsd != null ? ` of ${usd(onDemand.limitUsd)}` : ""}. Reading from ${reading.as_of.slice(0, 16).replace("T", " ")}Z (${Math.round(ageHours)} h old).${blocked ? ` LAUNCHES STOPPED: ${blocked.reason}.` : ask ? ` NEEDS A FRESH READING: ${ask.reason}.` : ""}`;

  return {
    asOf: reading.as_of,
    ageHours: Math.round(ageHours * 10) / 10,
    label: "estimate",
    realSpendUsdAtReading: total != null && left != null ? Math.round((total - left) * 100) / 100 : null,
    credit: { totalUsd: total, leftAtReadingUsd: left, leftEstUsd: leftEst, expires, exhausted },
    estimatedSinceUsd: Math.round(opts.estimatedSinceUsd * 100) / 100,
    buckets,
    onDemand,
    blocked,
    ask,
    summary,
  };
}

/** Estimated cost of Cursor launches made at or after the reading (a launch without an estimate counts at the flat price). */
export function estimatedSince(jobs: ReadonlyArray<{ worker_adapter?: string; created_at?: string; started_at?: string | null; provider_run_id?: string | null; result_metadata?: { cursor_est_cost_usd?: number | null } | null }>, asOf: string, flatUsd = 0.5): number {
  const cut = Date.parse(asOf);
  return jobs
    .filter((j) => j.worker_adapter === "cursor-cloud" && (j.started_at || j.provider_run_id) && Date.parse(String(j.created_at || "")) >= cut)
    .reduce((sum, j) => sum + (Number(j.result_metadata?.cursor_est_cost_usd) > 0 ? Number(j.result_metadata!.cursor_est_cost_usd) : flatUsd), 0);
}

/** The same estimate split by the bucket each launch's model draws from. */
export function estimatedSinceByBucket(jobs: Parameters<typeof estimatedSince>[0] & ReadonlyArray<{ result_metadata?: { cursor_model?: string | null; cursor_est_cost_usd?: number | null } | null }>, asOf: string, flatUsd = 0.5): Record<BucketId, number> {
  const out: Record<BucketId, number> = { cursor_models: 0, other_models: 0, grok_bot: 0 };
  const cut = Date.parse(asOf);
  for (const j of jobs) {
    if (j.worker_adapter !== "cursor-cloud" || !(j.started_at || j.provider_run_id) || Date.parse(String(j.created_at || "")) < cut) continue;
    out[bucketOfModel(j.result_metadata?.cursor_model)] += Number(j.result_metadata?.cursor_est_cost_usd) > 0 ? Number(j.result_metadata!.cursor_est_cost_usd) : flatUsd;
  }
  return out;
}

/** Written each doctor pass for the Command Center and the phone (no secrets). */
export function writeSpendBuckets(hermesHome: string, e: SpendEvaluation, now: Date): void {
  try {
    const dir = path.join(hermesHome, "rick-spend");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "BUCKETS.json"), `${JSON.stringify({ ...e, updated_at: now.toISOString() }, null, 1)}\n`, "utf8");
  } catch {
    /* the tile just shows "not reported yet" */
  }
}

export type SpendStep = { lines: string[]; blocked: string | null; blockedCode?: SpendBlock["code"] | null; alert: string | null; notice: string | null; infraAlerted: Record<string, boolean> };

/**
 * The doctor's whole spend-readings step in one place (tested): read the file, evaluate, write BUCKETS.json, say it, and
 * return why launches stop (or null), the ONE urgent alert for a new stop, and the ONE app notice asking for a fresh reading.
 * `infraAlerted` is the doctor's remembered-alerts map; the returned copy forgets alerts for older readings. Never throws.
 */
export function runSpendBucketsStep(opts: { hermesHome: string; now: Date; jobs: Parameters<typeof estimatedSince>[0]; infraAlerted: Record<string, boolean> }): SpendStep {
  const infra = { ...opts.infraAlerted };
  try {
    const reading = readSpendReading(opts.hermesHome);
    if (!reading) return { lines: ["Cursor usage readings: none yet (RICK_CURSOR_SPEND.json); only the estimated spend cap applies."], blocked: null, alert: null, notice: null, infraAlerted: infra };
    const evaluation = evaluateSpend({ reading, now: opts.now, estimatedSinceUsd: estimatedSince(opts.jobs, reading.as_of), estimatedSinceByBucket: estimatedSinceByBucket(opts.jobs as Parameters<typeof estimatedSinceByBucket>[0], reading.as_of) });
    writeSpendBuckets(opts.hermesHome, evaluation, opts.now);
    const stateKey = `${evaluation.blocked?.code ?? evaluation.ask?.code ?? "ok"}:${reading.as_of}`;
    const key = `spend-buckets:${stateKey}`;
    for (const k of Object.keys(infra)) if (k.startsWith("spend-buckets:") && k !== key) delete infra[k];
    let alert: string | null = null;
    let notice: string | null = null;
    if (!infra[key]) {
      if (evaluation.blocked) {
        infra[key] = true;
        alert = `Rick alert: launches stopped. ${evaluation.blocked.reason}.`;
      } else if (evaluation.ask) {
        infra[key] = true;
        notice = `Rick: ${evaluation.ask.reason}.`;
      }
    }
    return { lines: [evaluation.summary], blocked: evaluation.blocked ? `Cursor spend: ${evaluation.blocked.reason}` : null, blockedCode: evaluation.blocked?.code ?? null, alert, notice, infraAlerted: infra };
  } catch (error) {
    return { lines: [`Cursor usage readings could not be checked: ${error instanceof Error ? error.message.slice(0, 100) : "error"}`], blocked: null, alert: null, notice: null, infraAlerted: infra };
  }
}
