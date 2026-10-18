/**
 * Health view of the doctor's estimated Cursor spend for the current credit period. No secrets.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

export function spendStatusPath(env = process.env) {
  if (env.RICK_SPEND_STATUS) return env.RICK_SPEND_STATUS;
  const base = env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
  return path.join(base, "hermes", "rick-spend", "STATUS.json");
}

export function readSpendStatus(filePath, env = process.env) {
  try {
    const p = JSON.parse(readFileSync(filePath || spendStatusPath(env), "utf8").replace(/^﻿/, ""));
    return {
      reported: true,
      estimatedUsd: Number(p.estimatedUsd) || 0,
      capUsd: Number(p.capUsd) || 0,
      launches: Number(p.launches) || 0,
      reached: p.reached === true,
      periodEnd: p.periodEnd ? String(p.periodEnd) : null,
    };
  } catch {
    return { reported: false, estimatedUsd: 0, capUsd: 0, launches: 0, reached: false, periodEnd: null };
  }
}

export function spendStatusRow(s) {
  if (!s.reported) return "Not reported yet (the doctor writes it each pass)";
  const base = `about $${s.estimatedUsd.toFixed(2)} of $${s.capUsd.toFixed(2)} (estimate, ${s.launches} launches)`;
  return s.reached ? `STOPPED: cap reached, ${base}` : base;
}

export function spendBucketsPath(env = process.env) {
  if (env.RICK_SPEND_BUCKETS) return env.RICK_SPEND_BUCKETS;
  const base = env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
  return path.join(base, "hermes", "rick-spend", "BUCKETS.json");
}

/** The doctor's evaluation of Michael's Cursor dashboard readings (credit, Pro+ buckets, on-demand). Everything in it is an estimate. */
export function readSpendBuckets(filePath, env = process.env) {
  try {
    const p = JSON.parse(readFileSync(filePath || spendBucketsPath(env), "utf8").replace(/^\uFEFF/, ""));
    const money = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    return {
      reported: true,
      asOf: String(p.asOf || ""),
      ageHours: money(p.ageHours),
      realSpendUsdAtReading: money(p.realSpendUsdAtReading),
      creditLeftEstUsd: money(p.credit?.leftEstUsd),
      creditTotalUsd: money(p.credit?.totalUsd),
      creditExpires: p.credit?.expires ? String(p.credit.expires) : null,
      creditExhausted: p.credit?.exhausted === true,
      buckets: Array.isArray(p.buckets) ? p.buckets.map((b) => ({ id: String(b.id), label: String(b.label), pct: money(b.pct), readingPct: money(b.readingPct) })) : [],
      onDemandUsedUsd: money(p.onDemand?.usedUsd) ?? 0,
      onDemandLimitUsd: money(p.onDemand?.limitUsd),
      blockedReason: p.blocked?.reason ? String(p.blocked.reason) : null,
      askReason: p.ask?.reason ? String(p.ask.reason) : null,
      summary: String(p.summary || ""),
    };
  } catch {
    return { reported: false, asOf: "", ageHours: null, realSpendUsdAtReading: null, creditLeftEstUsd: null, creditTotalUsd: null, creditExpires: null, creditExhausted: false, buckets: [], onDemandUsedUsd: 0, onDemandLimitUsd: null, blockedReason: null, askReason: null, summary: "" };
  }
}

const usd = (n) => `$${Number(n).toFixed(2)}`;

/** Plain lines for the Spend tile, the Health page and the phone: credit, the three buckets, on-demand, and why launches stopped. */
export function spendBucketLines(b) {
  if (!b.reported) return ["No Cursor usage reading yet (Rick cannot see Cursor's usage; Michael gives it from the dashboard)."];
  const lines = [];
  if (b.blockedReason) lines.push(`STOPPED: ${b.blockedReason}`);
  else if (b.askReason) lines.push(`FRESH READING NEEDED: ${b.askReason}`);
  lines.push(
    b.creditTotalUsd == null
      ? "Free credit: unknown"
      : b.creditExhausted
        ? "Free credit: used up or expired"
        : `Free credit: about ${usd(b.creditLeftEstUsd ?? 0)} left of ${usd(b.creditTotalUsd)} (estimate)`,
  );
  lines.push(`Pro+ included usage, estimated (ask at 70%, stop at 90%): ${b.buckets.map((x) => `${x.label} ${x.pct == null ? "?" : `${x.pct}%`}${x.pct != null && x.readingPct != null && x.pct !== x.readingPct ? ` (estimate; dashboard said ${x.readingPct}%)` : x.readingPct != null ? " (dashboard)" : ""}`).join(" · ")}`);
  lines.push(`On-demand: ${usd(b.onDemandUsedUsd)}${b.onDemandLimitUsd != null ? ` of ${usd(b.onDemandLimitUsd)} hard limit` : ""}`);
  if (b.realSpendUsdAtReading != null) lines.push(`Real spend at the last reading: ${usd(b.realSpendUsdAtReading)}`);
  lines.push(`Reading from ${b.asOf.slice(0, 16).replace("T", " ")}Z${b.ageHours != null ? ` (${Math.round(b.ageHours)} h old)` : ""}; later launches are estimates`);
  return lines;
}
