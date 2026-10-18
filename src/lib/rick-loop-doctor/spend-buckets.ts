/**
 * Cursor spend as Michael's dashboard shows it: the free credit, the three Pro+ included buckets (Cursor Models, Other Models,
 * Grok Bot) and the on-demand limit. Cursor's API exposes none of this (checked 2026-10-18: no usage or billing endpoint), so the
 * numbers are READINGS Michael gives (RICK_CURSOR_SPEND.json) and everything Rick adds on top is an ESTIMATE, labelled as one.
 *
 * Rules (Michael 2026-10-18): the spending cap stays; Rick stops launching at 90% of ANY Pro+ bucket, so on-demand is never used
 * without his OK. Once the free credit is used up (or expired) Rick also needs a fresh reading, because it cannot see the buckets.
 */
import fs from "node:fs";
import path from "node:path";

export const BUCKET_STOP_PCT = 90;
/** After the credit is gone, a reading older than this is too old to trust: Rick pauses and asks for a new one. */
export const READING_MAX_AGE_HOURS = 24;

export type SpendReading = {
  as_of: string;
  source?: string;
  free_credit?: { total_usd?: number; left_usd?: number; expires?: string };
  pro_plus_pct?: { cursor_models?: number; other_models?: number; grok_bot?: number };
  on_demand?: { used_usd?: number; limit_usd?: number };
};

export const BUCKETS = [
  { id: "cursor_models", label: "Cursor Models" },
  { id: "other_models", label: "Other Models" },
  { id: "grok_bot", label: "Grok Bot" },
] as const;
export type BucketId = (typeof BUCKETS)[number]["id"];

export type SpendBlock = { code: "ON_DEMAND_IN_USE" | "BUCKET_AT_STOP" | "READING_TOO_OLD"; reason: string };

export type SpendEvaluation = {
  asOf: string;
  ageHours: number;
  label: "estimate";
  realSpendUsdAtReading: number | null;
  credit: { totalUsd: number | null; leftAtReadingUsd: number | null; leftEstUsd: number | null; expires: string | null; exhausted: boolean };
  estimatedSinceUsd: number;
  buckets: Array<{ id: BucketId; label: string; pct: number | null }>;
  onDemand: { usedUsd: number; limitUsd: number | null };
  blocked: SpendBlock | null;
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

/** Which bucket a model draws from (an assumption to check against the dashboard: composer = Cursor Models, Grok Bot is its own, everything else Other Models). */
export function bucketOfModel(modelId: string | null | undefined): BucketId {
  const id = String(modelId || "");
  if (id === "composer-2.5" || id === "default" || id.startsWith("composer")) return "cursor_models";
  if (id === "grok-bot") return "grok_bot";
  return "other_models";
}

/**
 * Pure. `estimatedSinceUsd` = estimated cost of the Cursor launches made after the reading (Rick's estimates, calibrated).
 * The first matching block wins: on-demand in use, then a bucket at the stop level, then a reading too old once the credit is gone.
 */
export function evaluateSpend(opts: { reading: SpendReading; now: Date; estimatedSinceUsd: number }): SpendEvaluation {
  const { reading, now } = opts;
  const asOfMs = Date.parse(reading.as_of);
  const ageHours = Math.max(0, (now.getTime() - asOfMs) / 3_600_000);
  const total = num(reading.free_credit?.total_usd);
  const left = num(reading.free_credit?.left_usd);
  const expires = reading.free_credit?.expires && Number.isFinite(Date.parse(reading.free_credit.expires)) ? reading.free_credit.expires : null;
  const leftEst = left == null ? null : Math.max(0, Math.round((left - opts.estimatedSinceUsd) * 100) / 100);
  const expired = expires != null && now.getTime() >= Date.parse(expires);
  const exhausted = left != null && (leftEst === 0 || expired);
  const buckets = BUCKETS.map((b) => ({ id: b.id, label: b.label, pct: num(reading.pro_plus_pct?.[b.id]) }));
  const onDemand = { usedUsd: num(reading.on_demand?.used_usd) ?? 0, limitUsd: num(reading.on_demand?.limit_usd) };

  let blocked: SpendBlock | null = null;
  if (onDemand.usedUsd > 0) {
    blocked = { code: "ON_DEMAND_IN_USE", reason: `on-demand is in use (${usd(onDemand.usedUsd)}${onDemand.limitUsd != null ? ` of ${usd(onDemand.limitUsd)}` : ""}); Rick stops until Michael says OK` };
  }
  const hot = buckets.find((b) => b.pct != null && b.pct >= BUCKET_STOP_PCT);
  if (!blocked && hot) blocked = { code: "BUCKET_AT_STOP", reason: `${hot.label} is at ${hot.pct}% of the Pro+ included usage (Rick stops at ${BUCKET_STOP_PCT}% so on-demand is never used without Michael's OK)` };
  if (!blocked && exhausted && ageHours > READING_MAX_AGE_HOURS) {
    blocked = { code: "READING_TOO_OLD", reason: `the free credit is ${expired ? "expired" : "used up"} and the last Cursor usage reading is ${Math.round(ageHours)} hours old; Rick cannot see the Pro+ buckets, so it needs a fresh reading from the dashboard` };
  }

  const bucketText = buckets.map((b) => `${b.label} ${b.pct == null ? "?" : `${b.pct}%`}`).join(", ");
  const creditText = left == null ? "free credit unknown" : exhausted ? `free credit ${expired ? "expired" : "used up"}` : `free credit about ${usd(leftEst ?? left)} left (estimate: reading ${usd(left)} minus ${usd(opts.estimatedSinceUsd)} of estimated launches since)`;
  const summary = `Cursor spend (estimate; Cursor shows Rick no live usage): ${creditText}; Pro+ included usage ${bucketText} (stop at ${BUCKET_STOP_PCT}%); on-demand ${usd(onDemand.usedUsd)}${onDemand.limitUsd != null ? ` of ${usd(onDemand.limitUsd)}` : ""}. Reading from ${reading.as_of.slice(0, 16).replace("T", " ")}Z (${Math.round(ageHours)} h old).${blocked ? ` LAUNCHES STOPPED: ${blocked.reason}.` : ""}`;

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

export type SpendStep = { lines: string[]; blocked: string | null; alert: string | null; infraAlerted: Record<string, boolean> };

/**
 * The doctor's whole spend-readings step in one place (tested): read the file, evaluate, write BUCKETS.json, say it, and
 * return why launches stop (or null) and the ONE alert for a new reason. `infraAlerted` is the doctor's remembered-alerts map;
 * the returned copy forgets alerts for older readings. Never throws.
 */
export function runSpendBucketsStep(opts: { hermesHome: string; now: Date; jobs: Parameters<typeof estimatedSince>[0]; infraAlerted: Record<string, boolean> }): SpendStep {
  const infra = { ...opts.infraAlerted };
  try {
    const reading = readSpendReading(opts.hermesHome);
    if (!reading) return { lines: ["Cursor usage readings: none yet (RICK_CURSOR_SPEND.json); only the estimated spend cap applies."], blocked: null, alert: null, infraAlerted: infra };
    const evaluation = evaluateSpend({ reading, now: opts.now, estimatedSinceUsd: estimatedSince(opts.jobs, reading.as_of) });
    writeSpendBuckets(opts.hermesHome, evaluation, opts.now);
    const key = `spend-buckets:${evaluation.blocked?.code ?? "ok"}:${reading.as_of}`;
    for (const k of Object.keys(infra)) if (k.startsWith("spend-buckets:") && k !== key) delete infra[k];
    let alert: string | null = null;
    if (evaluation.blocked && !infra[key]) {
      infra[key] = true;
      alert = `Rick alert: launches stopped. ${evaluation.blocked.reason}.`;
    }
    return { lines: [evaluation.summary], blocked: evaluation.blocked ? `Cursor spend: ${evaluation.blocked.reason}` : null, alert, infraAlerted: infra };
  } catch (error) {
    return { lines: [`Cursor usage readings could not be checked: ${error instanceof Error ? error.message.slice(0, 100) : "error"}`], blocked: null, alert: null, infraAlerted: infra };
  }
}
